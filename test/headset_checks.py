"""Gaze, controller and session checks against the simulated headset."""

import re

from browser_support import GAME, MISSING_MUSIC, ROOT, Rig


RESET = "vrTest.space.dispatchEvent(new Event('reset')); vrTest.step()"
CREW = {"x": 768, "y": 414}  # A Choose key that sits over a Roll key on the next screen


def headset(browser, mode, start=None, roll=0):
    """Enter VR with an optional saved run built by a script that receives the engine."""
    rig = Rig(browser, reduced_motion="reduce")
    if start:
        rig.run("""source => localStorage.setItem('fallow-signal.campaign.v2',
          JSON.stringify(eval(source)(FallowGame)))""", start)
        rig.page.reload(wait_until="load")
    rig.set_roll(roll)
    rig.enter(mode, after_reload=bool(start))
    return rig


def finish(rig):
    assert not rig.run("vrTest.errors"), "WebGL errors"
    rig.close()


START = "game => game.create('pilot', 2)"
PENDING = "game => game.roll(game.create('pilot', 2), 'pilot', () => 0)"


def step(rig, *times):
    for elapsed in times:
        rig.run("async ms => { vrTest.step(ms); await vrTest.idle(); vrTest.step(); }", elapsed)


def shows(rig, label):
    return any(item["label"].startswith(label) for item in rig.run("vrTest.labels"))


def check_gaze_reset(browser):
    """R2. A recenter cannot turn a resting gaze into a new command."""
    for interrupted in (False, True):
        rig = headset(browser, "gaze")
        rig.button("launch")
        rig.point_away()
        rig.aim(CREW)
        step(rig, 1700)
        assert rig.saved()["specialty"] == "rigger" and rig.saved()["phase"] == "encounter"
        if interrupted:
            rig.run(RESET)
            assert shows(rig, "Look away to enable gaze")
        for elapsed in (3000, 3000):
            step(rig, elapsed)
            assert rig.saved()["phase"] == "encounter", f"A resting gaze rolled after {'a reset' if interrupted else 'launch'}"
        rig.point_away()
        rig.aim(CREW)
        assert not shows(rig, "Look away to enable gaze")
        step(rig, 1700)
        pending = rig.saved()
        assert pending["phase"] == "rescue" and pending["pending"]["choiceId"] == "rigger", pending
        assert pending["pending"]["dice"] == [1, 1, 1]
        finish(rig)

    # The same rule holds over a rescue, and for every other way of losing the ray.
    interruptions = {
        "reset": RESET,
        "controller loss": "vrTest.setMode('controller'); vrTest.step(); vrTest.setMode('gaze'); vrTest.step()",
        "hidden session": "vrTest.setVisibility('hidden'); vrTest.step(5000); vrTest.setVisibility('visible'); vrTest.step()",
        "system menu": "vrTest.setVisibility('visible-blurred'); vrTest.step(5000); vrTest.setVisibility('visible'); vrTest.step()",
    }
    rig = headset(browser, "gaze", PENDING)
    for name, script in interruptions.items():
        rig.point_away()
        rig.aim(rig.label("Spend 1 Focus"))
        step(rig, 1500)
        rig.run(script)
        assert shows(rig, "Look away to enable gaze"), name
        step(rig, 3000, 3000)
        assert rig.saved()["phase"] == "rescue", f"A {name} spent Focus"
    # A tracking gap restarts the dwell but keeps the ray's meaning.
    rig.point_away()
    rig.aim(rig.label("Spend 1 Focus"))
    step(rig, 1500)
    rig.run("vrTest.tracked = false; vrTest.step(5000); vrTest.tracked = true; vrTest.step()")
    step(rig, 1500)
    assert rig.saved()["phase"] == "rescue", "A tracking gap counted toward the dwell"
    step(rig, 200)
    assert rig.saved()["last"]["decision"] == "spend"
    finish(rig)

    # A save warning shares the row with the instruction instead of replacing it.
    rig = headset(browser, "gaze", START)
    rig.run("""() => { Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); }; }""")
    rig.click(rig.roll_key())
    rig.aim(rig.label("Spend 1 Focus"))
    rig.run(RESET)
    assert shows(rig, "Saving unavailable") and shows(rig, "Look away to enable gaze")
    rig.check_panel(expected_height=480)
    finish(rig)

    # A reset makes old controller coordinates useless, so the double-press window covers every key.
    rig = headset(browser, "controller", START)
    rig.aim(rig.roll_key())
    rig.run("async () => { vrTest.select(); await vrTest.idle(); vrTest.step(); }")
    assert rig.saved()["phase"] == "rescue"
    rig.run(RESET)
    rig.aim(rig.label("Accept miss"))
    rig.press()
    assert rig.saved()["phase"] == "rescue", "A press inside the double-press window survived a reset"
    rig.run("vrTest.step(600)")
    rig.press()
    assert rig.saved()["last"]["decision"] == "accept"
    finish(rig)
    print("PASS resets, controller loss and hidden sessions require a fresh deliberate gaze")


