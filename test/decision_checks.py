"""Real pointer, keyboard, touch and multi-tab checks for campaign decisions."""

import json
from contextlib import contextmanager

from browser_support import BROWSER_TIMEOUT, CAMPAIGN, GAME, LEGACY, Rig, saved, settle


NOTICE = "document.querySelector('#notice').textContent"


@contextmanager
def console(browser, *scripts, **options):
    """An isolated profile. Tabs opened from it share its storage."""
    settings = {"offline": True, "viewport": {"width": 1366, "height": 768}, "reduced_motion": "reduce"}
    context = browser.new_context(**settings | options)
    context.set_default_timeout(BROWSER_TIMEOUT)
    for script in scripts:
        context.add_init_script(script)
    errors = []

    def tab():
        page = context.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(GAME, wait_until="load")
        return page

    try:
        yield context, tab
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


def check_tab_race(browser):
    """R4. Two real tabs settle one rescue once, whichever reaches the journal first."""
    count_draws = """() => { window.draws = 0; Math.random = () => { window.draws++; return .95; }; }"""
    # Tabs are separate processes, so repeated rounds also cover a late localStorage copy.
    for turn in range(10):
        first, second = ("rescue-spend", "rescue-accept") if turn % 2 else ("rescue-accept", "rescue-spend")
        with console(browser) as (_, tab):
            seed = tab()
            store(seed, PENDING)
            a, b = tab(), tab()
            for page in (a, b):
                page.evaluate(count_draws)
            # Hold the journal so both tabs commit to a choice against the same screen.
            seed.evaluate(HOLD)
            for page, action in ((a, first), (b, second)):
                page.locator(f"[data-act={action}]").dispatch_event("click")
                assert page.locator("#screen[aria-busy]").count() == 1, "The decision did not wait its turn"
                # A second activation while waiting must not queue another decision.
                page.locator(f"[data-act={action}]").dispatch_event("click")
            assert saved(seed)["phase"] == "rescue"
            seed.evaluate("() => { window.release = true; }")
            settle(a), settle(b)
            record = saved(seed)
            spent = record["last"]["decision"] == "spend"
            assert len(record["log"]) == 1 and record["focus"] == (1 if spent else 2), record
            winner, loser = (a, b) if spent == (first == "rescue-spend") else (b, a)
            notice(loser, "Your last choice was not used")
            assert winner.evaluate("draws") == (3 if spent else 0), "The committed decision was not the one rolled"
            assert loser.evaluate("draws") == 0, "The losing tab rolled"
            panels = [page.locator(".result-panel").inner_text() for page in (a, b)]
            assert panels[0] == panels[1], panels
            assert a.locator(".save-alert").count() == b.locator(".save-alert").count() == 0
            if turn < 2:
                for page in (a, b):
                    page.reload()
                    assert page.locator(".result-panel").inner_text() == panels[0]
    print("PASS one committed rescue in 10 two-tab races, spending first and accepting first")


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


CHECKS = {
    "damaged-slots": check_damaged_slots,
    "blocked-storage": check_blocked_storage,
    "tab-race": check_tab_race,
    "without-journal": check_without_journal,
    "headset-save": check_headset_save,
}
