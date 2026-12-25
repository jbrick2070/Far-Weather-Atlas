"""The Paper Forecast playtest copies: playable on both displays and unable to touch a real save."""

import re
import subprocess
import tempfile
from functools import partial
from pathlib import Path

from browser_support import CAMPAIGN, ROOT, Rig, desktop_action
from headset_checks import finish
from record_checks import SHOW_RUN, words

# Every crossing, forecast and final check after each pair of trained skills.
STATIONS = """version => {
  const game = FallowGame, skills = ['pilot', 'rigger', 'listener'], runs = new Map();
  for (const role of skills) for (const first of skills) for (const second of skills)
    for (const ferry of skills) for (const reader of skills) for (const value of [0, .95]) {
      let run = game.create(role, version);
      for (let turn = 0; turn < 8; turn++) {
        run = game.roll(run, turn === 2 ? ferry : turn === 7 ? reader : role, () => turn === 7 ? value : .95);
        if (run.phase === 'rescue') run = game.rescue(run, false);
        run = game.advance(run);
        if (run.phase === 'upgrade') {
          runs.set(['cross', role, ferry, ...run.upgrades].join(), run);
          run = game.upgrade(run, [first, second][run.upgrades.length]);
        } else if (turn === 6) runs.set(['ledger', first, second].join(), run);
        // Final checks that would show the same targets and reasons count once.
        else if (turn === 7) runs.set(skills.map(skill => game.preview(run, skill)).map(({target, reason}) => target + reason).join(), run);
      }
    }
  return [...runs.values()];
}"""


def check_prototype(browser, benefit):
    with tempfile.TemporaryDirectory() as folder:
        subprocess.run(["node", "prototypes/forecast.cjs", str(benefit), folder], cwd=ROOT, check=True,
                       stdout=subprocess.DEVNULL)
        check_copy(browser, benefit, (Path(folder) / "index.html").as_uri())
    print(f"PASS the {benefit}-point forecast playtest copy on both displays, apart from real saves")


# The better finish for each pair of trained skills, whichever of them reads the forecast.
BEST_SPLITS = """([run, benefit]) => ['pilot', 'rigger', 'listener'].filter(id => run.upgrades[0] && id !== run.upgrades[0]).map(id => {
  const trained = {...FallowGame.upgrade(run, id), sector: 2, node: 2};
  return FlightRecord.percent(Math.max(...[id, run.upgrades[0]].map(skill => {
    const check = FallowGame.preview(trained, skill);
    return FallowGame.passChance(check.pool, check.target - benefit);
  })));
})"""


REAL_SAVE = '{"version":2,"note":"real"}'


def open_copy(browser, name, address):
    """Launch a copy beside a real save. Nothing that it stores may touch that save."""
    slot = f"far-weather-atlas.prototype.{name}.campaign"
    rig = Rig(browser, reduced_motion="reduce", address=address)
    # Files on one computer share storage, so a real expedition can sit beside the copy.
    rig.run("([slot, save]) => localStorage.setItem(slot, save)", [CAMPAIGN, REAL_SAVE])
    rig.page.reload(wait_until="load")
    assert rig.page.locator(".playtest").is_visible()
    rig.set_roll(.95)
    desktop_action(rig.page, "launch")
    desktop_action(rig.page, "crew-pilot", within="dialog")
    desktop_action(rig.page, "roll-pilot")
    desktop_action(rig.page, "advance")
    rig.page.reload(wait_until="load")
    assert rig.page.locator("h1").inner_text() == "Spindle Field"
    stored = rig.run("() => ({...localStorage})")
    assert stored.pop(CAMPAIGN) == REAL_SAVE
    assert set(stored) == {slot, slot.replace(".campaign", ".commit")}, stored
    databases = rig.run("async () => (await indexedDB.databases()).map(item => item.name)")
    assert databases == [f"far-weather-atlas.prototype.{name}"], databases
    return rig, SHOW_RUN.replace("fallow-signal.campaign.v2", slot)


def read_guide(rig, title):
    """Open one subject of the guide in the headset. The guide and the subject each fit on one page."""
    rig.click(rig.label("Guide"))
    for key in (rig.label(title), None):
        info = rig.check_panel(expected_height=1024)
        assert "Next" not in {item["label"] for item in info["labels"]}, "The guide needs a second page"
        if key:
            rig.click(key)
    return words(rig, left=0, right=750)


def check_copy(browser, benefit, address):
    rig, show = open_copy(browser, f"forecast-{benefit}", address)
    runs = rig.run(STATIONS, benefit)
    rig.page.set_viewport_size({"width": 360, "height": 640})
    seen = {"crossing": 0, "forecast": 0, "final": 0}
    for run in runs:
        rig.run(show, run)
        text = " ".join(rig.page.locator("main").inner_text().split())
        trained = set(run["upgrades"])
        if run["phase"] == "upgrade":
            assert f"take {benefit} off the other's final target" in text, text
            assert text.count(" passes the forecast, ") == 2 * len(run["upgrades"]), text
            for chance in rig.run(BEST_SPLITS, [run, benefit]):
                assert re.search(rf" passes the forecast, \w+ {re.escape(chance)}\.", text), (chance, text)
            seen["crossing"] += 1
        elif run["node"] == 1:
            assert text.count(f"A pass takes {benefit} off") == (2 if len(trained) == 2 else 0), text
            seen["forecast"] += 1
        else:
            reading = run["log"][-1]
            helped = reading["success"] and len(trained) == 2 and reading["choiceId"] in trained
            assert ("The forecast marks the moment to send." in text) == helped, (reading, text)
            seen["final"] += 1
        assert rig.page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (run["phase"], text[:80])
    assert min(seen.values()) >= 9, seen

    rig.page.set_viewport_size({"width": 1366, "height": 768})
    rig.enter("controller", after_reload=True)
    for run in runs:
        rig.run(show, run)
        rig.check_approaches()
        if run["phase"] == "upgrade":
            text = words(rig, left=802, right=1536)
            for action in rig.view()["actions"]:
                assert all(word in text for word in action["detail"].split()), (action, text)
    assert f"drops by {benefit} for the other" in read_guide(rig, "Train at each crossing")
    finish(rig)


CHECKS = {f"prototype-{benefit}": partial(check_prototype, benefit=benefit) for benefit in (3, 4)}
