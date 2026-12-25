"""The guide, the flight record and the odds, on the page and in the headset."""

from playwright.sync_api import expect

from browser_support import Rig, desktop_action, local_game, settle
from headset_checks import finish, headset


# Any die drawn or campaign written while the player only reads is a failure.
WATCH = """() => {
  window.draws = 0; window.writes = 0;
  Math.random = () => { window.draws++; return .5; };
  const write = Storage.prototype.setItem;
  Storage.prototype.setItem = function(key, value) {
    if (key.includes('campaign')) window.writes++;
    return write.call(this, key, value);
  };
}"""
UNTOUCHED = "({draws: window.draws, writes: window.writes})"
# Show another saved run in place, the way a second tab would deliver it.
SHOW_RUN = """run => {
  const slot = 'fallow-signal.campaign.v2';
  for (const value of [null, JSON.stringify(run)]) {
    if (value) localStorage.setItem(slot, value); else localStorage.removeItem(slot);
    window.dispatchEvent(new StorageEvent('storage', {key: slot, storageArea: localStorage}));
  }
  if (window.vrTest?.callback) { vrTest.step(400); vrTest.step(); }
}"""
# Eight settled checks, two of them misses, and the last roll waiting for a decision.
LAST_ROLL = """game => {
  let run = game.create('rigger', 2);
  for (let turn = 0; turn < 8; turn++) {
    const missed = turn === 2 || turn === 4;
    run = game.roll(run, turn === 2 ? 'pilot' : 'rigger', () => missed ? .5 : .95);
    if (run.phase === 'rescue') run = game.rescue(run, turn === 2, () => .5);
    run = game.advance(run);
    if (run.phase === 'upgrade') run = game.upgrade(run, 'rigger');
  }
  return game.roll(run, 'pilot', () => .4);
}"""
# Every approach rolled as badly as the dice allow, with full Focus.
WORST_ROLLS = """() => {
  const game = FallowGame, runs = [];
  for (const choice of ['pilot', 'rigger', 'listener']) {
    let run = game.create('listener', 2);
    while (true) {
      if (run.phase === 'upgrade') run = game.upgrade(run, 'listener');
      if (run.phase === 'won') break;
      const missed = game.roll(run, choice, () => 0);
      if (missed.phase === 'rescue') runs.push(missed);
      run = game.advance(game.roll(run, 'listener', () => .95));
    }
  }
  return runs;
}"""
# Both crossings after each ferry approach passes or fails, with and without a repair.
CROSSINGS = """() => {
  const game = FallowGame, runs = [];
  const settle = (run, choice, value) => {
    run = game.roll(run, choice, () => value);
    return game.advance(run.phase === 'rescue' ? game.rescue(run, false) : run);
  };
  for (const role of ['pilot', 'rigger', 'listener']) for (const ferry of ['pilot', 'rigger', 'listener'])
    for (const passed of [true, false]) for (const repaired of [true, false]) {
      let run = game.create(role, 2);
      run = settle(settle(run, role, .95), role, .95);
      run = settle(run, ferry, passed ? .95 : 0);
      runs.push(run);
      run = settle(game.upgrade(run, role), role, .95);
      run = settle(run, 'rigger', repaired ? .95 : 0);
      runs.push(settle(run, role, .95));
    }
  return [...new Map(runs.map(run => [JSON.stringify(run), run])).values()];
}"""


def words(rig, *, left, right):
    """The console text of one column, in reading order."""
    column = [item for item in rig.run("vrTest.labels") if left <= item["x"] < right]
    return " ".join(item["label"] for item in sorted(column, key=lambda item: (item["top"], item["x"])))


