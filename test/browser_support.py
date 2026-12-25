"""Shared browser drivers for the offline regression suites."""

import base64
import socket
import subprocess
import time
from contextlib import contextmanager
from itertools import combinations
from pathlib import Path
from urllib.request import urlopen

from playwright.sync_api import expect


ROOT = Path(__file__).resolve().parents[1]
GAME = (ROOT / "index.html").as_uri()
SIMULATOR = ROOT / "test" / "fixtures" / "vr-browser-simulator.js"
# A busy computer can take over 20 seconds to open a page or enter VR.
BROWSER_TIMEOUT = 60_000
expect.set_options(timeout=BROWSER_TIMEOUT)
CAMPAIGN = "fallow-signal.campaign.v2"
LEGACY = "fallow-signal.campaign.v1"


# An Audio element whose files are missing until the test restores them.
MISSING_MUSIC = """
  localStorage.setItem('test.music', localStorage.getItem('test.music') || 'missing');
  window.Audio = class extends EventTarget {
    paused = true; readyState = 0; #src = '';
    get src() { return this.#src; }
    set src(url) {
      this.#src = url;
      if (localStorage.getItem('test.music') === 'missing') setTimeout(() => this.dispatchEvent(new Event('error')));
    }
    async play() { this.paused = false; window.playing = this.#src; }
    pause() { this.paused = true; }
  };
"""


def settle(page):
    """Wait for a campaign decision to pass the save check and render."""
    page.wait_for_function("!document.querySelector('#screen').hasAttribute('aria-busy')")


def saved(page, slot=CAMPAIGN):
    return page.evaluate("slot => JSON.parse(localStorage.getItem(slot))", slot)


