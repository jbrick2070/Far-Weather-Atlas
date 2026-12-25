"""Real pointer, keyboard, touch and multi-tab checks for campaign decisions."""

import json
from contextlib import contextmanager

from playwright.sync_api import Error

from browser_support import BROWSER_TIMEOUT, CAMPAIGN, GAME, LEGACY, MISSING_MUSIC, saved, settle


NOTICE = "document.querySelector('#notice').textContent"


PAGE_STATE = """() => ({title: document.querySelector('main h1')?.textContent, ready: document.readyState,
  hidden: document.hidden, footer: document.querySelector('.console-footer')?.innerText,
  notice: document.querySelector('#notice')?.textContent, draws: window.draws,
  missing: ['FallowGame', 'SaveSlots', 'FlightRecord', 'ExpeditionMusic', 'FallowVR'].filter(name => !window[name]),
  storage: Object.fromEntries(Object.entries(localStorage).map(([key, value]) => [key, value.slice(0, 160)]))})"""


@contextmanager
def console(browser, *scripts, **options):
    """An isolated profile with fixed high dice. Tabs opened from it share its storage."""
    settings = {"offline": True, "viewport": {"width": 1366, "height": 768}, "reduced_motion": "reduce"}
    context = browser.new_context(**settings | options)
    context.set_default_timeout(BROWSER_TIMEOUT)
    context.add_init_script("Math.random = () => .95;")
    for script in scripts:
        context.add_init_script(script)
    errors, unloaded = [], []

    def tab():
        page = context.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("requestfailed", lambda request: unloaded.append(f"{request.url[-60:]} {request.failure}"))
        page.goto(GAME, wait_until="load")
        return page

    try:
        yield context, tab
    except Exception:
        for page in context.pages:
            try:
                print("Page at the failure:", ascii(page.evaluate(PAGE_STATE)))
            except Error as failure:
                print("Page at the failure:", failure)
        print("Page errors:", errors, "Not loaded:", unloaded)
        raise
    finally:
        context.close()
    assert not errors, errors


def act(page, action):
    page.locator(f"[data-act={action}]:visible").first.dispatch_event("click")
    settle(page)


def store(page, script, slot=CAMPAIGN):
    """Save the state built by a script that receives the engine."""
    page.evaluate(
        "([slot, source]) => localStorage.setItem(slot, JSON.stringify(eval(source)(FallowGame)))", [slot, script])


def notice(page, text):
    page.wait_for_function(f"text => {NOTICE}.includes(text)", arg=text)