def check_flight_log(browser):
    """F1. The page and both headset inputs give the same nine-entry record, and reading it costs nothing."""
    for mode in ("controller", "gaze"):
        rig = headset(browser, mode, LAST_ROLL)
        assert rig.view()["rescue"]
        before = rig.saved()
        facts = rig.run("FlightRecord.entries(vrTest.saved())")
        assert [entry["turn"] for entry in facts] == list(range(8, -1, -1)) and facts[0]["outcome"] == "pending"
        rig.run(WATCH)
        rig.click(rig.label("Log"))
        assert rig.view()["title"] == "Flight log"
        assert rig.view()["actions"][0]["label"] == "Return to Focus decision", "The way back must come first"
        pages, read = 1, []
        while True:
            for entry in facts:
                shown = [item for item in rig.run("vrTest.labels") if item["label"] == entry["name"] and item["x"] > 802]
                if not shown or entry["turn"] in read:
                    continue
                rig.click(shown[0])
                read.append(entry["turn"])
                check_entry(rig, entry, f"{mode} entry {entry['turn']}")
            following = [item for item in rig.run("vrTest.labels") if item["label"] == "Next" and item["x"] > 802]
            if not following:
                break
            rig.click(following[0])
            pages += 1
        assert read == list(range(8, -1, -1)) and pages > 1, (read, pages)
        rig.click(rig.label("Guide"))
        sections = rig.run("FlightRecord.guide(2)")
        for section in sections:
            rig.button(next(item["id"] for item in rig.view()["actions"] if item["label"] == section["title"]))
            shown = words(rig, left=0, right=750)
            assert section["body"].split(". ")[0] in shown, (section["title"], shown)
        rig.button("deck")
        assert rig.view()["rescue"] and rig.saved() == before
        assert rig.run(UNTOUCHED) == {"draws": 0, "writes": 0}, rig.run(UNTOUCHED)

        rig.exit()
        rig.page.locator("[data-act=log]:visible").first.click()
        items = rig.page.locator(".log-item")
        assert items.count() == 9 and items.first.get_attribute("open") is not None
        for item, entry in zip(items.all(), facts):
            item.evaluate("item => { item.open = true; }")
            text = " ".join(item.inner_text().split())
            for fact in (entry["name"], entry["label"], entry["story"], entry["cause"], *entry["facts"]):
                assert " ".join(fact.split()) in text, (entry["name"], fact, text)
            dice = [int(face) for face in item.locator(".die").all_inner_texts()]
            roll = entry["roll"]
            assert dice == [*roll["dice"], *roll["surges"], *(roll.get("bonus") or [])], (entry["name"], dice)
        # Keyboard readers return to the decision they left.
        back = rig.page.locator("main [data-act=deck]")
        assert back.inner_text().strip() == "Return to Focus decision"
        back.focus()
        rig.page.keyboard.press("Enter")
        assert rig.page.locator("#rescue-heading").is_visible()
        assert rig.saved() == before and rig.run(UNTOUCHED) == {"draws": 0, "writes": 0}
        finish(rig)
    print("PASS one nine-entry flight record and guide on the page, by controller and by gaze")


def check_entry(rig, entry, where):
    """The open entry shows every fact, on as many pages as it needs."""
    text = ""
    while True:
        text += " " + words(rig, left=0, right=750)
        following = [item for item in rig.run("vrTest.labels") if item["label"] == "Next" and item["x"] < 802]
        if not following:
            break
        rig.click(following[0])
    for fact in (entry["label"], entry["story"], entry["cause"], *entry["facts"]):
        assert all(word in text for word in fact.split()), (where, fact, text)
    roll = entry["roll"]
    assert f"{roll['total']} / {roll['target']} target" in text, (where, text)


def check_odds_headset(browser):
    """F3. Every reachable rescue and crossing keeps its numbers, warnings and choices on one screen."""
    rig = headset(browser, "gaze", "game => game.create('pilot', 2)")
    rescues = rig.run(WORST_ROLLS)
    assert len(rescues) == 27
    heights, causes = set(), 0
    for run in rescues:
        rig.run(SHOW_RUN, run)
        check = rig.run("run => FlightRecord.pending(run)", run)
        where = (run["sector"], run["node"], check["label"])
        assert rig.view()["rescue"], where
        heights.add(rig.check_panel()["height"])
        text = words(rig, left=0, right=1536)
        cause = rig.run("run => FlightRecord.cause(FlightRecord.pending(run))", run)
        causes += bool(cause)
        for part in (f"{check['shortfall']} short.", check["refill"], check["acceptDetail"], cause,
                     "" if check["endsOnMiss"] else check["stakes"]):
            assert all(word in text for word in part.split()), (where, part, text)
        promise = "It passes this check." if check["chance"] == 1 else check["odds"]
        assert all(word in text for word in promise.split()), (where, promise, text)
    assert heights == {480}, f"A rescue left the compact console: {heights}"
    assert causes >= 2, "No rescue showed why its target changed"
    crossings = rig.run(CROSSINGS)
    for run in crossings:
        rig.run(SHOW_RUN, run)
        actions = rig.view()["actions"]
        assert [action["id"] for action in actions] == ["train-pilot", "train-rigger", "train-listener"]
        rig.check_panel()
        text = words(rig, left=802, right=1536)
        for action in actions:
            assert "before Focus." in action["detail"]
            assert all(word in text for word in action["detail"].split()), (action, text)
    finish(rig)
    print(f"PASS {len(rescues)} rescue and {len(crossings)} crossing screens with odds in the headset")


