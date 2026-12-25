"""Offline browser regression for desktop, phone, and simulated seated VR.

Run with python test/vr-browser.py after installing Python Playwright and its
Chromium browser. Groups run in separate processes, up to --jobs at a time.
Use --only GROUP for one of the names from --list. Use --browser for a
different Chromium executable and
--capture-dir to preserve the left- and right-eye renders. Supply
--compare-recorder with a candidate recorder script to run the A/B comparison.
The desktop checks also use Node to serve the game before disconnecting.
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import nullcontext
from functools import partial
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

import decision_checks
import headset_checks
import prototype_checks
import record_checks
import storm_checks
from browser_support import BROWSER_TIMEOUT, GAME, ROOT, SIMULATOR, Rig, desktop_action, local_game


ENCOUNTERS = ("wake", "threads", "lock", "bowls", "tender", "front", "iris", "ledger", "broadcast")
STATION_ENCOUNTERS = ("iris", "ledger", "broadcast")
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
    entry = next(action for action in rig.view()["actions"] if action["id"] == "read-check-0")
    assert rig.view()["title"] == "Flight log" and "Focus decision pending" in entry["detail"], entry
    assert "5 short. 33% chance with 1 Focus." in rig.view()["body"], rig.view()["body"]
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
    rig.press()
    assert rig.view()["title"] == "The Silent Buoy"
    assert rig.saved()["phase"] == "encounter"
    # The same ray now lands on the Pilot approach after the screen reflow.
    rig.press()
    assert rig.saved()["phase"] == "encounter", "A repeated press selected the new screen's approach"
    # A deliberate movement to another point on the same card clears the guard.
    rig.aim({"x": pilot["x"] + 90, "y": pilot["y"]})
    rig.press()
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


def check_desktop_plates(browser, capture, games=(GAME, None)):
    for game in games:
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
        print("PASS " + ("preloaded HTTP art after going offline" if game is None
              else "local desktop and phone art at all six breakpoint widths"))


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


def checks(capture):
    """Independent groups. Each opens its own contexts and shares no state."""
    groups = {
        "gaze": partial(check_gaze, capture=capture),
        "controller-repeat": check_controller_repeat,
    }
    for role in ("pilot", "rigger", "listener"):
        groups["campaign-" + role] = partial(
            check_campaign, capture=capture if role == "listener" else None, role=role)
    groups |= {
        "station-miss": check_station_miss,
        "legacy": check_legacy,
        "terminal-warning": check_terminal_warning,
        "optional-recorder": check_optional_recorder,
        "optional-station": check_optional_station,
        "plates-file": partial(check_desktop_plates, capture=capture, games=(GAME,)),
        "plates-http": partial(check_desktop_plates, capture=capture, games=(None,)),
        "plate-fallback": check_plate_fallback,
    }
    return groups | decision_checks.CHECKS | headset_checks.CHECKS | record_checks.CHECKS | prototype_checks.CHECKS | storm_checks.CHECKS


def run_parallel(names, jobs, args):
    """Give each group its own process. Print a group's output when it ends."""
    command = [sys.executable, str(Path(__file__).resolve())]
    for flag, value in (("--browser", args.browser), ("--capture-dir", args.capture_dir)):
        if value:
            command += [flag, str(value.resolve())]

    def run(name):
        start = time.monotonic()
        try:
            done = subprocess.run(command + ["--only", name], capture_output=True, text=True,
                                  encoding="utf-8", errors="replace", timeout=300,
                                  env=os.environ | {"PYTHONUTF8": "1"})
            output, code = done.stdout + done.stderr, done.returncode
        except subprocess.TimeoutExpired as expired:
            output, code = f"Timed out after {expired.timeout} s", 1
        print(f"[{name} {time.monotonic() - start:.0f}s] {output.strip()}", flush=True)
        return code

    with ThreadPoolExecutor(jobs) as pool:
        codes = dict(zip(names, pool.map(run, names)))
    failed = [name for name, code in codes.items() if code]
    print(f"{len(names) - len(failed)} of {len(names)} browser groups passed")
    if failed:
        raise SystemExit("Failed: " + ", ".join(failed))


def main():
    # A console code page must not turn a reported failure into a crash.
    sys.stdout.reconfigure(errors="backslashreplace")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", type=Path, help="Chromium executable")
    parser.add_argument("--capture-dir", type=Path, help="Save stereo screenshots here")
    parser.add_argument("--compare-recorder", type=Path, help="Run the A/B capture with this RecorderSurface script")
    parser.add_argument("--only", nargs="+", metavar="GROUP", help="Run these groups in this process")
    parser.add_argument("--jobs", type=int, default=max(1, min(4, (os.cpu_count() or 1) // 6)),
                        help="Groups to run at once (default %(default)s)")
    parser.add_argument("--list", action="store_true", help="List the groups")
    args = parser.parse_args()
    executable = str(args.browser.resolve()) if args.browser else None
    capture = args.capture_dir.resolve() if args.capture_dir else None
    candidate = args.compare_recorder.resolve() if args.compare_recorder else None
    if candidate and (not candidate.is_file() or capture is None):
        parser.error("--compare-recorder requires an existing candidate script and --capture-dir")
    if capture:
        capture.mkdir(parents=True, exist_ok=True)
    groups = checks(capture)
    if args.list:
        print("\n".join(groups))
        return
    names = args.only or list(groups)
    if unknown := [name for name in names if name not in groups]:
        parser.error("Unknown group: " + ", ".join(unknown))
    if args.jobs > 1 and len(names) > 1 and not candidate:
        run_parallel(names, args.jobs, args)
        return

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
                        for name in names:
                            groups[name](browser)
                finally:
                    browser.close()
        finally:
            os.chdir(original)


if __name__ == "__main__":
    main()