def check_damaged_slots(browser):
    """R3. Damage in one slot cannot discard progress in the other."""
    with console(browser) as (_, tab):
        a = tab()
        store(a, "game => game.create('pilot', 1)", LEGACY)
        a.reload()
        b = tab()
        b.evaluate("slot => localStorage.setItem(slot, '{')", CAMPAIGN)
        notice(a, "A newer save could not be read")
        act(a, "roll-pilot")
        result = saved(a, LEGACY)
        assert result["phase"] == "result", result
        assert a.evaluate("slot => localStorage.getItem(slot)", CAMPAIGN) == "{"
        b.evaluate("slot => localStorage.removeItem(slot)", CAMPAIGN)
        a.wait_for_function("document.querySelector('.console-footer').innerText.includes('saved on this device')")
        assert a.locator(".result-panel").is_visible() and saved(a, LEGACY) == result
        a.reload()
        assert a.locator(".result-panel").is_visible(), "The legacy result reverted after a reload"

    # A resumed victory is a memory. It does not play its arrival again.
    with console(browser) as (_, tab):
        a = tab()
        store(a, """game => {
          let run = game.create('pilot', 1);
          while (true) {
            if (run.phase === 'upgrade') run = game.upgrade(run, 'pilot');
            run = game.resolve(run, 'pilot', false, () => .95);
            if (run.log.length === 9) return run;
            run = game.advance(run);
          }
        }""", LEGACY)
        a.evaluate("slot => localStorage.setItem(slot, 'damaged')", CAMPAIGN)
        a.reload()
        a.evaluate("""() => { window.victories = 0; const mark = ExpeditionMusic.markVictory;
          ExpeditionMusic.markVictory = result => { victories++; mark(result); }; }""")
        act(a, "save-resume")
        assert a.locator(".result-panel").is_visible() and a.evaluate("victories") == 0

    with console(browser) as (_, tab):
        a = tab()
        store(a, "game => game.create('rigger', 1)", LEGACY)
        parked = saved(a, LEGACY)
        a.evaluate("slot => localStorage.setItem(slot, 'damaged')", CAMPAIGN)
        a.reload()
        assert "earlier expedition" in a.locator(".save-alert").inner_text()
        act(a, "save-resume")
        assert a.locator("main h1").inner_text() == "The Silent Buoy"
        a.reload()
        # Choosing a specialty is the explicit replacement for the damaged record.
        a.locator(".hero [data-act=launch]").dispatch_event("click")
        act(a, "crew-listener")
        assert saved(a)["specialty"] == "listener" and saved(a, LEGACY) == parked
        b = tab()
        b.evaluate("slot => localStorage.setItem(slot, '[]')", CAMPAIGN)
        alert = a.locator(".save-alert")
        alert.wait_for()
        assert "only in this tab" in alert.inner_text()
        act(a, "roll-listener")
        assert a.evaluate("slot => localStorage.getItem(slot)", CAMPAIGN) == "[]", "Play replaced damaged bytes"
        assert "not" not in a.locator(".console-footer").inner_text() and \
            "saved on this device" not in a.locator(".console-footer").inner_text()
        # The question names the run that keeping this one would replace.
        for skill in ("rigger", "pilot"):
            b.evaluate("([slot, skill]) => localStorage.setItem(slot, JSON.stringify(FallowGame.create(skill, 2)))", [CAMPAIGN, skill])
            a.locator(".save-alert", has_text=f"The save holds {skill.title()} · 0 of 9").wait_for()
        act(a, "save-keep")
        assert saved(a)["log"] and alert.count() == 0
        assert saved(a, LEGACY) == parked, "The parked legacy run changed"

        # A restart dialog opened for an obsolete run closes when the run moves.
        a.locator("[data-act=restart]").dispatch_event("click")
        assert a.locator("dialog").is_visible()
        b.wait_for_function("document.querySelector('.result-panel, .action-list')")
        act(b, "advance")
        notice(a, "updated in another tab")
        assert not a.locator("dialog").is_visible() and a.locator("main h1").inner_text() == "Spindle Field"
        b.evaluate("localStorage.clear()")
        a.locator(".hero").wait_for()
    print("PASS damaged, parked, replaced and cleared save slots across two tabs")


def check_blocked_storage(browser):
    """Storage denial and a full disk play in memory and say so."""
    denied = """Object.defineProperty(window, 'localStorage',
      {get() { throw new DOMException('Denied', 'SecurityError'); }})"""
    full = """Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); }"""
    for script in (denied, full):
        with console(browser, script) as (_, tab):
            page = tab()
            page.evaluate("Math.random = () => .95")
            page.locator(".hero [data-act=launch]").dispatch_event("click")
            act(page, "crew-pilot")
            act(page, "roll-pilot")
            assert page.locator(".result-panel").is_visible()
            assert "Saving is unavailable" in page.locator(".console-footer").inner_text()
            act(page, "sound")
            act(page, "advance")
            assert page.locator("main h1").inner_text() == "Spindle Field"
    print("PASS denied and full storage stay playable with an honest save status")


PENDING = "game => game.roll(game.create('pilot', 2), 'pilot', () => 0)"


HOLD = """() => new Promise((held, failed) => {
  const request = indexedDB.open('far-weather-atlas', 1);
  request.onerror = () => failed(request.error);
  request.onsuccess = () => {
    const commits = request.result.transaction('commits', 'readwrite').objectStore('commits');
    window.release = false;
    const spin = () => { commits.get('latest').onsuccess = () => { held(); if (!window.release) spin(); }; };
    spin();
  };
})"""


