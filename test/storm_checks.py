"""The storm playtest copies. A virtual player flies them by reading the screen.

    python test/storm_checks.py storm --flights 45 --browser <path>

plays that many expeditions for each starting skill on the page and reports how they
went. The suite plays a few.
"""

import argparse
import json
import re
import subprocess
import tempfile
from functools import partial
from pathlib import Path

from browser_support import CAMPAIGN, ROOT
from headset_checks import finish
from prototype_checks import REAL_SAVE, open_copy, read_guide
from record_checks import words

VERSIONS = {"storm": 5, "storm-crew": 6}
RISE = {"storm": 8, "storm-crew": 7}
HELP_STOPS = ((0, 2), (1, 2), (2, 1))
CREW_HELP = "A pass here takes 2 off the final target for the other two skills."

# Both crossings, each stop after them, and the Focus decisions that say more than the
# game's own: a miss under the storm, and one where a pass would earn crew help. Every
# forecast meets every ferry result, and so does every landing. The starting skill takes
# turns, unless all is set.
STATES = """([version, all]) => {
  const game = FallowGame, skills = ['pilot', 'rigger', 'listener'], runs = new Map();
  skills.forEach((role, r) => skills.forEach((ferry, f) => { for (const passed of [true, false])
    for (let order = 1; order <= 6; order++) for (const roll of [1, 7, 10]) {
      if (!all && (r + f + order) % 3) continue;
      let run = game.create(role, version);
      for (let turn = 0; turn < 9; turn++) {
        // Stops say the same for every skiff that met the same storm. Once it has landed, they
        // also count the ferry's help, and the last one says whose it is.
        const over = game.stormOver(run), storm = over || run.storm?.order, helped = Boolean(over) && passed;
        const stop = all ? [turn, role, ferry, passed, storm].join() : [turn, storm, helped, helped && turn === 8 && ferry].join();
        if (turn > 1) runs.set(stop, run);
        if (turn === 8) runs.set('focus' + stop, game.roll(run, over, () => 0));
        if (game.helpStops?.includes(game.encounter(run).id))
          for (const skill of skills) runs.set(['focus', turn, skill, all && role].join(), game.roll(run, skill, () => 0));
        if (turn === 8) break;
        run = game.roll(run, turn === 2 ? ferry : role, () => turn === 2 && !passed ? 0 : .95);
        if (run.phase === 'rescue') run = game.rescue(run, false);
        run = game.advance(run, () => turn === 2 ? (order - .5) / 6 : (roll - .5) / 10);
        if (run.phase === 'upgrade') {
          runs.set(['cross', turn, all && role, ferry, passed, game.stormOver(run) || order].join(), run);
          run = game.upgrade(run, role);
        }
      }
    } }));
  return [...runs.values()];
}"""
# What the rules say about a run, in the page's words.
FACTS = """run => {
  const game = FallowGame, name = skill => skill && game.specialties.find(role => role.id === skill).name;
  const visit = {...run, sector: 2, node: 2};
  return { over: name(game.stormOver(run)),
    forecast: game.stormForecast(run)?.map(({skill, chance}) => [name(skill), Math.round(chance * 100)]) || null,
    chances: (game.stormForecast(run) || []).filter(entry => entry.chance).map(({skill}) => {
      const {target} = game.preview(visit, skill), [clear, stormed] = [0, game.stormRise].map(extra =>
        [0, 1].map(more => FlightRecord.percent(game.passChance(run.skills[skill] + more, target + extra))).join(' → '));
      return `Chance before Focus: clear ${clear}, stormed ${stormed}.`;
    }),
    finals: game.specialties.map(({id, name}) => [name, game.preview(visit, id).target]),
    reasons: game.specialties.map(({id}) => game.preview(visit, id).reason) };
}"""