def check_odds_page(browser):
    """F3. Phones keep both decisions, the odds and any lethal warning in view."""
    fixtures = {
        "one short": ("game => game.roll(game.create('pilot', 2), 'listener', () => .4)", "1 short · 1 Focus passes this check", 1),
        "four short": ("game => game.roll(game.create('pilot', 2), 'rigger', () => .4)", "4 short · 50% chance with 1 Focus", 4),
        "six short": ("game => game.roll(game.create('rigger', 2), 'pilot', () => 0)", "6 short · 17% chance with 1 Focus", 6),
        "final miss": (LAST_ROLL, "11 short · 6% chance with 1 Focus", 11),
    }
    for width, height in ((360, 640), (390, 844), (1366, 768)):
        rig = Rig(browser, reduced_motion="reduce")
        rig.page.set_viewport_size({"width": width, "height": height})
        for name, (source, heading, shortfall) in fixtures.items():
            run = rig.run("source => eval(source)(FallowGame)", source)
            rig.run(SHOW_RUN, run)
            where = (width, name)
            shown = rig.page.locator("#rescue-heading").inner_text()
            assert shown == heading, (where, shown)
            text = rig.page.locator(".result-panel").inner_text()
            check = rig.run("run => FlightRecord.pending(run)", run)
            assert check["shortfall"] == shortfall, (where, check)
            costs = [check["acceptDetail"]] if check["endsOnMiss"] else [check["stakes"], "accept the miss and keep it."]
            for part in costs:
                assert part in text, (where, part, text)
            if check["endsOnMiss"]:
                assert rig.page.locator(".result-panel .loss").first.inner_text() == check["acceptDetail"], where
            assert rig.page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (where, "scrolls sideways")
            rig.page.locator(".result-panel").scroll_into_view_if_needed()
            box = rig.page.evaluate("""() => {
              document.querySelector('.result-panel').scrollIntoView({block: 'start'});
              return ['rescue-spend', 'rescue-accept'].map(id =>
                document.querySelector(`[data-act=${id}]`).getBoundingClientRect().bottom <= innerHeight);
            }""")
            assert box == [True, True], (where, "a decision needs scrolling")
            rig.page.reload(wait_until="load")
            assert rig.page.locator("#rescue-heading").inner_text() == heading, (where, "changed after a reload")
        # A crossing states the same odds a screen reader hears.
        run = rig.run(CROSSINGS)[0]
        rig.run(SHOW_RUN, run)
        rows = rig.page.locator("[data-act^=train-]").all_inner_texts()
        assert len(rows) == 3 and all("before Focus." in row for row in rows), rows
        assert rig.page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        rig.close()

    rig = Rig(browser, reduced_motion="reduce")
    rig.run("""() => {
      window.heard = [];
      new MutationObserver(() => heard.push(document.querySelector('#notice').textContent))
        .observe(document.querySelector('#notice'), {childList: true, characterData: true, subtree: true});
    }""")
    rig.run(SHOW_RUN, rig.run("game => FallowGame.create('pilot', 2)"))
    rig.set_roll(.4)
    rig.page.locator("[data-act=roll-rigger]").focus()
    rig.page.keyboard.press("Enter")
    settle(rig.page)
    rig.page.wait_for_function("heard.some(text => text.includes('Rolled'))")
    spoken = rig.run("heard.find(text => text.includes('Rolled'))")
    for part in ("4 short", "50% chance with 1 Focus", "accept the miss", "Lose 1 supply"):
        assert part in spoken, (part, spoken)
    assert rig.page.evaluate("document.activeElement.id") == "rescue-heading"
    rig.close()
    print("PASS rescue odds, warnings and both choices at 360, 390 and 1366 pixels, and as announced")


def check_download_status(browser):
    """A served page says when it can lose the server, and names what it could not load."""
    ready = "Everything is loaded. This tab also plays offline."
    with local_game() as address:
        blocked = lambda route: route.abort()
        rig = Rig(browser, reduced_motion="reduce", address=address)
        line, spoken = rig.page.locator("#download-status"), rig.page.locator("#notice")
        expect(line).to_have_text(ready)
        expect(spoken).to_have_text("")
        lost = ("**/iris.webp", "**/a-familiar-voice.mp3")
        for path in lost:
            rig.context.route(path, blocked)
        rig.page.set_viewport_size({"width": 360, "height": 640})
        rig.page.reload(wait_until="load")
        expect(line).to_have_text("2 files did not load Try again")
        assert rig.page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        expect(spoken).to_have_text("")
        line.locator("button").click()
        expect(spoken).to_have_text("2 files did not load")
        expect(line).to_have_text("2 files did not load Try again")
        rig.context.unroute(lost[0], blocked)
        line.locator("button").click()
        expect(line).to_have_text("1 file did not load Try again")
        rig.context.unroute(lost[1], blocked)
        desktop_action(rig.page, "log", within="nav")
        line.locator("button").click()
        expect(line).to_have_text(ready)
        expect(spoken).to_have_text(ready)
        rig.context.route("**/roll-gauge.js*", blocked)
        rig.page.reload(wait_until="load")
        expect(line).to_have_text("Part of the headset view did not load. Reload to try again.")
        rig.context.route("**/encounter-geometry.js*", blocked)
        rig.page.reload(wait_until="load")
        desktop_action(rig.page, "vr", within="header")
        expect(rig.page.locator("dialog")).to_contain_text("The headset view did not load. Reload the page and try again.")
        rig.context.route("**/victory-atlas.js*", blocked)
        rig.page.reload(wait_until="load")
        expect(line).to_have_text("Part of the game did not load. Reload to try again.")
        rig.close()
    rig = Rig(browser, reduced_motion="reduce")
    assert rig.page.locator("#download-status").inner_text() == ""
    rig.close()
    print("PASS the served page reports loaded, missing and retried files, and a local copy stays quiet")


CHECKS = {
    "download-status": check_download_status,
    "flight-log": check_flight_log,
    "odds-headset": check_odds_headset,
    "odds-page": check_odds_page,
}