PATIENCE = 4000  # A tab that has waited this many milliseconds for its turn gives up and rolls nothing.
# Pressing and looking in one task leaves no time to give up in between. waited is how long the answer took.
CHOOSE = """action => {
  const screen = document.querySelector('#screen'), asked = performance.now();
  new MutationObserver((_, watch) => {
    if (screen.hasAttribute('aria-busy')) return;
    window.waited = performance.now() - asked;
    watch.disconnect();
  }).observe(screen, {attributeFilter: ['aria-busy']});
  document.querySelector(`[data-act=${action}]`).dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true}));
  return screen.hasAttribute('aria-busy');
}"""


def check_tab_race(browser):
    """R4. Two real tabs settle one rescue once, whichever reaches the journal first."""
    count_draws = """() => { window.draws = 0; Math.random = () => { window.draws++; return .95; }; }"""
    # Tabs are separate processes, so repeated rounds also cover a late localStorage copy.
    for turn in range(10):
        first, second = ("rescue-spend", "rescue-accept") if turn % 2 else ("rescue-accept", "rescue-spend")
        # On a busy computer a round can take longer than the tabs wait. Each turn needs one round inside the limit.
        waits = []
        while not waits or max(waits[-1]) >= PATIENCE:
            assert len(waits) < 8, (turn, "the tabs never got their turn in time", waits)
            with console(browser) as (_, tab):
                seed = tab()
                store(seed, PENDING)
                a, b = tab(), tab()
                for page, action in ((a, first), (b, second)):
                    page.evaluate(count_draws)
                    page.locator(f"[data-act={action}]").wait_for()
                # Hold the journal so both tabs commit to a choice against the same screen.
                seed.evaluate(HOLD)
                for page, action in ((a, first), (b, second)):
                    assert page.evaluate(CHOOSE, action), "The decision did not wait its turn"
                    # A second activation while waiting must not queue another decision.
                    page.locator(f"[data-act={action}]").dispatch_event("click")
                assert saved(seed)["phase"] == "rescue"
                seed.evaluate("() => { window.release = true; }")
                settle(a), settle(b)
                waits.append([round(page.evaluate("waited")) for page in (a, b)])
                if max(waits[-1]) >= PATIENCE:
                    continue
                # Every tab has its own copy of the save, and a new save can reach it a moment later.
                for page in (seed, a, b):
                    page.wait_for_function("slot => JSON.parse(localStorage.getItem(slot)).log.length", arg=CAMPAIGN)
                record = saved(seed)
                spent = record["last"]["decision"] == "spend"
                assert len(record["log"]) == 1 and record["focus"] == (1 if spent else 2), record
                winner, loser = (a, b) if spent == (first == "rescue-spend") else (b, a)
                assert winner.evaluate("draws") == (3 if spent else 0), "The committed decision was not the one rolled"
                assert loser.evaluate("draws") == 0, "The losing tab rolled"
                notice(loser, "Your last choice was not used")
                notice(winner, "Check ")  # A queued second press would have replaced this message.
                panels = [page.locator(".result-panel").inner_text() for page in (a, b)]
                assert panels[0] == panels[1], panels
                assert a.locator(".save-alert").count() == b.locator(".save-alert").count() == 0
                if turn < 2:
                    for page in (a, b):
                        page.reload()
                        assert page.locator(".result-panel").inner_text() == panels[0]
        if len(waits) > 1:
            print(f"Repeated round {turn} after waits of {waits[:-1]} ms")
    with console(browser) as (_, tab):
        seed = tab()
        store(seed, PENDING)
        page = tab()
        page.evaluate(count_draws)
        page.locator("[data-act=rescue-spend]").wait_for()
        seed.evaluate(HOLD)
        assert page.evaluate(CHOOSE, "rescue-spend"), "The decision did not wait its turn"
        settle(page)
        notice(page, "Nothing was rolled. Try again.")
        assert page.evaluate("waited") >= PATIENCE - 1, "The tab gave up early"
        assert page.evaluate("draws") == 0 and saved(page)["phase"] == "rescue", "A tab that gave up decided"
        seed.evaluate("() => { window.release = true; }")
        act(page, "rescue-spend")
        notice(page, "Check passed")  # Had the first press still run, this one would be refused.
        assert page.evaluate("draws") == 3 and saved(page)["last"]["decision"] == "spend"
    with console(browser) as (_, tab):
        a = tab()
        store(a, PENDING)
        a.reload()
        b = tab()
        b.locator("[data-act=rescue-accept]").focus()
        act(a, "rescue-spend")
        b.locator("[data-act=advance]").wait_for()
        assert b.evaluate("document.activeElement.id") == "screen", "Another tab's save dropped keyboard focus"
        b.locator("#sound-button").focus()
        act(a, "advance")
        b.locator("[data-act^=roll]").first.wait_for()
        assert b.evaluate("document.activeElement.id") == "sound-button", "Focus moved although its control remained"
        # A crash can lose the last writes to storage. The journal still has them.
        earlier = a.evaluate("({...localStorage})")
        act(a, "roll-listener")
        a.evaluate("earlier => Object.entries(earlier).forEach(entry => localStorage.setItem(...entry))", earlier)
        b.close()
        a.reload()
        a.locator(".result-panel").wait_for()
        act(a, "advance")
        assert len(saved(a)["log"]) == 2
    print("PASS one committed rescue in 10 two-tab races, in both orders, and no roll by a tab that gave up waiting")