class Rig:
    def __init__(self, browser, *, reduced_motion, address=GAME):
        # The file is offline from the start. A served page disconnects once it has loaded.
        self.address = address
        self.context = browser.new_context(
            offline=address == GAME,
            viewport={"width": 1366, "height": 768},
            reduced_motion=reduced_motion,
        )
        self.context.set_default_timeout(BROWSER_TIMEOUT)
        self.context.add_init_script(path=SIMULATOR)
        self.page = self.context.new_page()
        self.errors = []
        self.network = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.page.on("request", self.record_network)
        self.page.goto(address, wait_until="load")

    def record_network(self, request):
        if request.url.startswith(("https://", "http://")) and not request.url.startswith(self.address):
            self.network.append(request.url)

    def run(self, expression, arg=None):
        result = self.page.evaluate(expression, arg)
        self.page.evaluate("window.vrTest?.idle()")
        return result

    def set_roll(self, value):
        self.run("value => { Math.random = () => value; }", value)

    def enter(self, mode, *, after_reload=False):
        self.run(
            """([mode, afterReload]) => {
              vrTest.mode = mode;
              if (!vrTest.adapter || afterReload) vrTest.observe();
              vrTest.time = performance.now();
            }""",
            [mode, after_reload],
        )
        button = self.page.locator("button[data-act=vr]")
        button.wait_for(state="visible")
        assert button.is_enabled(), "Enter VR is disabled"
        assert button.evaluate(
            """button => {
              button.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});
              const {x,y,width,height} = button.getBoundingClientRect();
              return button.contains(document.elementFromPoint(x + width/2, y + height/2));
            }"""
        ), "Enter VR is covered by another element"
        # Simulated XR accepts a DOM click. Playwright's real-pointer click
        # also waits for compositor frames, which can stall in software WebGL.
        button.dispatch_event("click")
        self.page.wait_for_function("vrTest.callback && !vrTest.ended")
        self.run("vrTest.step(); vrTest.step()")
        assert self.run("vrTest.draws") > 0, "The first stereo frame drew nothing"

    def saved(self):
        return self.run("vrTest.saved()")

    def view(self):
        return self.run("vrTest.adapter.view()")

    def label(self, label, *, occurrence=0):
        labels = self.run("vrTest.labels")
        matches = [item for item in labels if item["label"] == label]
        assert len(matches) > occurrence, (label, labels)
        return matches[occurrence]

    def button(self, action):
        actions = self.view()["actions"]
        item = next((item for item in actions if item["id"] == action), None)
        assert item is not None, (action, actions)
        if action.startswith("crew-") and self.run("vrTest.mode === 'gaze' && vrTest.panelHeight === 480"):
            options = [entry for entry in actions if entry["id"].startswith("crew-")]
            self.click(self.label("Choose", occurrence=options.index(item)))
        else:
            self.click(self.label(item["label"]))

    def roll_key(self, number=0):
        return self.label("Roll", occurrence=number)

    def aim(self, point):
        self.run("({x, y}) => { vrTest.aim(x,y); vrTest.step(); }", point)

    def point_away(self):
        self.aim({"x": 768, "y": -80})

    def press(self):
        """Select under a stationary ray, wait for the decision, then draw it."""
        self.run("async () => { vrTest.select(); await vrTest.idle(); vrTest.step(); }")

    def click(self, label):
        self.point_away()
        self.aim(label)
        self.run(
            """async () => {
              if (vrTest.mode === "gaze") vrTest.step(1700);
              else vrTest.select();
              await vrTest.idle();
              vrTest.step();
              vrTest.step();
            }"""
        )

    def exit(self):
        self.click(self.label("Exit VR"))
        assert self.run("vrTest.ended"), "Exit did not end the XR session"

    def check_panel(self, *, expected_height=None):
        info = self.run("({ height: vrTest.panelHeight, labels: vrTest.labels })")
        view = self.view()
        assert info["labels"], f"No console text on {view['title']}"
        assert info["height"] in (480, 1024), (view["title"], info["height"])
        if expected_height is not None:
            assert info["height"] == expected_height, (view["title"], info["height"])
        for run in info["labels"]:
            assert min(run["left"], run["top"], 1536 - run["right"], info["height"] - run["bottom"]) >= -1, (
                f"Clipped console text on {view['title']}", run
            )
        for a, b in combinations(info["labels"], 2):
            overlap_x = min(a["right"], b["right"]) - max(a["left"], b["left"])
            overlap_y = min(a["bottom"], b["bottom"]) - max(a["top"], b["top"])
            assert min(overlap_x, overlap_y) <= 2, (view["title"], a["label"], b["label"])
        visible = {run["label"] for run in info["labels"]}
        for action in view["actions"]:
            assert action["label"] in visible, (view["title"], "Missing action", action["id"], visible)
        return info

    def check_approaches(self, *, expected_height=None):
        info = self.check_panel(expected_height=expected_height)
        if info["height"] != 480:
            return
        view = self.view()
        body = [item["label"] for item in info["labels"] if 120 < item["top"] < 210]
        assert " ".join(body) == " ".join(view["body"].split()), (view["title"], body)
        actions = view["actions"]
        for i, action in enumerate(actions):
            start = i * 500
            column = [item for item in info["labels"] if start <= item["x"] < start + 500 and item["top"] >= 210]
            assert all(start <= item["left"] < item["right"] <= start + 500 for item in column), column
            labels = [item["label"] for item in column]
            assert action["label"] in labels and "Roll" in labels, (action["id"], labels)
            target = f"{action['pool']}d6 vs {action['target']}"
            assert target in labels, (action["id"], labels)
            risk = [item["label"] for item in column if 305 <= item["top"] and item["bottom"] < 384]
            assert " ".join(risk) == action["stakes"], (action["id"], risk, action["stakes"])

    def capture(self, folder, name, *, lean=0, crop=None):
        if folder is None:
            return
        self.run("x => vrTest.lean(x)", lean)
        images = self.run("crop => crop ? vrTest.capture(crop) : vrTest.capture()", crop)
        self.run("vrTest.lean(0)")
        data = [base64.b64decode(image) for image in images]
        min_bytes = 1000 if crop else 10_000
        assert min(map(len, data)) > min_bytes, f"An eye returned a blank frame for {name}"
        assert data[0] != data[1], f"Both eyes returned the same image for {name}"
        for eye, image in zip(("left", "right"), data):
            (folder / f"{name}-{eye}.png").write_bytes(image)

    def close(self):
        graphics_errors = self.run("vrTest.errors")
        self.context.close()
        assert not graphics_errors, graphics_errors
        assert not self.errors, self.errors
        assert not self.network, self.network


def desktop_action(page, action, *, within="main"):
    button = page.locator(f"{within} button[data-act={action}]")
    assert button.is_visible() and button.is_enabled(), (action, page.title())
    button.dispatch_event("click")
    settle(page)


@contextmanager
def local_game(root=ROOT):
    with socket.socket() as port_test:
        port_test.bind(("127.0.0.1", 0))
        port = port_test.getsockname()[1]
    url = f"http://127.0.0.1:{port}/"
    server = subprocess.Popen(
        ["node", "server.cjs", "--port", str(port)], cwd=root,
        stdout=subprocess.DEVNULL, stderr=subprocess.PIPE
    )
    try:
        for _ in range(100):
            try:
                with urlopen(url, timeout=1) as response:
                    assert response.status == 200
                break
            except OSError:
                if server.poll() is not None:
                    raise RuntimeError(server.stderr.read().decode("utf-8", "replace"))
                time.sleep(.05)
        else:
            raise TimeoutError("The local game server did not open")
        yield url
    finally:
        server.terminate()
        server.wait(timeout=8)