def check_gaze_sources(browser):
    """R2b. One activation path at a time for devices that report gaze as an input source."""
    rig = headset(browser, "gaze-source")
    rig.run("vrTest.adapter.activate('launch'); vrTest.step(400); vrTest.step()")
    rig.aim(CREW)
    step(rig, 1700)
    chosen = rig.saved()
    assert chosen["specialty"] == "rigger", "A gaze source without a button cannot select"
    # The button release that follows a completed dwell belongs to the same command.
    rig.run("async () => { vrTest.release(); await vrTest.idle(); vrTest.step(); }")
    assert rig.saved() == chosen, "A select right after a dwell chose the next screen's command"
    # From here the player has shown a working button, so dwell stays off.
    rig.point_away()
    rig.aim(rig.roll_key())
    step(rig, 3000, 3000)
    assert rig.saved() == chosen, "Dwell stayed armed beside native select"
    assert shows(rig, "Aim and select")
    rig.press()
    assert rig.saved()["phase"] == "rescue" and rig.saved()["pending"]["choiceId"] == "pilot"
    finish(rig)

    # A press that starts during a dwell takes over from it.
    rig = headset(browser, "gaze-source", START)
    rig.aim(rig.roll_key())
    step(rig, 1500)
    rig.run("vrTest.pressStart()")
    step(rig, 500)
    assert rig.saved()["phase"] == "encounter", "Dwell fired while the button was down"
    rig.run("async () => { vrTest.release(); await vrTest.idle(); vrTest.step(); }")
    assert rig.saved()["phase"] == "rescue"
    # Losing the source brings dwell back, after a neutral ray.
    rig.run("vrTest.setMode('gaze'); vrTest.step(600)")
    rig.point_away()
    rig.aim(rig.label("Accept miss"))
    step(rig, 1700)
    assert rig.saved()["last"]["decision"] == "accept", "Losing the button left no way to select"
    finish(rig)

    # With a controller present, the head ray neither dwells nor selects.
    rig = headset(browser, "mixed", START)
    rig.run("({x,y}) => { vrTest.aim(x,y,'gaze'); vrTest.aim(768,20,'mixed'); vrTest.step(); }", rig.roll_key())
    step(rig, 3000, 3000)
    rig.run("vrTest.select('gaze')")
    step(rig, 0)
    assert rig.saved()["phase"] == "encounter", "The head ray acted beside a controller"
    rig.aim(rig.roll_key())
    rig.press()
    assert rig.saved()["phase"] == "rescue"
    finish(rig)
    print("PASS gaze sources with and without native select, and beside a controller")