def check_without_journal(browser):
    """A browser without IndexedDB still plays, and an outside write is surfaced."""
    with console(browser, "Object.defineProperty(window, 'indexedDB', {value: undefined})") as (_, tab):
        page = tab()
        store(page, PENDING)
        page.reload()
        act(page, "rescue-spend")
        mine = saved(page)
        other = tab()
        # An older build settles the same dice from its stale screen.
        accepted = "game => game.rescue((" + PENDING + ")(game), false)"
        store(other, accepted)
        page.locator(".save-alert").wait_for()
        assert "Another tab saved" in page.locator(".save-alert").inner_text()
        assert saved(page)["last"]["decision"] == "accept"
        act(page, "save-keep")
        assert saved(page) == mine and page.locator(".save-alert").count() == 0
        store(other, accepted)
        page.locator(".save-alert").wait_for()
        act(page, "save-discard")
        assert saved(page)["last"]["decision"] == "accept" and page.locator(".save-alert").count() == 0
        page.reload()
        assert saved(page)["last"]["decision"] == "accept" and page.locator(".result-panel").is_visible()
    print("PASS play without IndexedDB and a recoverable copy after an outside write")


COUNT_DRAWS = """value => {
  window.draws = 0;
  Math.random = () => { window.draws++; return value; };
  window.presses = [];
  window.addEventListener('click', event => { if (event.detail) window.presses.push(event.timeStamp); }, true);
}"""
CROSSING = """game => {
  let run = game.create('pilot', 2);
  for (let i = 0; i < 3; i++) run = game.advance(game.roll(run, 'pilot', () => .95));
  return run;
}"""
LAST_STOP = """game => {
  let run = game.create('pilot', 2);
  for (let i = 0; i < 2; i++) run = game.advance(game.roll(run, 'pilot', () => .95));
  return game.roll(run, 'pilot', () => .95);
}"""
# The command to press, the command that replaces it, the state it starts from and the dice.
OVERLAPS = (
    ("crew-pilot", "roll-pilot", None, .95),
    ("roll-pilot", "rescue-spend", "game => game.create('pilot', 2)", 0),
    ("rescue-accept", "advance", PENDING, .95),
    ("advance", "train-rigger", LAST_STOP, .95),
    ("train-pilot", "roll-listener", CROSSING, .95),
)
SPOT = (300, 300)


def progress(page):
    """The saved run plus the dice drawn since the page was prepared."""
    return saved(page), page.evaluate("window.draws")


