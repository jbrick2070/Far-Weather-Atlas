"""Offline browser regression for desktop, phone, and simulated seated VR.

Run with python test/vr-browser.py after installing Python Playwright and its
Chromium browser. Use --browser for a different Chromium executable and
--capture-dir to preserve the left- and right-eye renders. Supply
--compare-recorder with a candidate recorder script to run the A/B comparison.
The desktop checks also use Node to serve the game before disconnecting.
"""

import argparse
import base64
import json
import os
import shutil
import socket
import subprocess
import time
from contextlib import contextmanager, nullcontext
from itertools import combinations
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
GAME = (ROOT / "index.html").as_uri()
SIMULATOR = ROOT / "test" / "fixtures" / "vr-browser-simulator.js"
ENCOUNTERS = ("wake", "threads", "lock", "bowls", "tender", "front", "iris", "ledger", "broadcast")
STATION_ENCOUNTERS = ("iris", "ledger", "broadcast")
BROWSER_TIMEOUT = 20_000
DESKTOP_ART = {
    "wake": ("silent-buoy.webp", "silent-buoy-phone.webp"),
    "threads": ("threads.webp", "threads-phone.webp"),
    "lock": ("ferry-rail.webp", "ferry-rail.webp"),
    "bowls": ("bowls.webp", "bowls-phone.webp"),
    "tender": ("tender.webp", "tender-phone.webp"),
    "front": ("pressure-line.webp", "pressure-line-phone.webp"),
    "iris": ("iris.webp", "iris-phone.webp"),
    "ledger": ("ledger.webp", "ledger-phone.webp"),
    "broadcast": ("broadcast.webp", "broadcast-phone.webp"),
}
PLATE_IMAGE = ".scene-art > picture:not(.front-approach) > img"
DESKTOP_WIDTHS = (360, 600, 601, 740, 741, 1366)


