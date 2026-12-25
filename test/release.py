"""Test a commit exactly as Git would ship it.

Exports the commit to a temporary folder and runs three jobs there at once:
the unit tests, the browser suite, and the release checks. The release checks
compare the server's list with the files the game uses, download every file,
then play a whole campaign in simulated VR with the server stopped.

    python test/release.py                 test HEAD
    python test/release.py --commit v1.5   test another commit
    python test/release.py --in-place      only the release checks, on this folder
"""

import argparse
import json
import re
import shutil
import subprocess
import sys
import tarfile
import time
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from browser_support import BROWSER_TIMEOUT, ROOT, Rig, desktop_action, local_game


REQUIRED = {"index.html", "styles.css", "game.js", "flight-record.js", "save-slots.js", "app.js"}
# Without these the game must still play from launch to debrief on the desktop.
VR_REQUIRED = REQUIRED | {"vr.js", "assets/encounter-geometry.js"}


def server_list(root):
    source = (root / "server.cjs").read_text(encoding="utf-8")
    block = re.search(r"releaseFiles = new Set\(\[(.*?)\]\)", source, re.S).group(1)
    return re.findall(r'"([^"]+)"', block)


def referenced_files(root):
    """Every local file named by the page, its styles and its scripts."""
    page = (root / "index.html").read_text(encoding="utf-8")
    links = [link.split("?")[0] for link in re.findall(r'(?:src|href)="([^"#]+)"', page)]
    files = {"index.html"} | {link for link in links if not re.match(r"[a-z]+:", link)}
    sources = [name for name in files if name.endswith((".js", ".css")) and (root / name).is_file()]
    for name in sources:
        text = (root / name).read_text(encoding="utf-8")
        files |= set(re.findall(r"assets/[\w-]+\.(?:webp|mp3|js)", text))
    return files


def check_files(root):
    """The page, the server's list and the shipped folder must name the same files."""
    listed, used = server_list(root), referenced_files(root)
    assert len(listed) == len(set(listed)), "The server lists a file twice"
    assert set(listed) == used, f"Not served: {sorted(used - set(listed))}. Served but unused: {sorted(set(listed) - used)}"
    missing = sorted(name for name in used if not (root / name).is_file())
    assert not missing, f"Missing from the release: {missing}"
    extra = {path.relative_to(root).as_posix() for path in (root / "assets").iterdir()} - used
    assert not extra, f"Shipped but never used: {sorted(extra)}"
    return used


def request(address, method, path):
    connection = HTTPConnection(urlsplit(address).netloc, timeout=10)
    try:
        connection.request(method, path)
        response = connection.getresponse()
        return response.status, dict(response.getheaders()), response.read()
    finally:
        connection.close()


def check_server(root, address, files):
    for name in sorted(files):
        expected = (root / name).read_bytes()
        status, headers, body = request(address, "GET", "/" + name + "?v=test")
        assert (status, body) == (200, expected), (name, status, len(body), len(expected))
        status, headers, body = request(address, "HEAD", "/" + name)
        assert (status, int(headers["Content-Length"]), body) == (200, len(expected), b""), (name, headers)
    for path in ("/server.cjs", "/package.json", "/AGENTS.md", "/test/release.py", "/docs/review/README.md",
                 "/.git/config", "/../package.json", "/assets/", "/assets/../server.cjs", "/%2e%2e/package.json"):
        assert request(address, "GET", path)[0] == 404, path
    assert request(address, "POST", "/index.html")[0] == 405


def disconnect(rig):
    rig.context.set_offline(True)
    assert rig.run("fetch('game.js?probe', {cache: 'no-store'}).then(() => false, () => true)"), "Still connected"