def open_at(page, start, value, *commands):
    # Clear both stores. A commit seconds old would otherwise look like one this tab has missed.
    assert page.evaluate("""() => new Promise(done => {
      localStorage.clear();
      const request = indexedDB.deleteDatabase('far-weather-atlas');
      request.onsuccess = () => done(true);
      request.onerror = () => done(false);
    })""")
    if start:
        store(page, start)
    page.reload()
    if commands:
        # Put both commands under one point, whatever the layout does.
        page.add_style_tag(content=",".join(f'[data-act="{name}"]' for name in commands) +
                           "{position:fixed!important;left:200px!important;top:260px!important;"
                           "width:200px!important;height:80px!important;margin:0!important;z-index:99}")
    page.evaluate(COUNT_DRAWS, value)
    if commands and commands[0].startswith("crew-"):
        page.locator(".hero [data-act=launch]").dispatch_event("click")


def check_double_click(browser):
    """R1. The second half of one gesture never activates the command it reveals."""
    with console(browser) as (_, tab):
        page = tab()
        open_at(page, None, .95)
        page.locator(".hero [data-act=launch]").dblclick(delay=20)
        page.wait_for_timeout(100)
        assert page.locator("dialog").is_visible(), "A double click closed the dialog it opened"
        page.wait_for_timeout(900)
        page.locator("[data-act=crew-pilot]").click()
        settle(page)
        page.wait_for_timeout(900)
        page.locator("[data-act=roll-pilot]").click()
        settle(page)
        page.wait_for_timeout(900)
        page.locator("[data-act=advance]").dblclick(delay=20)
        page.wait_for_timeout(100)
        settle(page)
        run, draws = progress(page)
        rolled = len(run["log"][0]["dice"] + run["log"][0]["surges"])
        assert (run["node"], run["phase"], len(run["log"]), draws) == (1, "encounter", 1, rolled), (run, draws)
        page.reload()
        assert page.locator("main h1").inner_text() == "Spindle Field"
        # Ordinary toggles still answer every click.
        page.locator("[data-act=sound]").dblclick(delay=20)
        assert page.locator("[data-act=sound]").get_attribute("aria-pressed") == "false"
        # A deliberate command elsewhere needs no wait.
        page.locator("[data-act=roll-pilot]").click()
        settle(page)
        page.locator("header [data-act=guide], [data-act=guide]:visible").first.click()
        page.locator("main h1", has_text="guide").wait_for()

    for touch in (False, True):
        with console(browser, has_touch=touch) as (_, tab):
            page = tab()
            press = page.touchscreen.tap if touch else page.mouse.click
            for before, after, start, value in OVERLAPS:
                for pause in (0, 250):
                    where = (before, after, "touch" if touch else "mouse", pause)
                    # On a busy computer the presses can arrive too far apart to be one gesture.
                    # Only an attempt inside the game's own 500 ms counts, and one must succeed.
                    gaps = []
                    while not gaps or gaps[-1] >= 500:
                        assert len(gaps) < 8, (*where, "the presses never arrived as one gesture", gaps)
                        open_at(page, start, value, before, after)
                        page.locator(f"[data-act={before}]").wait_for()
                        press(*SPOT)
                        settle(page)
                        page.locator(f"[data-act={after}]").wait_for()
                        once = progress(page)
                        page.wait_for_timeout(pause)
                        press(SPOT[0] + (12 if touch else 3), SPOT[1])
                        page.wait_for_timeout(60)
                        settle(page)
                        gaps.append(page.evaluate("presses.at(-1) - presses.at(-2)"))
                    if len(gaps) > 1:
                        print(f"Repeated {where} after gaps of {[round(gap) for gap in gaps[:-1]]} ms")
                    assert progress(page) == once, (*where, gaps[-1], "one gesture ran two commands")
                page.wait_for_timeout(950)
                press(*SPOT)
                page.wait_for_function(
                    "([slot, before]) => localStorage.getItem(slot) !== before",
                    arg=[CAMPAIGN, json.dumps(once[0], separators=(",", ":"), ensure_ascii=False)])
                settle(page)
                assert progress(page) != once, (before, after, "a deliberate press was ignored")
    print("PASS double clicks and double taps settle one command at every screen change")