def check_pinch(browser):
    """A pointer that comes and goes with each pinch must not leave gaze choosing between pinches."""
    rest = "vrTest.setMode('gaze'); vrTest.step()"  # No pointer is listed

    def pinch(rig, target, mode="pinch", drawn=True):
        rig.run("([point, mode]) => vrTest.aim(point.x, point.y, mode)", [target, mode])
        rig.run("""async ([mode, drawn]) => {
          vrTest.setMode(mode);
          vrTest.pressStart();
          if (drawn) vrTest.step();
          vrTest.release();
          vrTest.setMode("gaze");
          await vrTest.idle();
          vrTest.step();
        }""", [mode, drawn])

    def face(rig, target):
        """Turn the head from a neutral spot to a key and hold still, without a pinch."""
        rig.point_away()
        rig.aim(target)
        step(rig, 3000, 3000)

    for mode in ("pinch", "hand"):
        rig = headset(browser, "gaze", START)
        rig.run("vrTest.step(600)")
        pinch(rig, rig.roll_key(), mode)
        assert rig.saved()["phase"] == "rescue", f"The first {mode} did not roll"
        waiting = rig.saved()
        for name, script in {
            "pause": rest,
            "reset": RESET,
            "system menu": "vrTest.setVisibility('visible-blurred'); vrTest.step(5000); vrTest.setVisibility('visible'); vrTest.step()",
            "hidden session": "vrTest.setVisibility('hidden'); vrTest.step(5000); vrTest.setVisibility('visible'); vrTest.step()",
        }.items():
            rig.run(script)
            face(rig, rig.label("Accept miss"))
            assert rig.saved() == waiting, f"A resting head chose after a {mode} and a {name}"
            assert shows(rig, "Aim and select"), "The console still asks for gaze"
        # A pinch that starts and ends between two frames was never drawn, so it does nothing.
        pinch(rig, rig.label("Accept miss"), mode, drawn=False)
        assert rig.saved() == waiting, "An undrawn pointer chose"
        # The head stays on one key while the pinch chooses another, once.
        pinch(rig, rig.label("Spend 1 Focus"), mode)
        assert rig.saved()["last"]["decision"] == "spend", "The pinch did not choose its own key"
        assert rig.saved()["phase"] == "result", "One pinch chose twice"
        # Leaving and entering again on the same page keeps the lesson.
        chosen = rig.saved()
        pinch(rig, rig.label("Exit VR"), mode)
        assert rig.run("vrTest.ended"), "A pinch did not exit"
        rig.enter("gaze")
        face(rig, rig.label("Next encounter"))
        assert rig.saved() == chosen, f"Gaze returned after re-entry on a {mode} headset"
        finish(rig)

    # A hand that drops out of view before its first pinch can still come back, so gaze stays off.
    rig = headset(browser, "hand", START)
    rig.run(rest)
    face(rig, rig.roll_key())
    assert rig.saved()["phase"] == "encounter", "Gaze took over from a lowered hand"
    finish(rig)
    print("PASS pinches and hands choose once each, and a resting head chooses nothing between them")


def check_gaze_targets(browser):
    """R2c. Two keys with one command keep separate dwells, and an overlay suspends input only."""
    rig = headset(browser, "gaze", """game => {
      let run = game.create('pilot', 2);
      while (run.phase !== 'lost') {
        if (run.phase === 'upgrade') run = game.upgrade(run, 'pilot');
        else run = game.advance(game.rescue(game.roll(run, 'rigger', () => 0), false));
      }
      return run;
    }""")
    rig.point_away()
    rig.aim(rig.label("Log"))
    step(rig, 950)
    rig.aim(rig.label("Read flight log"))
    step(rig, 750)
    assert rig.view()["title"] == "Mission lost", "Two short looks added up to one selection"
    step(rig, 900)
    assert rig.view()["title"] == "Flight log"
    finish(rig)

    rig = headset(browser, "controller", START)
    rig.aim(rig.roll_key())
    beam = rig.run("vrTest.step(); vrTest.lines")
    assert beam > 0
    rig.run("vrTest.setVisibility('visible-blurred'); vrTest.step(); vrTest.step()")
    assert rig.run("vrTest.draws") > 0, "The cockpit went blank under a system menu"
    assert rig.run("vrTest.lines") == 0, "A pointer was drawn while the system menu had the input"
    rig.press()
    rig.run("vrTest.setVisibility('hidden'); vrTest.step()")
    assert rig.run("vrTest.draws") == 0
    rig.press()
    rig.run("vrTest.setVisibility('visible'); vrTest.step()")
    assert rig.run("vrTest.draws") > 0 and rig.run("vrTest.lines") > 0
    assert rig.saved()["phase"] == "encounter", "A suspended session accepted a command"
    rig.press()
    assert rig.saved()["phase"] == "rescue"
    finish(rig)

    rig = Rig(browser, reduced_motion="reduce")
    rig.context.add_init_script(MISSING_MUSIC)
    rig.run("localStorage.setItem('fallow-signal.campaign.v2', JSON.stringify(FallowGame.create('pilot', 2)))")
    rig.page.reload(wait_until="load")
    rig.enter("controller", after_reload=True)
    rig.click(rig.label("Music off"))
    rig.page.wait_for_function("vrTest.adapter.view().musicFailed")
    rig.run("vrTest.step(400); vrTest.step()")
    rig.label("No music")
    rig.check_approaches(expected_height=480)
    # A command that throws is reported, and the next one still works.
    rig.run("() => { ExpeditionMusic.enable = () => { throw Error('Broken command'); }; }")
    rig.click(rig.label("No music"))
    assert rig.errors == ["Broken command"], rig.errors
    rig.errors.clear()
    before = rig.view()["title"]
    rig.click(rig.label("Guide"))
    assert rig.view()["title"] != before, "A broken command locked the console"
    finish(rig)
    print("PASS separate dwell targets, an inactive cockpit under a system menu, and a missing-music label")