def fly(rig, role="listener"):
    """Rescue the first miss, then finish nine checks and read the debrief."""
    rig.set_roll(0)
    rig.enter("controller")
    rig.button("launch")
    rig.button("crew-" + role)
    rig.click(rig.roll_key(("pilot", "rigger", "listener").index(role)))
    assert rig.saved()["phase"] == "rescue", rig.saved()
    rig.set_roll(.95)
    rig.button("rescue-spend")
    assert rig.saved()["last"]["decision"] == "spend" and rig.saved()["last"]["success"]
    for _ in range(9):
        if rig.saved()["phase"] == "encounter":
            rig.button("roll-" + role)
        rig.check_panel()
        rig.button("advance")
        if rig.saved()["phase"] == "upgrade":
            rig.button("train-" + role)
    assert rig.saved()["phase"] == "won" and len(rig.saved()["log"]) == 9
    rig.exit()
    assert rig.page.locator("main h1").inner_text() == "The warning got through."


def check_offline_campaign(root, browser, files):
    with local_game(root) as address:
        check_server(root, address, files)
        rig = Rig(browser, reduced_motion="reduce", address="about:blank")
        rig.address = address
        finished, failed = set(), []

        def record(done):
            # The music player also reads its own blob: copies.
            if done.url.startswith(address):
                finished.add(urlsplit(done.url).path.lstrip("/") or "index.html")

        rig.page.on("requestfinished", record)
        rig.page.on("requestfailed", lambda lost: failed.append(lost.url))
        rig.page.goto(address, wait_until="load")
        deadline = time.monotonic() + BROWSER_TIMEOUT / 1000
        while not files <= finished and time.monotonic() < deadline:
            rig.page.wait_for_timeout(100)
        assert finished == files, f"Never requested: {sorted(files - finished)}. Unlisted: {sorted(finished - files)}"
        assert not failed, failed
        status = rig.page.locator("#download-status")
        expect(status).to_have_text("Everything is loaded. This tab also plays offline.")
        disconnect(rig)
    # The server process has now stopped as well. The page has promised every picture and recording.
    lost = rig.run("""async () => {
      const load = src => new Promise(done => {
        const image = new Image(); image.onload = () => done(null); image.onerror = () => done(src); image.src = src;
      });
      return (await Promise.all([...document.querySelectorAll('link[rel=preload]')].map(link => load(link.href)))).filter(Boolean);
    }""")
    assert not lost and rig.run("ExpeditionMusic.missing()") == 0, lost
    fly(rig)
    rig.close()


def check_bare_campaign(root, browser, files):
    """Optional art, sound and cockpit parts can all be missing at once."""
    with TemporaryDirectory(prefix="far-weather-bare-") as scratch:
        bare = Path(scratch)
        for name in VR_REQUIRED | {"server.cjs"}:
            (bare / name).parent.mkdir(exist_ok=True)
            shutil.copy2(root / name, bare / name)
        with local_game(bare) as address:
            rig = Rig(browser, reduced_motion="reduce", address=address)
            disconnect(rig)
        fly(rig, "pilot")
        rig.close()

        # The desktop campaign does not need the headset code either.
        for name in VR_REQUIRED - REQUIRED:
            (bare / name).unlink()
        with local_game(bare) as address:
            rig = Rig(browser, reduced_motion="reduce", address=address)
            disconnect(rig)
        rig.set_roll(.95)
        desktop_action(rig.page, "launch")
        desktop_action(rig.page, "crew-rigger", within="dialog")
        for _ in range(9):
            desktop_action(rig.page, "roll-rigger")
            desktop_action(rig.page, "advance")
            if rig.page.locator("main button[data-act=train-rigger]").count():
                desktop_action(rig.page, "train-rigger")
        assert rig.saved()["phase"] == "won"
        rig.close()