# A player who knows the odds of dice and nothing about the code. Everything else is
# read from the page. Focus goes to an even chance, or to a miss that ends the flight.
PLAYER = """async ([flights, role, seed]) => {
  const screen = document.querySelector('#screen'), pass = FallowGame.passChance;
  let n = seed;
  Math.random = () => { n = n + 0x6d2b79f5 | 0; let t = Math.imul(n ^ n >>> 15, 1 | n);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const press = async (act, within = '#screen') => {
    const key = document.querySelector(`${within} [data-act="${act}"]`);
    if (!key || key.disabled) throw new Error(`No ${act} on: ${screen.innerText}`);
    key.click();
    do await new Promise(done => setTimeout(done)); while (screen.hasAttribute('aria-busy'));
  };
  const best = list => list.reduce((a, b) => b.score > a.score ? b : a);
  const percent = text => text === 'under 1%' ? .005 : text === 'over 99%' ? .995 : parseInt(text) / 100;
  const records = [];
  for (let flight = 0; flight < flights; flight++) {
    const record = { crossings: [], stops: 0 };
    await press(screen.querySelector('[data-act=restart]') ? 'restart' : 'launch');
    if (!document.querySelector(`#panel [data-act=crew-${role}]`)) await press('launch', '#panel');
    await press('crew-' + role, '#panel');
    while (true) {
      const text = screen.querySelector('.scene').innerText.replace(/\\s+/g, ' ');
      const lessons = [...screen.querySelectorAll('[data-act^=train-]')], cards = [...screen.querySelectorAll('.action-card')];
      if (lessons.length) {
        // A clear and a stormed chance count as much as the forecast says.
        const options = lessons.map(card => {
          const text = card.innerText, risk = (text.match(/under the storm \\((\\d+)%\\)/)?.[1] || 0) / 100;
          const [clear, stormed = clear] = [...text.split('Chance')[1].matchAll(/→ ((?:under |over )?\\d+%)/g)].map(found => percent(found[1]));
          return { act: card.dataset.act, score: (1 - risk) * clear + risk * stormed };
        });
        const pick = best([...options].sort((a, b) => (b.act === 'train-' + role) - (a.act === 'train-' + role)));
        const storm = JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.endsWith('.campaign') && key.includes('.prototype.storm')))).storm;
        record.crossings.push({ text, storm, pick: pick.act.slice(6), shown: options.map(({act, score}) => [act.slice(6), score]) });
        await press(pick.act);
      } else if (cards.length) {
        record.stops++;
        await press(best(cards.map(card => {
          const [, dice, target] = card.querySelector('.action-info').innerText.replace(/\\s+/g, ' ').match(/(\\d+) dice .*Target (\\d+)/i);
          return { act: card.dataset.act, score: pass(Number(dice), Number(target)) };
        })).act);
      } else if (screen.querySelector('[data-act=rescue-spend]')) {
        const heading = screen.querySelector('#rescue-heading').innerText, odds = heading.match(/(\\d+)% chance/);
        await press(screen.querySelector('.result-panel .loss') || !odds && !/under 1%/.test(heading) || odds && Number(odds[1]) >= 50 ? 'rescue-spend' : 'rescue-accept');
      } else if (screen.querySelector('[data-act=advance]')) await press('advance');
      else {
        record.won = /The warning got through/.test(text);
        records.push(record);
        break;
      }
    }
  }
  return records;
}"""


def check_records(kind, records):
    """What the player read about the storm must match the save, and the forecast must keep its word."""
    for record in records:
        landed = None
        for number, crossing in enumerate(record["crossings"]):
            text = crossing["text"]
            if number == 0:
                assert crossing["storm"]["roll"] is None, "The save gives the landing away"
                forecast = dict(re.findall(r"(Pilot|Rigger|Listener) (\d+%|clear)", text.split("Forecast: ")[1].split(". ")[0]))
                assert len(forecast) == 3, text
            else:
                landed = re.search(r"The storm has settled over the (\w+)'s relay", text)[1]
                assert forecast[landed] != "clear", (forecast, landed)
                assert crossing["storm"]["order"] == record["crossings"][0]["storm"]["order"]
    assert all(record["stops"] == 9 for record in records if record["won"])