def check_headset_save(browser):
    """The headset can review and resolve the same save conflict."""
    rig = Rig(browser, reduced_motion="reduce")
    rig.run("""() => localStorage.setItem('fallow-signal.campaign.v2',
      JSON.stringify(FallowGame.create('pilot', 2)))""")
    rig.page.reload(wait_until="load")
    rig.set_roll(0)
    rig.enter("gaze", after_reload=True)
    other = rig.context.new_page()
    other.goto(GAME, wait_until="load")
    other.evaluate("localStorage.setItem('fallow-signal.campaign.v2', '{')")
    rig.page.wait_for_function("vrTest.adapter.view().saveReview")
    rig.point_away()
    rig.run("vrTest.step(400); vrTest.step()")
    rig.check_approaches(expected_height=480)
    rig.click(rig.label("Unsaved · review"))
    assert rig.view()["title"] == "Choose which expedition to keep", rig.view()
    rig.check_panel(expected_height=1024)
    rig.button("deck")
    rig.click(rig.roll_key())
    assert rig.view()["rescue"]
    assert rig.run("localStorage.getItem('fallow-signal.campaign.v2')") == "{"
    rig.click(rig.label("Unsaved · review"))
    rig.button("save-keep")
    assert rig.view()["rescue"] and not rig.view()["saveNotice"]
    assert rig.saved()["pending"]["dice"] == [1, 1, 1]
    rig.exit()
    rig.close()
    print("PASS headset save review and recovery with gaze alone")


# A one-triangle recorder package in the format that tools/art/recorder_asset.py writes.
RECORDER_PACKAGE = """([changes, size]) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  canvas.getContext('2d').fillRect(0, 0, size, size);
  const vertices = Float32Array.from([-1.3,-.5,-1.4,0,0, -1.2,-.5,-1.4,1,0, -1.2,-.4,-1.4,1,1]);
  if (changes.vertex) vertices[changes.vertex[0]] = changes.vertex[1];
  const surface = {
    version: 1, stride: 5, triangles: 1, texture: canvas.toDataURL('image/webp'),
    vertices: btoa(String.fromCharCode(...new Uint8Array(vertices.buffer))), ...changes.fields
  };
  vrTest.trackGeometry('baked', vertices);
  const recorder = window.PressureRecorder;
  window.PressureRecorder = {...recorder, staticGeometry(...args) {
    const drawn = recorder.staticGeometry(...args);
    vrTest.trackGeometry('procedural', drawn);
    return drawn;
  }};
  window.RecorderSurface = surface;
}"""