class Rig:
    def __init__(self, browser, *, reduced_motion):
        self.context = browser.new_context(
            offline=True,
            viewport={"width": 1366, "height": 768},
            reduced_motion=reduced_motion,
        )
        self.context.add_init_script(path=SIMULATOR)
        self.page = self.context.new_page()
        self.page.set_default_timeout(BROWSER_TIMEOUT)
        self.errors = []
        self.network = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.page.on("request", self.record_network)
        self.page.goto(GAME, wait_until="load")

    def record_network(self, request):
        if request.url.startswith(("https://", "http://")):
            self.network.append(request.url)

    def run(self, expression, arg=None):
        return self.page.evaluate(expression, arg)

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

    def click(self, label):
        self.point_away()
        self.aim(label)
        self.run(
            """() => {
              if (vrTest.mode === "gaze") vrTest.step(1700);
              else vrTest.select();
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


def check_gaze(browser, capture):
    rig = Rig(browser, reduced_motion="reduce")
    rig.set_roll(0)
    rig.enter("gaze")
    assert rig.view().get("encounterId") == "wake", "The buoy should be present at launch"
    rig.button("launch")
    assert rig.view().get("encounterId") == "wake", "The buoy should remain during specialty selection"
    rig.button("crew-pilot")
    assert rig.saved()["phase"] == "encounter"
    assert rig.run("vrTest.panelHeight") == 480, "The first three approaches should fit the compact panel"
    labels = rig.run("vrTest.labels")
    assert len([item for item in labels if item["label"] == "Roll"]) == 3
    # Reading the descriptions inside each card must be passive.
    for i, action in enumerate(rig.view()["actions"]):
        risk = next(item for item in labels if i * 500 <= item["x"] < (i + 1) * 500
                    and 307 < item["y"] < 380)
        for label in (rig.label(action["label"]), risk):
            rig.point_away()
            rig.aim(label)
            rig.run("vrTest.step(3000)")
            assert rig.saved()["phase"] == "encounter", f"Reading committed {action['id']}"
    rig.capture(capture, "silent-buoy")
    rig.capture(capture, "silent-buoy-lean-left", lean=-.12)
    rig.capture(capture, "silent-buoy-lean-right", lean=.12)

    rig.point_away()
    rig.run("vrTest.setMode('controller')")
    rig.run(
        """({x,y}) => {
          vrTest.aim(x,y,"gaze");
          vrTest.step(3000);
          vrTest.setMode("gaze");
          vrTest.step();
          vrTest.step(3000);
        }""",
        rig.roll_key(),
    )
    assert rig.saved()["phase"] == "encounter", "Controller loss rolled the dice under the resting head ray"
    rig.point_away()
    rig.aim(rig.roll_key())
    rig.run("vrTest.step(1590)")
    rig.run("vrTest.tracked = false; vrTest.step(2500); vrTest.tracked = true; vrTest.step()")
    rig.run("vrTest.step(1590)")
    assert rig.saved()["phase"] == "encounter", "Losing tracking completed a dwell"
    rig.run("vrTest.space.dispatchEvent(new Event('reset')); vrTest.step()")
    rig.run("vrTest.step(1590)")
    assert rig.saved()["phase"] == "encounter", "Resetting the reference space completed a dwell"
    rig.point_away()
    rig.aim(rig.roll_key())
    rig.run("vrTest.step(1590)")
    assert rig.saved()["phase"] == "encounter", "The roll committed before gaze dwell finished"
    rig.run("vrTest.step(20); vrTest.step()")
    pending = rig.saved()
    assert not rig.view()["pouchTaken"], "A pending roll removed the buoy pouch"
    assert pending["phase"] == "rescue", pending
    assert pending["pending"]["choiceId"] == "pilot"
    assert pending["pending"]["dice"] == [1, 1, 1]
    rig.run("vrTest.step(3000); vrTest.step(3000)")
    assert rig.saved() == pending, "Staying on the old key selected a rescue action"
    rig.capture(capture, "silent-buoy-rescue")
    rig.click(rig.label("Guide"))
    assert rig.view()["title"] == "Field guide"
    rig.button("deck")
    assert rig.view()["rescue"] and rig.saved() == pending
    rig.click(rig.label("Log"))
    assert rig.view()["title"] == "Flight log" and "Focus decision pending" in rig.view()["body"]
    rig.button("deck")
    assert rig.view()["rescue"] and rig.saved() == pending
    rig.exit()
    assert not rig.run("vrTest.errors"), "WebGL errors before the page reload"

    rig.page.locator("button[data-act=log]").first.click()
    log = rig.page.locator("main").inner_text()
    assert "Awaiting first roll" not in log and "Catch its orbit" in log, log
    rig.page.reload(wait_until="load")
    assert rig.saved() == pending, "The pending dice changed when the page reloaded"
    rig.set_roll(.95)
    rig.enter("gaze", after_reload=True)
    assert rig.view()["rescue"]
    rig.button("rescue-spend")
    result = rig.saved()
    assert result["phase"] == "result", result
    assert result["last"]["dice"] == [1, 1, 1]
    assert result["last"]["bonus"] == [6, 6, 6]
    assert result["last"]["success"] and result["focus"] == pending["focus"] - 1
    assert rig.view()["pouchTaken"], "A settled successful Pilot roll should remove the pouch"
    rig.capture(capture, "silent-buoy-focused")
    rig.exit()
    rig.close()
    print("PASS gaze dwell, cockpit guide, pending flight logs and saved Focus resolution")


def check_controller_repeat(browser):
    rig = Rig(browser, reduced_motion="reduce")
    rig.set_roll(.95)
    rig.enter("controller")
    rig.button("launch")
    pilot = rig.label("Pilot")
    rig.aim(pilot)
    rig.run("vrTest.select(); vrTest.step()")
    assert rig.view()["title"] == "The Silent Buoy"
    assert rig.saved()["phase"] == "encounter"
    # The same ray now lands on the Pilot approach after the screen reflow.
    rig.run("vrTest.select(); vrTest.step()")
    assert rig.saved()["phase"] == "encounter", "A repeated press selected the new screen's approach"
    # A deliberate movement to another point on the same card clears the guard.
    rig.aim({"x": pilot["x"] + 90, "y": pilot["y"]})
    rig.run("vrTest.select(); vrTest.step()")
    assert rig.saved()["phase"] == "result" and rig.saved()["last"]["choiceId"] == "pilot"
    rig.exit()
    rig.close()
    print("PASS repeated controller press after screen reflow and deliberate reselection")


def track_station(rig):
    station_available = rig.run(
        """() => {
          const asset = window.NeedleStation;
          if (!asset) return false;
          window.NeedleStation = {
            ...asset,
            geometry(id, expanded, reply) {
              const vertices = asset.geometry(id, expanded, reply);
              const name = id + (expanded ? "/expanded" : "/compact");
              vrTest.trackGeometry(reply ? name + "/" + reply : name, vertices);
              return vertices;
            }
          };
          return true;
        }"""
    )
    assert station_available, "The release did not load the Needle Station geometry"


def check_campaign(browser, capture, role):
    rig = Rig(browser, reduced_motion="no-preference")
    rig.set_roll(.95)
    track_station(rig)
    rig.enter("controller")
    rig.button("launch")
    rig.button("crew-" + role)
    for encounter in ENCOUNTERS:
        assert rig.view()["encounterId"] == encounter, rig.view()
        rig.check_approaches(expected_height=480)
        if encounter in STATION_ENCOUNTERS:
            assert not rig.view().get("relaySkill")
            size = "compact" if rig.run("vrTest.panelHeight") == 480 else "expanded"
            check_station_draw(rig, f"{encounter}/{size}")
        rig.point_away()
        rig.capture(capture, f"encounter-{encounter}")
        if encounter == "front":
            clock = rig.view()["frontClock"]
            rig.click(rig.label("Guide"))
            guide = rig.view()
            assert guide["title"] == "Field guide"
            assert guide["encounterId"] == "front" and guide["frontClock"] == clock, guide
            rig.button("deck")
            assert rig.view()["frontClock"] == clock
        if encounter == "iris":
            rig.click(rig.label("Guide"))
            assert rig.view()["encounterId"] == "iris"
            check_station_draw(rig, "iris/expanded")
            rig.button("deck")
        rig.button("roll-" + role)
        result = rig.saved()
        assert result["phase"] == "result" and result["last"]["success"], result
        rig.run("vrTest.step(1600); vrTest.step()")
        rig.check_panel()
        if encounter == "wake":
            assert rig.view()["pouchTaken"] == (role == "pilot")
            rig.capture(capture, "silent-buoy-carrier")
        if encounter == "broadcast":
            assert rig.view()["relaySkill"] == role
            check_station_draw(rig, f"broadcast/expanded/{role}")
        rig.button("advance")
        if rig.saved()["phase"] == "upgrade":
            rig.check_panel()
            rig.button("train-" + role)
    assert rig.saved()["phase"] == "won"
    assert len(rig.saved()["log"]) == 9
    rig.check_panel(expected_height=1024)
    check_station_draw(rig, f"broadcast/expanded/{role}")
    rig.capture(capture, "victory-atlas")
    rig.button("log")
    assert rig.view()["title"] == "Flight log"
    rig.exit()
    assert rig.page.locator("main h1").is_visible()
    rig.close()
    print(f"PASS {role} campaign, nine readable controller encounters, training and debrief")


def check_station_draw(rig, expected):
    drawn = rig.run("vrTest.geometryDraws")
    assert {item["eye"] for item in drawn if item["name"] == expected} == {"left", "right"}, (expected, drawn)
    assert {item["name"] for item in drawn} == {expected}, (expected, drawn)


def check_station_miss(browser):
    rig = Rig(browser, reduced_motion="reduce")
    rig.run(
        """() => {
          const game = FallowGame;
          const win = () => .95;
          let state = game.create('pilot', 2);
          for (let i = 0; i < 8; i++) {
            state = game.advance(game.roll(state, 'pilot', win));
            if (state.phase === 'upgrade') state = game.upgrade(state, 'pilot');
          }
          localStorage.setItem('fallow-signal.campaign.v2', JSON.stringify(state));
        }"""
    )
    rig.page.reload(wait_until="load")
    track_station(rig)
    rig.set_roll(0)
    rig.enter("controller", after_reload=True)
    assert rig.view()["encounterId"] == "broadcast"
    rig.button("roll-pilot")
    assert rig.saved()["phase"] == "rescue" and not rig.view().get("relaySkill")
    size = "compact" if rig.run("vrTest.panelHeight") == 480 else "expanded"
    check_station_draw(rig, f"broadcast/{size}")
    rig.button("rescue-accept")
    assert rig.saved()["phase"] == "result" and not rig.view().get("relaySkill")
    size = "compact" if rig.run("vrTest.panelHeight") == 480 else "expanded"
    check_station_draw(rig, f"broadcast/{size}")
    rig.button("advance")
    assert rig.saved()["phase"] == "lost"
    check_station_draw(rig, "broadcast/expanded")
    rig.exit()
    rig.close()
    print("PASS final-station lights remain inactive through pending, accepted miss and debrief")


def check_legacy(browser):
    rig = Rig(browser, reduced_motion="reduce")
    saves = json.loads((SIMULATOR.parent / "campaign-v1.json").read_text(encoding="utf-8"))["saves"]
    rig.run(
        "save => localStorage.setItem('fallow-signal.campaign.v1', JSON.stringify(save))",
        saves["start"],
    )
    rig.page.reload(wait_until="load")
    rig.page.set_viewport_size({"width": 360, "height": 640})
    assert rig.page.locator("main h1").inner_text() == "The Silent Buoy"
    assert rig.run("document.documentElement.scrollWidth <= innerWidth"), "The phone view overflows"
    rig.enter("controller", after_reload=True)
    assert rig.run("vrTest.panelHeight") == 1024, "The legacy fourth action needs the full panel"
    rig.button("focus")
    assert any(item["label"].startswith("Focus on") for item in rig.view()["actions"])
    rig.set_roll(.95)
    rig.button("roll-rigger")
    checkpoint = rig.run("JSON.parse(localStorage.getItem('fallow-signal.campaign.v1'))")
    assert checkpoint["version"] == 1 and checkpoint["phase"] == "result", checkpoint
    assert len(checkpoint["last"]["dice"]) == 4 and checkpoint["focus"] == 1
    rig.exit()
    rig.close()
    print("PASS legacy fourth action, v1 Focus and offline phone layout")


def check_terminal_warning(browser):
    rig = Rig(browser, reduced_motion="reduce")
    rig.run(
        """() => {
          const game = FallowGame;
          let state = game.create('pilot', 2);
          for (const skill of ['rigger', 'pilot', 'rigger', 'pilot', 'pilot']) {
            state = game.advance(game.rescue(game.roll(state, skill, () => 0), false));
            if (state.phase === 'upgrade') state = game.upgrade(state, 'pilot');
          }
          state = game.roll(state, 'listener', () => 0);
          localStorage.setItem('fallow-signal.campaign.v2', JSON.stringify(state));
        }"""
    )
    rig.page.reload(wait_until="load")
    saved = rig.saved()
    assert (saved["phase"], saved["hull"], saved["supplies"]) == ("rescue", 1, 0), saved
    assert "wreck" in rig.page.locator("main").inner_text().lower()
    rig.enter("controller", after_reload=True)
    rig.check_panel()
    choice = next(item for item in rig.view()["actions"] if item["id"] == "rescue-accept")
    assert "wreck" in choice["detail"].lower(), choice
    assert any("wreck" in item["label"].lower() for item in rig.run("vrTest.labels"))
    rig.button("rescue-accept")
    assert rig.saved()["hull"] == 0
    rig.button("advance")
    assert rig.saved()["phase"] == "lost"
    rig.button("log")
    assert rig.view()["title"] == "Flight log"
    rig.exit()
    rig.close()
    print("PASS lethal Pressure Line warning and lost-flight log")


def check_optional_recorder(browser):
    for asset in ("absent", "broken"):
        rig = Rig(browser, reduced_motion="reduce")
        if asset == "absent":
            rig.run("window.PressureRecorder = undefined")
        else:
            rig.run(
                """window.PressureRecorder = {
                  ...window.PressureRecorder,
                  dynamicGeometry() { throw new Error("Test recorder failure"); }
                }"""
            )
        rig.set_roll(.95)
        rig.enter("controller")
        rig.button("launch")
        rig.button("crew-listener")
        rig.click(rig.roll_key(2))
        assert rig.saved()["last"]["success"]
        rig.exit()
        rig.close()
    print("PASS missing recorder and failed recorder animation fallbacks")


def check_optional_station(browser):
    for source in ("undefined", "({geometry() { throw new Error('Test station failure'); }})"):
        rig = Rig(browser, reduced_motion="reduce")
        rig.run(
            """() => {
              const game = FallowGame;
              const win = () => .95;
              let state = game.create('pilot', 2);
              for (let i = 0; i < 6; i++) {
                state = game.advance(game.roll(state, 'pilot', win));
                if (state.phase === 'upgrade') state = game.upgrade(state, 'pilot');
              }
              localStorage.setItem('fallow-signal.campaign.v2', JSON.stringify(state));
            }"""
        )
        rig.page.reload(wait_until="load")
        rig.run("window.NeedleStation = " + source)
        rig.set_roll(.95)
        rig.enter("controller", after_reload=True)
        for encounter in STATION_ENCOUNTERS:
            assert rig.view()["encounterId"] == encounter
            rig.check_approaches(expected_height=480)
            rig.button("roll-pilot")
            assert rig.saved()["last"]["success"]
            rig.button("advance")
        assert rig.saved()["phase"] == "won"
        rig.exit()
        rig.close()
    print("PASS Needle Station campaign with missing and throwing optional geometry")


def desktop_action(page, action, *, within="main"):
    button = page.locator(f"{within} button[data-act={action}]")
    assert button.is_visible() and button.is_enabled(), (action, page.title())
    button.dispatch_event("click")


def assert_plate(page, expected):
    page.wait_for_function(
        """([selector, name]) => {
          const image = document.querySelector(selector);
          return image?.complete && image.naturalWidth > 0 &&
            new URL(image.currentSrc).pathname.endsWith('/' + name);
        }""",
        arg=[PLATE_IMAGE, expected],
    )
    assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), (
        expected, page.viewport_size
    )


def fly_desktop(page, widths, capture=None, plates=DESKTOP_ART):
    desktop_action(page, "launch")
    desktop_action(page, "crew-listener", within="dialog")
    page.evaluate("Math.random = () => .95")
    for encounter in ENCOUNTERS:
        state = page.evaluate("JSON.parse(localStorage.getItem('fallow-signal.campaign.v2'))")
        assert page.evaluate("s => FallowGame.encounter(s).id", state) == encounter
        assert state["phase"] == "encounter"
        wide, phone = plates[encounter]
        for width in widths:
            page.set_viewport_size({"width": width, "height": 640 if width == 360 else 768})
            selected = phone if width <= 600 else wide
            assert_plate(page, selected)
            if capture and width in (360, 1366):
                device = "phone" if width == 360 else "wide"
                page.locator(".scene").screenshot(path=capture / f"{encounter}-{device}.png")
        assert page.evaluate("JSON.parse(localStorage.getItem('fallow-signal.campaign.v2'))") == state
        desktop_action(page, "roll-listener")
        result = page.evaluate("JSON.parse(localStorage.getItem('fallow-signal.campaign.v2'))")
        assert result["phase"] == "result" and result["last"]["success"], result
        if encounter != "broadcast":
            assert_plate(page, selected)
        desktop_action(page, "advance")
        if page.locator("main button[data-act=train-listener]").is_visible():
            desktop_action(page, "train-listener")
    victory = page.evaluate("JSON.parse(localStorage.getItem('fallow-signal.campaign.v2'))")
    assert victory["phase"] == "won" and len(victory["log"]) == 9


@contextmanager
def local_game():
    with socket.socket() as port_test:
        port_test.bind(("127.0.0.1", 0))
        port = port_test.getsockname()[1]
    url = f"http://127.0.0.1:{port}/"
    server = subprocess.Popen(
        ["node", "server.cjs", "--port", str(port)], cwd=ROOT,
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


def check_desktop_plates(browser, capture):
    for game in (GAME, None):
        address = local_game() if game is None else nullcontext(game)
        with address as url:
            context = browser.new_context(
                offline=game is not None, viewport={"width": 1366, "height": 768}, reduced_motion="reduce"
            )
            errors, external, loaded = [], [], set()
            page = context.new_page()
            page.set_default_timeout(BROWSER_TIMEOUT)
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("response", lambda response: loaded.add(response.url) if response.ok else None)
            def record_request(request):
                if request.url.startswith(("http://", "https://")) and not (
                    game is None and request.url.startswith(url)
                ):
                    external.append(request.url)

            page.on("request", record_request)
            try:
                page.goto(url, wait_until="domcontentloaded" if game is None else "load")
                if game is None:
                    names = sorted({name for pair in DESKTOP_ART.values() for name in pair})
                    page.wait_for_function(
                        """names => {
                          const seen = new Set(performance.getEntriesByType('resource').map(item => item.name));
                          return names.every(name => seen.has(new URL('assets/' + name, document.baseURI).href));
                        }""",
                        arg=names,
                    )
                    for name in names:
                        assert url + "assets/" + name in loaded, f"The served initial page did not preload {name}"
                    context.set_offline(True)
                    assert page.evaluate(
                        "fetch('index.html?offline-probe',{cache:'no-store'}).then(() => false, () => true)"
                    ), "The HTTP test did not disconnect"
                output = capture / "desktop-plates" if capture and game is not None else None
                if output:
                    output.mkdir(exist_ok=True)
                fly_desktop(page, DESKTOP_WIDTHS if game is not None else (360, 1366), output)
            finally:
                context.close()
            assert not errors and not external, (errors, external)
    print("PASS local desktop and phone art, all six breakpoint widths, and preloaded HTTP art after going offline")


def check_plate_fallback(browser):
    wide, phone = DESKTOP_ART["threads"]
    for missing, width, expected in (
        ({phone}, 360, wide),
        ({wide}, 1366, "drift-wreck.webp"),
        ({wide, phone}, 360, "drift-wreck.webp"),
    ):
        with TemporaryDirectory(prefix="far-weather-plate-fallback-") as scratch:
            mirror = Path(scratch)
            for source in ROOT.iterdir():
                if source.suffix in (".js", ".css", ".html"):
                    shutil.copy2(source, mirror / source.name)
            shutil.copytree(ROOT / "assets", mirror / "assets", ignore=shutil.ignore_patterns(*missing))
            context = browser.new_context(
                offline=True, viewport={"width": width, "height": 640}, reduced_motion="reduce"
            )
            page = context.new_page()
            page.set_default_timeout(BROWSER_TIMEOUT)
            try:
                page.goto((mirror / "index.html").as_uri(), wait_until="load")
                desktop_action(page, "launch")
                desktop_action(page, "crew-pilot", within="dialog")
                page.evaluate("Math.random = () => .95")
                desktop_action(page, "roll-pilot")
                desktop_action(page, "advance")
                assert_plate(page, expected)
                desktop_action(page, "roll-pilot")
                assert_plate(page, expected)
                saved = page.evaluate("JSON.parse(localStorage.getItem('fallow-signal.campaign.v2'))")
                assert saved["phase"] == "result" and saved["last"]["success"]
            finally:
                context.close()
    print("PASS missing phone, missing wide and both missing encounter plate fallbacks")


def compare_recorder(browser, candidate, capture):
    variants = {}
    for use_surface in (False, True):
        name = "generated" if use_surface else "procedural"
        rig = Rig(browser, reduced_motion="reduce")
        rig.run(
            """() => {
              const state = FallowGame.create('pilot', 2);
              localStorage.setItem('fallow-signal.campaign.v2', JSON.stringify(state));
            }"""
        )
        rig.page.reload(wait_until="load")
        if use_surface:
            rig.page.add_script_tag(path=str(candidate))
        mesh = rig.run(
            """() => {
              vrTest.textureAudit = [];
              const surface = window.RecorderSurface;
              const old = window.PressureRecorder;
              window.PressureRecorder = Object.fromEntries(
                ['staticGeometry', 'dynamicGeometry', 'mountGeometry'].map(key => [key, (...args) => {
                  const vertices = old[key](...args);
                  vrTest.trackGeometry(key, vertices);
                  return vertices;
                }])
              );
              if (!surface) return null;
              const bytes = Uint8Array.from(atob(surface.vertices), c => c.charCodeAt(0));
              const encoded = new DataView(bytes.buffer);
              const vertices = Float32Array.from(
                {length: bytes.length / 4}, (_, i) => encoded.getFloat32(i * 4, true));
              vrTest.trackGeometry('generated', vertices);
              return {
                triangles: surface.triangles, stride: surface.stride, bounds: surface.bounds,
                meshBytes: bytes.length,
                atlasBytes: atob(surface.texture.split(',')[1]).length
              };
            }"""
        )
        if use_surface:
            assert mesh and mesh["stride"] == 5 and mesh["triangles"] * 60 == mesh["meshBytes"], mesh
        else:
            assert mesh is None, "The procedural reference unexpectedly contains a candidate surface"
        rig.enter("controller", after_reload=True)
        rig.point_away()
        if use_surface:
            rig.page.wait_for_function(
                """() => {
                  vrTest.step();
                  return vrTest.geometryDraws.some(draw => draw.name === 'generated');
                }"""
            )
        draws = rig.run("vrTest.geometryDraws")
        expected = {"generated", "mountGeometry", "dynamicGeometry"} if use_surface else {"staticGeometry", "dynamicGeometry"}
        for eye in ("left", "right"):
            visible = [draw for draw in draws if draw["eye"] == eye]
            assert {draw["name"] for draw in visible} == expected, (name, eye, visible)
            if use_surface:
                assert sum(draw["triangles"] for draw in visible if draw["name"] == "generated") == mesh["triangles"], visible
        rig.check_approaches(expected_height=480)
        for pose, lean in (("neutral", 0), ("lean-left", -.12), ("lean-right", .12)):
            rig.capture(capture, f"{name}-{pose}", lean=lean)
        rig.capture(capture, f"{name}-detail", crop=[0, 425, 202, 208])
        rig.set_roll(.75)
        rig.button("roll-listener")
        result = rig.saved()["last"]
        assert result["success"] and result["choiceId"] == "listener", result
        rig.capture(capture, f"{name}-result")
        rig.button("advance")
        assert rig.view()["encounterId"] == "threads"
        rig.exit()
        variants[name] = {
            "draws": draws,
            "mesh": mesh,
            "roll": result,
            "textures": rig.run("vrTest.textureAudit"),
            "assetBytes": (candidate if use_surface else ROOT / "assets" / "recorder.js").stat().st_size,
            "externalRequests": len(rig.network),
            "webglErrors": rig.run("vrTest.errors"),
        }
        rig.close()

    for eye in ("left", "right"):
        baseline = (capture / f"procedural-neutral-{eye}.png").read_bytes()
        generated = (capture / f"generated-neutral-{eye}.png").read_bytes()
        assert baseline != generated, f"The enabled recorder had no visible effect in the {eye} eye"
    assert variants["generated"]["roll"] == variants["procedural"]["roll"], "The candidate changed the roll"
    (capture / "recorder-comparison.json").write_text(json.dumps(variants, indent=2) + "\n", encoding="utf-8")
    print("PASS recorder A/B at neutral and 12 cm leans with no external requests or WebGL errors")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", type=Path, help="Chromium executable")
    parser.add_argument("--capture-dir", type=Path, help="Save stereo screenshots here")
    parser.add_argument("--compare-recorder", type=Path, help="Run the A/B capture with this RecorderSurface script")
    args = parser.parse_args()
    executable = str(args.browser.resolve()) if args.browser else None
    capture = args.capture_dir.resolve() if args.capture_dir else None
    candidate = args.compare_recorder.resolve() if args.compare_recorder else None
    if candidate and (not candidate.is_file() or capture is None):
        parser.error("--compare-recorder requires an existing candidate script and --capture-dir")
    if capture:
        capture.mkdir(parents=True, exist_ok=True)

    # Chromium can write a debug log in the process working directory.
    with TemporaryDirectory(prefix="far-weather-vr-") as scratch:
        original = Path.cwd()
        os.chdir(scratch)
        try:
            with sync_playwright() as play:
                browser = play.chromium.launch(
                    executable_path=executable,
                    args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
                )
                try:
                    if candidate:
                        compare_recorder(browser, candidate, capture)
                    else:
                        check_gaze(browser, capture)
                        check_controller_repeat(browser)
                        for role in ("pilot", "rigger", "listener"):
                            check_campaign(browser, capture if role == "listener" else None, role)
                        check_station_miss(browser)
                        check_legacy(browser)
                        check_terminal_warning(browser)
                        check_optional_recorder(browser)
                        check_optional_station(browser)
                        check_desktop_plates(browser, capture)
                        check_plate_fallback(browser)
                finally:
                    browser.close()
        finally:
            os.chdir(original)


if __name__ == "__main__":
    main()