def copy_folder(kind, folder):
    subprocess.run(["node", "prototypes/storm.cjs", kind, folder], cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
    return (Path(folder) / "index.html").as_uri()


# Show each run on the page and read it back. Both Focus keys must stay in view.
READ = """([show, facts, runs]) => runs.map(run => {
  eval(show)(run);
  document.querySelector('#rescue-heading')?.closest('.result-panel').scrollIntoView({block: 'start'});
  return [eval(facts)(run), document.querySelector('main').innerText, document.documentElement.scrollWidth <= innerWidth &&
    [...document.querySelectorAll('[data-act^=rescue-]')].every(key => key.getBoundingClientRect().bottom <= innerHeight)];
})"""


def check_screens(rig, show, kind, part=slice(None), everything=False):
    """The page at phone width and the headset console say what the rules say, and all of it fits."""
    runs = rig.run(STATES, [VERSIONS[kind], everything])[part]
    assert runs, "This part has no screens"
    rig.page.set_viewport_size({"width": 360, "height": 640})
    facts = []
    for run, (fact, text, fits) in zip(runs, rig.run(READ, [show, FACTS, runs])):
        check_text(kind, run, fact, " ".join(text.split()))
        assert fits, (run["phase"], text[:80])
        facts.append(fact)
    rig.page.set_viewport_size({"width": 1366, "height": 768})
    rig.enter("controller", after_reload=True)
    for run, fact in zip(runs, facts):
        rig.run(show, run)
        check = rig.check_panel if run["phase"] == "rescue" else rig.check_approaches
        check(expected_height=1024 if run["phase"] == "upgrade" else 480)
        labels = [item["label"] for item in rig.run("vrTest.labels")]
        assert "Next" not in labels, ("The console needs a second page", run["phase"], labels)
        edges = {"encounter": (0, 1536), "rescue": (0, 900, 1536), "upgrade": (0, 802, 1536)}[run["phase"]]
        check_text(kind, run, fact, " ".join(words(rig, left=left, right=right) for left, right in zip(edges, edges[1:])), headset=True)
    return len(runs)


def check_text(kind, run, fact, text, headset=False):
    where = (run["phase"], run["sector"], run["node"], text)
    helps = kind == "storm-crew" and (run["sector"], run["node"]) in HELP_STOPS
    if run["phase"] == "rescue":
        assert (CREW_HELP in text) == helps, where
        assert ("The storm is over this relay." in text) == (not helps), where
    elif run["phase"] == "upgrade" and fact["forecast"]:
        odds = ", ".join(f"{name} {chance}%" if chance else f"{name} clear" for name, chance in fact["forecast"])
        assert f"Forecast: {odds}." in text, where
        for name, chance in fact["forecast"]:
            target = dict(fact["finals"])[name]
            assert (f"or {target + RISE[kind]} under the storm ({chance}%)" in text) if chance else ("The storm will miss it." in text), where
        assert text.count("Chance before Focus: clear ") == sum(1 for _, chance in fact["forecast"] if chance), where
        assert all(chances in text for chances in fact["chances"]), (fact["chances"], text)
        assert ("A pass at the ferry, The Pressure Line or The Paper Forecast takes 2 off" in text) == (kind == "storm-crew"), where
    elif run["phase"] == "upgrade":
        assert f"The storm has settled over the {fact['over']}'s relay. That adds {RISE[kind]} to its final target." in text, where
        assert text.count("The storm is over this relay.") == 1 and "stormed" not in text, where
    elif run["sector"] == 2 and run["node"] == 2:
        said = f"The storm is over the {fact['over']}'s relay." if kind == "storm-crew" and headset else "The storm is over this relay."
        assert text.count(said) == 1, where
        if said.endswith("this relay."):
            assert all(reason in text for reason in fact["reasons"]), (fact["reasons"], where)
        else:
            assert ("Crew help lowers " in text) == any("Crew help" in reason for reason in fact["reasons"]), where
        assert "Final targets" not in text, where
    else:
        if fact["over"]:
            assert f"settled over the {fact['over']}'s relay" in text, where
            assert "Final targets: " + ", ".join(f"{name} {target}" for name, target in fact["finals"]) in text, where
        assert ("Storm forecast: " in text) == bool(fact["forecast"]), where
        assert (CREW_HELP in text) == helps, where


def fly_console(rig, role):
    """The same player in the headset, reading the console's keys."""
    storms = []
    for _ in range(60):
        view = rig.view()
        actions = view["actions"]
        ids = [action["id"] for action in actions]
        if ids[0].startswith("train-"):
            storms.append(view["body"])
            score = {}
            for action in actions:
                risk = int((re.findall(r"under the storm \((\d+)%\)", action["detail"]) or [0])[0]) / 100
                after = [{"under 1%": 0, "over 99%": 100}.get(text) if " " in text else int(text.rstrip("%"))
                         for text in re.findall(r"→ ((?:under |over )?\d+%)", action["detail"].split("Chance")[1])]
                score[action["id"]] = (1 - risk) * after[0] + risk * after[-1]
            rig.button(max(ids, key=lambda name: (score[name], name == "train-" + role)))
        elif ids[0].startswith("roll-"):
            pick = max(range(3), key=lambda i: rig.run("([n, t]) => FallowGame.passChance(n, t)", [actions[i]["pool"], actions[i]["target"]]))
            rig.click(rig.roll_key(pick))
        elif "rescue-spend" in ids:
            rig.button("rescue-spend")
        elif "advance" in ids:
            rig.button("advance")
        else:
            return storms, view["title"]
    raise AssertionError("The flight never ended")


def check_storm_screens(browser, kind):
    with tempfile.TemporaryDirectory() as folder:
        rig, show = open_copy(browser, kind, copy_folder(kind, folder))
        states = check_screens(rig, show, kind)
        finish(rig)
    print(f"PASS the {kind} playtest copy: {states} screens on both displays")


def check_storm(browser, kind):
    with tempfile.TemporaryDirectory() as folder:
        rig, show = open_copy(browser, kind, copy_folder(kind, folder))
        for seed, role in enumerate(("pilot", "rigger", "listener")):
            check_records(kind, rig.run(PLAYER, [4, role, seed + 1]))
        rig.set_roll(.8)
        rig.run(show, rig.run("version => FallowGame.create('rigger', version)", VERSIONS[kind]))
        rig.enter("controller", after_reload=True)
        storms, title = fly_console(rig, "rigger")
        assert title == "Warning delivered" and len(storms) == 2, (title, storms)
        assert "Forecast: " in storms[0] and "has settled over" in storms[1], storms
        assert rig.run("slot => localStorage.getItem(slot)", CAMPAIGN) == REAL_SAVE
        rig.click(rig.label("Log"))
        rig.click(rig.label("The Pressure Line"))
        assert "At the second crossing the storm settled over" in words(rig, left=0, right=750)
        assert "how likely the storm is" in read_guide(rig, "Train and watch the storm")
        finish(rig)
    print(f"PASS the {kind} playtest copy: 12 flights read from the page, 1 from the headset")


CHECKS = {kind: partial(check_storm, kind=kind) for kind in VERSIONS} | {
    f"{kind}-screens": partial(check_storm_screens, kind=kind) for kind in VERSIONS}


def share(text):
    """2/4 is every fourth screen, starting with the second."""
    part, parts = map(int, text.split("/"))
    if not 1 <= part <= parts:
        raise ValueError(text)
    return slice(part - 1, None, parts)


def main():
    from playwright.sync_api import sync_playwright
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("kind", choices=VERSIONS)
    parser.add_argument("--flights", type=int, default=45, help="Flights for each starting skill (default %(default)s)")
    parser.add_argument("--start", choices=("pilot", "rigger", "listener"), help="Fly from this starting skill only")
    parser.add_argument("--screens", type=share, metavar="PART/PARTS", help="Check every screen instead, or this share of them")
    parser.add_argument("--browser", help="Chromium executable")
    args = parser.parse_args()
    with sync_playwright() as play, tempfile.TemporaryDirectory() as folder:
        browser = play.chromium.launch(executable_path=args.browser, args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        if args.screens:
            rig, show = open_copy(browser, args.kind, copy_folder(args.kind, folder))
            print(check_screens(rig, show, args.kind, args.screens, everything=True), "screens fit on both displays")
            finish(rig)
            return
        for seed, role in enumerate(("pilot", "rigger", "listener")):
            if args.start not in (None, role):
                continue
            rig, _ = open_copy(browser, args.kind, copy_folder(args.kind, folder))
            records = rig.run(PLAYER, [args.flights, role, 100 + seed])
            check_records(args.kind, records)
            assert not rig.errors, rig.errors
            count = lambda test: round(100 * sum(map(bool, map(test, records))) / len(records), 1)
            print(json.dumps({"copy": args.kind, "start": role, "flights": len(records), "won %": count(lambda r: r["won"]),
                              "other skill first %": count(lambda r: r["crossings"] and r["crossings"][0]["pick"] != role),
                              "other skill second %": count(lambda r: len(r["crossings"]) > 1 and r["crossings"][1]["pick"] != role)}), flush=True)
            rig.close()
        browser.close()


if __name__ == "__main__":
    main()