def check_held_key(browser):
    """R1. Holding Enter or Space activates one command until the key is released."""
    with console(browser) as (_, tab):
        page = tab()
        for key in ("Enter", " "):
            for before, after, start, value in OVERLAPS:
                open_at(page, start, value, *(() if start else (before,)))
                page.locator(f"[data-act={before}]").focus()
                page.keyboard.down(key)
                for _ in range(4):
                    page.keyboard.down(key)
                if key == " ":
                    page.keyboard.up(key)
                    page.locator(f"[data-act={after}]").wait_for()
                    page.keyboard.down(key)
                page.locator(f"[data-act={after}]").wait_for()
                settle(page)
                once = progress(page)
                # Focus can move to the next command while the key is still down.
                page.locator(f"[data-act={after}]").focus()
                for _ in range(4):
                    page.keyboard.down(key)
                page.keyboard.up(key)
                page.wait_for_timeout(60)
                settle(page)
                assert progress(page) == once, (key, before, after, "a held key repeated")
                page.keyboard.press(key)
                page.wait_for_function(
                    "([slot, before]) => localStorage.getItem(slot) !== before",
                    arg=[CAMPAIGN, json.dumps(once[0], separators=(",", ":"), ensure_ascii=False)])
                settle(page)
                twice = progress(page)
                assert twice != once, (before, after, "a deliberate key press was ignored")
                page.wait_for_timeout(60)
                assert progress(page) == twice
    print("PASS held Enter and Space activate one command per press")


def check_audio(browser):
    """R6. Preferences follow the player across tabs, and missing music says so."""
    pressed = "() => ['music', 'sound'].map(id => document.querySelector(`#${id}-button`).getAttribute('aria-pressed')).join()"
    with console(browser) as (_, tab):
        a, b = tab(), tab()
        for action, expected in (("music", "true,false"), ("sound", "true,true"), ("music", "false,true"), ("music", "true,true")):
            act(a, action)
            for page in (a, b):
                page.wait_for_function(f"expected => ({pressed})() === expected", arg=expected)
        store(a, "game => game.create('pilot', 2)")
        b.locator("main h1", has_text="The Silent Buoy").wait_for()
        a.evaluate("localStorage.clear()")
        b.wait_for_function(f"({pressed})() === 'false,false'")
        b.locator(".hero").wait_for()

    for width in (1366, 360, 320):
        with console(browser, MISSING_MUSIC, viewport={"width": width, "height": 700}) as (_, tab):
            page = tab()
            store(page, "game => game.create('pilot', 2)")
            page.reload()
            message, button = page.locator("#music-status"), page.locator("#music-button")
            # A track is due only during an expedition, so the reload must have found it.
            page.locator("main h1", has_text="The Silent Buoy").wait_for()
            page.wait_for_timeout(50)
            assert message.inner_text() == "" and message.bounding_box()["height"] == 0
            assert "Music" in button.inner_text() and button.bounding_box()["width"] > 24, (width, "The music button is blank")
            act(page, "music")
            assert page.evaluate("localStorage.getItem('far-weather-atlas.music.v1')") == "on", "Music did not turn on"
            message.get_by_text("could not load").wait_for()
            assert "No music" in button.inner_text() and button.get_attribute("aria-pressed") is None
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
            act(page, "roll-pilot")
            assert page.locator(".result-panel").is_visible(), "Missing music blocked play"
            page.evaluate("localStorage.setItem('test.music', 'restored')")
            act(page, "music")
            assert message.inner_text() == "" and "No music" not in button.inner_text()
            assert button.get_attribute("aria-pressed") == "false"
            act(page, "music")
            page.wait_for_function("window.playing === 'assets/three-note-phrase.mp3'")
            assert message.inner_text() == "", "A working retry still reported a failure"
    print("PASS shared sound preferences, and a visible retry for missing music")


CHECKS = {
    "audio": check_audio,
    "double-click": check_double_click,
    "held-key": check_held_key,
    "damaged-slots": check_damaged_slots,
    "blocked-storage": check_blocked_storage,
    "tab-race": check_tab_race,
    "without-journal": check_without_journal,
}