def check_recorder_surface(browser):
    """R8. A baked recorder replaces the procedural one only when its package is sound."""
    cases = {
        "valid": ({}, 512),
        "wrong version": ({"fields": {"version": 2}}, 512),
        "missing vertices": ({"fields": {"triangles": 2}}, 512),
        "not base64": ({"fields": {"vertices": "%%%"}}, 512),
        "outside the seat": ({"vertex": [0, 4]}, 512),
        "outside the texture": ({"vertex": [3, 1.5]}, 512),
        "not a number": ({"vertex": [1, None]}, 512),
        "unsupported texture size": ({}, 256),
        "broken texture": ({"fields": {"texture": "data:image/webp;base64,AAAA"}}, 512),
    }
    for name, (changes, size) in cases.items():
        rig = Rig(browser, reduced_motion="reduce")
        warnings = []
        rig.page.on("console", lambda message: warnings.append(message.text) if message.type == "warning" else None)
        if changes.get("vertex", [0, 0])[1] is None:
            changes = {"vertex": [1, float("nan")]}
        rig.run(RECORDER_PACKAGE, [changes, size])
        rig.enter("controller")
        rig.page.wait_for_timeout(100)
        rig.run("vrTest.step(); vrTest.step()")
        drawn = {item["name"] for item in rig.run("vrTest.geometryDraws")}
        complaint = [text for text in warnings if "procedural recorder" in text]
        if name == "valid":
            assert "baked" in drawn and "procedural" not in drawn and not complaint, (name, drawn, complaint)
        else:
            assert "procedural" in drawn and "baked" not in drawn and len(complaint) == 1, (name, drawn, complaint)
        finish(rig)
    print("PASS one valid and eight malformed recorder packages")


# Paint an icon the way the console does and compare it with the page's own SVG.
ICON_INK = """async ([path, markup]) => {
  const size = 72, ink = draw => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size * 2;
    const ctx = canvas.getContext('2d');
    draw(ctx);
    const data = ctx.getImageData(0, 0, size * 2, size * 2).data;
    return Array.from({length: data.length / 4}, (_, i) => data[i * 4 + 3] > 100);
  };
  const console = ink(ctx => {
    ctx.translate(size / 2, size / 2); ctx.scale(size / 24, size / 24);
    ctx.lineWidth = 1.55; ctx.lineCap = ctx.lineJoin = 'round';
    ctx.stroke(new Path2D(path));
  });
  const image = new Image();
  image.src = 'data:image/svg+xml,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none"
      stroke="black" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">${markup}</svg>`);
  await image.decode();
  const page = ink(ctx => ctx.drawImage(image, size / 2, size / 2, size, size));
  return {ink: console.filter(Boolean).length, stray: console.filter((on, i) => on && !page[i]).length,
          missing: page.filter((on, i) => on && !console[i]).length};
}"""


def check_headset_icons(browser):
    """Every cockpit icon draws the same shape as the page's SVG of that name."""
    source = (ROOT / "app.js").read_text(encoding="utf-8")
    drawings = dict(re.findall(r"^    (\w+): '(<.+>)',?$", source, re.M))
    rig = headset(browser, "controller")
    icons = {tool: path for tool, path in rig.view()["tools"].items()}
    for command in ("launch", "crew-pilot"):
        icons |= {action["id"]: action["symbol"] for action in rig.view()["actions"]}
        rig.button(command)
    icons |= {action["id"]: action["symbol"] for action in rig.view()["actions"]}
    names = {"guide": "book", "sound": "audio", "exit": "close", "roll": "dice", "launch": "ship"}
    names |= {f"{command}-{skill}": skill for command in ("crew", "roll") for skill in ("pilot", "rigger", "listener")}
    assert len(icons) == 15, icons
    for name, path in icons.items():
        drawing = drawings[names.get(name, name)]
        result = rig.run(ICON_INK, [path, drawing])
        assert result["ink"] > 80, (name, "draws nothing", path)
        assert result["stray"] + result["missing"] <= .06 * result["ink"], (name, result)
    finish(rig)
    print(f"PASS {len(icons)} cockpit icons match the page")


CHECKS = {
    "headset-icons": check_headset_icons,
    "recorder-surface": check_recorder_surface,
    "gaze-reset": check_gaze_reset,
    "gaze-sources": check_gaze_sources,
    "pinch": check_pinch,
    "gaze-targets": check_gaze_targets,
    "headset-save": check_headset_save,
}