def check_negative_controls(root):
    """The release checks must fail when a required file is missing or unlisted."""
    with TemporaryDirectory(prefix="far-weather-broken-") as scratch:
        broken = Path(scratch) / "release"
        shutil.copytree(root, broken, ignore=shutil.ignore_patterns(".git", "docs", "test", "tools", "kibitz-runs"))
        required = broken / "assets" / "encounter-geometry.js"
        required.rename(broken / "moved.js")
        expect_failure(broken, "Missing from the release: ['assets/encounter-geometry.js']")
        (broken / "moved.js").rename(required)
        server = broken / "server.cjs"
        source = server.read_text(encoding="utf-8")
        server.write_text(source.replace('  "save-slots.js",\n', "").replace('  "save-slots.js",\r\n', ""), encoding="utf-8")
        expect_failure(broken, "Not served: ['save-slots.js']")
        server.write_text(source, encoding="utf-8")
        check_files(broken)


def expect_failure(root, message):
    try:
        check_files(root)
    except AssertionError as failure:
        assert message in str(failure), failure
    else:
        raise AssertionError(f"A broken release passed. Expected: {message}")


def unit_tests(root):
    """The npm test command, once it is known to name every test file."""
    command = json.loads((root / "package.json").read_text(encoding="utf-8"))["scripts"]["test"].split()
    present = {path.relative_to(root).as_posix() for path in root.rglob("*.test.cjs")}
    listed = {part for part in command if part.endswith(".test.cjs")}
    assert listed == present, f"npm test leaves out {sorted(present - listed)} and names missing {sorted(listed - present)}"
    return command


def release_checks(executable):
    files = check_files(ROOT)
    print(f"PASS {len(files)} files agree between the page, the server's list and the shipped folder")
    check_negative_controls(ROOT)
    print("PASS a missing required file and an unlisted file both fail the check")
    with sync_playwright() as play:
        browser = play.chromium.launch(
            executable_path=executable, args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        try:
            check_offline_campaign(ROOT, browser, files)
            print("PASS every file matches over GET and HEAD, and VR plays nine checks after the server stops")
            check_bare_campaign(ROOT, browser, files)
            print("PASS the campaign without any optional art, sound or cockpit part, and without the headset code")
        finally:
            browser.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--browser", type=Path, help="Chromium executable")
    parser.add_argument("--commit", default="HEAD", help="Commit to export (default HEAD)")
    parser.add_argument("--in-place", action="store_true", help="Run only the release checks on this folder")
    parser.add_argument("--jobs", help="Browser groups to run at once")
    args = parser.parse_args()
    sys.stdout.reconfigure(errors="backslashreplace")
    executable = str(args.browser.resolve()) if args.browser else None
    if args.in_place:
        release_checks(executable)
        return

    commit = subprocess.check_output(["git", "rev-parse", "--short", args.commit], cwd=ROOT, text=True).strip()
    if subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT, text=True).strip():
        print(f"Uncommitted changes are not part of this test. Testing {commit} only.")
    with TemporaryDirectory(prefix="far-weather-release-") as scratch:
        export = Path(scratch)
        archive = subprocess.check_output(["git", "archive", "--format=tar", args.commit], cwd=ROOT)
        with tarfile.open(fileobj=BytesIO(archive)) as bundle:
            bundle.extractall(export)
        browser = ["--browser", executable] if executable else []
        jobs = {
            "unit tests": unit_tests(export),
            "release checks": [sys.executable, "test/release.py", "--in-place", *browser],
            "browser suite": [sys.executable, "test/vr-browser.py", *browser, *(["--jobs", args.jobs] if args.jobs else [])],
        }

        def run(name):
            start = time.monotonic()
            done = subprocess.run(jobs[name], cwd=export, capture_output=True, text=True, encoding="utf-8", errors="replace")
            print(f"\n== {name} on {commit}: exit {done.returncode} in {time.monotonic() - start:.0f}s\n"
                  f"{(done.stdout + done.stderr).strip()}", flush=True)
            return done.returncode

        with ThreadPoolExecutor(len(jobs)) as pool:
            codes = dict(zip(jobs, pool.map(run, jobs)))
    failed = [name for name, code in codes.items() if code]
    if failed:
        raise SystemExit(f"\n{commit} failed: " + ", ".join(failed))
    print(f"\n{commit} passed the unit tests, the release checks and the browser suite")


if __name__ == "__main__":
    main()
