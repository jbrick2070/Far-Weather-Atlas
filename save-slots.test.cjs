"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const game = require("./game.js");
const { open, journal, forked, names } = require("./save-slots.js");
const counter = "far-weather-atlas.commit";

const face = n => () => (n - .5) / 6;
const noDraw = () => assert.fail("A rejected command cannot consume dice.");
const roll = (skill, n) => run => game.roll(run, skill, face(n));
const rescue = (spend, n = 6) => run => game.rescue(run, spend, spend ? face(n) : noDraw);

function device() {
  const slots = new Map();
  const box = {
    slots, readable: true, writable: true, writes: [],
    getItem(key) {
      if (!box.readable) throw new DOMException("Denied", "SecurityError");
      return slots.get(key) ?? null;
    },
    setItem(key, raw) {
      if (!box.readable || !box.writable) throw new DOMException("Full", "QuotaExceededError");
      if (key !== counter) box.writes.push(key);
      slots.set(key, raw);
    },
    removeItem(key) {
      if (!box.readable) throw new DOMException("Denied", "SecurityError");
      slots.delete(key);
    },
    saved: version => JSON.parse(slots.get(names[version])),
    put(run) { slots.set(names[run.version], JSON.stringify(run)); }
  };
  return box;
}

// A first-in, first-out commit journal shared by every tab of one device.
function commitQueue() {
  let tail = Promise.resolve(), latest;
  function visit(work) {
    const turn = tail.then(() => work(latest, commit => { latest = commit; }));
    tail = turn.catch(() => {});
    return turn;
  }
  visit.hold = () => { let free; tail = new Promise(resolve => { free = resolve; }); return free; };
  visit.put = commit => { latest = commit; };
  visit.latest = () => latest;
  visit.age = ms => { latest = { ...latest, at: latest.at-ms }; };
  return visit;
}
// What a tab without IndexedDB gets: no turn-taking and no earlier commit.
const unguarded = async work => work(null, () => {});
const tab = (box, visit = unguarded) => open({ storage: () => box, restore: game.restore, visit });

// Chrome gives each process its own copy of localStorage. A write reaches the
// device at once and another tab's copy later, one key at a time and in order.
function processView(box) {
  const copy = new Map(box.slots), arriving = [], write = box.setItem;
  box.setItem = (key, raw) => { write(key, raw); arriving.push([key, raw]); };
  return {
    getItem: key => copy.get(key) ?? null,
    setItem(key, raw) { write(key, raw); copy.set(key, raw); },
    get waiting() { return arriving.length; },
    deliver(count = arriving.length) { for (const [key, raw] of arriving.splice(0, count)) copy.set(key, raw); }
  };
}
const started = (skill = "pilot", version = 2) => game.create(skill, version);

// Anyone can set the date. The steady clock only moves with real time.
function clocks(t, date = 1e12) {
  let steady = 100;
  t.mock.timers.enable({ apis: ["Date"], now: date });
  t.mock.method(performance, "now", () => steady);
  return {
    pass(ms) { steady += ms; t.mock.timers.setTime(Date.now() + ms); },
    turn(ms) { t.mock.timers.setTime(Date.now() + ms); }
  };
}

test("damage to the newer slot never blocks or rewrites a healthy legacy run", async () => {
  const box = device();
  box.put(started("pilot", 1));
  const a = tab(box);
  box.slots.set(names[2], "{");
  assert.equal(a.refresh(), true);
  assert.equal(a.status().kind, "parked");
  assert.equal(a.run.version, 1);
  const made = await a.change(a.run, run => game.resolve(run, "pilot", false, face(6)));
  assert.equal(made.status, "done");
  assert.equal(box.saved(1).phase, "result");
  assert.equal(box.slots.get(names[2]), "{", "A legacy save must leave the unreadable bytes alone");
  box.slots.delete(names[2]);
  a.refresh();
  assert.equal(a.run, made.run, "Removing the damaged record cannot revert the run");
  assert.deepEqual(tab(box).run, made.run);
});

test("an unreadable active slot keeps local progress until the player chooses", async () => {
  for (const keep of [true, false]) {
    const box = device();
    const legacy = started("listener", 1);
    box.put(legacy);
    box.put(started());
    const a = tab(box);
    box.slots.set(names[2], "damaged");
    assert.equal(a.refresh(), true);
    assert.equal(a.status().kind, "damaged");
    const played = await a.change(a.run, roll("pilot", 6));
    assert.equal(played.status, "done");
    assert.equal(box.slots.get(names[2]), "damaged", "Play cannot replace unreadable bytes without a decision");
    assert.deepEqual(box.saved(1), legacy);
    // A conflicting valid record arrives while the choice is still open.
    box.put(started("rigger"));
    a.refresh();
    assert.equal(a.status().kind, "conflict");
    assert.equal(a.status().stored.specialty, "rigger");
    assert.equal(a.run, played.run);
    assert.equal((await a.settle(keep)).status, "done");
    assert.equal(a.status().kind, "saved");
    assert.equal(a.run.specialty, keep ? "pilot" : "rigger");
    assert.deepEqual(box.saved(2), a.run);
    assert.deepEqual(box.saved(1), legacy);
  }
});

test("the first visit parks a legacy run behind an unreadable new one until it is resumed or replaced", async () => {
  const box = device();
  const legacy = game.resolve(started("rigger", 1), "rigger", true, face(6));
  box.put(legacy);
  box.slots.set(names[2], JSON.stringify({ version: 1 }));
  const a = tab(box);
  assert.equal(a.run, null);
  assert.equal(a.status().kind, "unreadable");
  assert.deepEqual(a.status().parked, legacy);
  assert.equal((await a.resume()).status, "done");
  assert.deepEqual(a.run, legacy);
  assert.equal(box.writes.length, 0);

  const b = tab(box);
  const launched = await b.change(null, () => started("listener"), { launch: true });
  assert.equal(launched.status, "done");
  assert.equal(box.saved(2).specialty, "listener");
  assert.deepEqual(box.saved(1), legacy);
});

test("a healthy new record takes over unless this tab holds unsaved progress", async () => {
  const box = device();
  box.put(started("pilot", 1));
  const a = tab(box);
  box.put(started("listener"));
  assert.equal(a.refresh(), true);
  assert.equal(a.run.specialty, "listener");
  const shown = a.run;
  box.put(started("rigger", 1));
  assert.equal(a.refresh(), false, "A legacy tab cannot change the active run");
  assert.equal(a.run, shown);

  box.writable = false;
  const local = await a.change(a.run, roll("listener", 6));
  assert.equal(local.status, "done");
  assert.equal(a.status().kind, "unavailable");
  box.writable = true;
  box.put(started("pilot"));
  a.refresh();
  assert.equal(a.status().kind, "conflict");
  assert.equal(a.run, local.run);
  box.slots.clear();
  a.refresh();
  assert.equal(a.status().kind, "missing");
  assert.equal(a.run, local.run, "Clearing storage cannot erase unsaved progress");
});

test("clearing both slots returns a saved run to launch and denied storage plays in memory", async () => {
  const box = device();
  box.put(started("pilot", 1));
  box.put(started());
  const a = tab(box);
  box.slots.clear();
  assert.equal(a.refresh(), true);
  assert.equal(a.run, null);
  assert.equal(a.status().kind, "saved");

  box.readable = false;
  const b = tab(box);
  assert.equal(b.status().kind, "unavailable");
  await b.change(null, () => started(), { launch: true });
  await b.change(b.run, roll("pilot", 6));
  assert.equal(b.run.phase, "result");
  assert.equal(b.status().kind, "unavailable");
  box.readable = true;
  await b.change(b.run, game.advance);
  assert.equal(b.status().kind, "saved");
  assert.deepEqual(box.saved(2), b.run);
});

test("an older-format expedition that the player keeps is the one a reload shows", async () => {
  const box = device(), visit = commitQueue();
  box.put(started("pilot", 1));
  const a = tab(box, visit), b = tab(box, visit);
  box.writable = false;
  await a.change(a.run, run => game.resolve(run, "pilot", false, face(6)));
  box.writable = true;
  await b.change(b.run, () => started("rigger"), { launch: true });
  a.refresh();
  assert.equal(a.status().kind, "conflict");
  assert.equal(a.status().stored.specialty, "rigger");
  const kept = a.run;
  assert.equal((await a.settle(true)).status, "done");
  assert.equal(a.status().kind, "saved");
  for (const view of [tab(box, visit), (b.refresh(), b)]) assert.deepEqual(view.run, kept);
  // The declined record can land once more, in its own slot only.
  box.put(started("rigger"));
  a.refresh();
  assert.deepEqual(a.run, kept);
  assert.equal(box.slots.has(names[2]), false);
  assert.equal((await a.change(a.run, game.advance)).status, "done");
  assert.deepEqual(tab(box, visit).run, a.run);

  // Bytes that cannot be read are never removed, only parked.
  box.slots.set(names[2], "{");
  a.refresh();
  await a.change(a.run, run => game.resolve(run, "pilot", false, face(6)));
  assert.equal(box.slots.get(names[2]), "{");
});

test("a damaged older save says nothing about a healthy newer one", () => {
  const box = device();
  box.put(started());
  box.slots.set(names[1], "{");
  assert.equal(tab(box).status().kind, "saved");
  box.slots.set(names[2], "{");
  assert.equal(tab(box).status().kind, "unreadable");
  box.put(started("pilot", 1));
  assert.equal(tab(box).status().parked.version, 1);
});

test("a settled choice is asked again when the record moves underneath it", async () => {
  const box = device();
  box.put(started());
  const a = tab(box);
  box.slots.set(names[2], "{");
  a.refresh();
  box.put(started("listener"));
  assert.equal((await a.settle(true)).status, "stale");
  assert.equal(box.saved(2).specialty, "listener");
  assert.equal(a.status().kind, "conflict");
});

test("one rescue settles once in either order and the losing tab never rolls", async () => {
  const pending = game.roll(started(), "pilot", face(1));
  for (const [first, second] of [[true, false], [false, true]]) {
    const box = device(), visit = commitQueue();
    box.put(pending);
    const a = tab(box, visit), b = tab(box, visit);
    const free = visit.hold();
    const winner = a.change(a.run, rescue(first));
    const loser = b.change(b.run, run => (noDraw(), run));
    assert.equal(second, !first);
    free();
    assert.equal((await winner).status, "done");
    assert.equal((await loser).status, "stale");
    assert.deepEqual(a.run, b.run);
    assert.deepEqual(box.saved(2), a.run);
    assert.equal(a.run.log.length, 1);
    assert.equal(a.run.focus, first ? 1 : 2);
    assert.equal(box.writes.length, 1);
  }
});

test("restart, training, a legacy write and a clear cannot apply to an obsolete screen", async () => {
  let crossing = started("rigger");
  for (let i = 0; i < 3; i++) crossing = game.advance(game.roll(crossing, "rigger", face(6)));
  const box = device(), visit = commitQueue();
  box.put(crossing);
  const a = tab(box, visit), b = tab(box, visit);
  const [launched, trained] = await Promise.all([
    a.change(a.run, () => started("listener"), { launch: true }),
    b.change(b.run, run => game.upgrade(run, "rigger"))
  ]);
  assert.deepEqual([launched.status, trained.status], ["done", "stale"]);
  assert.equal(b.run.specialty, "listener");

  visit.age(60_000);
  box.put(crossing);
  const c = tab(box, visit), d = tab(box, visit);
  const [train, restart] = await Promise.all([
    c.change(c.run, run => game.upgrade(run, "pilot")),
    d.change(d.run, () => started("listener"), { launch: true })
  ]);
  assert.deepEqual([train.status, restart.status], ["done", "stale"]);
  assert.deepEqual(d.run.upgrades, ["pilot"]);

  box.put(started("pilot", 1));
  assert.equal((await c.change(c.run, roll("listener", 6))).status, "done");
  assert.equal(box.saved(1).log.length, 0);

  const free = visit.hold();
  const acted = c.change(c.run, () => noDraw());
  box.slots.clear();
  free();
  assert.equal((await acted).status, "stale");
  assert.equal(c.run, null);
});

test("a tab outside the journal can fork a check, and the displaced tab keeps its copy", async () => {
  const box = device();
  box.put(game.roll(started(), "pilot", face(1)));
  const a = tab(box), b = tab(box);
  // Force the interleaving that an older build allows: B commits inside A's turn.
  const accepted = await a.change(a.run, run => {
    const spent = game.rescue(b.run, true, face(6));
    b.change(b.run, () => spent);
    return game.rescue(run, false, noDraw);
  });
  assert.equal(accepted.status, "done");
  assert.equal(box.saved(2).last.decision, "accept");
  assert.equal(b.run.last.decision, "spend");
  b.refresh();
  assert.equal(b.status().kind, "conflict");
  assert.equal(b.run.last.decision, "spend");
  assert.equal(b.status().stored.last.decision, "accept");
  await b.settle(true);
  a.refresh();
  assert.equal(a.status().kind, "conflict", "The other tab is asked as well");
});

test("forks need a shared history while continuations and new expeditions do not count", () => {
  const start = started();
  const pending = game.roll(start, "pilot", face(1));
  const accept = game.rescue(pending, false), spend = game.rescue(pending, true, face(6));
  const next = game.advance(spend);
  assert.equal(forked(accept, spend), true);
  assert.equal(forked(pending, spend), false);
  assert.equal(forked(next, spend), false);
  assert.equal(forked(start, next), false);
  assert.equal(forked(game.roll(next, "pilot", face(6)), game.roll(next, "pilot", face(5))), true);
  assert.equal(forked(started("rigger"), spend), false);
  // Different first dice are a new expedition. After a shared check they are a fork.
  assert.equal(forked(game.roll(start, "pilot", face(6)), game.roll(start, "pilot", face(5))), false);
  const rigger = started("rigger");
  assert.equal(forked(game.roll(rigger, "pilot", face(6)), game.roll(start, "rigger", face(6))), false);
  assert.equal(forked({ ...spend, version: 1 }, accept), false);
  assert.equal(forked(null, spend), false);
  let crossing = started();
  for (let i = 0; i < 3; i++) crossing = game.advance(game.roll(crossing, "pilot", face(6)));
  assert.equal(forked(game.upgrade(crossing, "pilot"), game.upgrade(crossing, "rigger")), true);
  assert.equal(forked(game.upgrade(crossing, "pilot"), crossing), false);
});

test("a tab whose storage view is behind cannot repeat a committed decision", async () => {
  const pending = game.roll(started(), "pilot", face(1));
  const box = device(), visit = commitQueue();
  box.put(pending);
  const storage = processView(box);
  const a = tab(box, visit), b = tab(storage, visit);
  assert.equal((await a.change(a.run, rescue(true))).status, "done");
  assert.equal(JSON.parse(storage.getItem(names[2])).phase, "rescue", "The second view must lag for this test");
  assert.equal((await b.change(b.run, noDraw)).status, "stale");
  assert.deepEqual(b.run, a.run);
  // Reading the old copy again is lag, not a rollback.
  assert.equal(b.refresh(), false);
  assert.deepEqual(b.run, a.run);
  assert.equal((await b.change(b.run, game.advance)).status, "done");
  assert.deepEqual(box.saved(2), b.run);
  assert.equal(b.run.log.length, 1);

  // Falling several commits behind is the same case.
  a.refresh();
  const c = tab(processView(box), visit);
  await a.change(a.run, roll("pilot", 6));
  await a.change(a.run, game.advance);
  assert.equal((await c.change(c.run, noDraw)).status, "stale");
  assert.deepEqual(c.run, a.run);
});

test("a restart that writes the same bytes as an earlier launch is still a new decision", async () => {
  const box = device(), visit = commitQueue(), view = processView(box);
  const a = tab(box, visit), b = tab(view, visit);
  const launch = () => a.change(a.run, () => started(), { launch: true });
  await launch();
  view.deliver();
  b.refresh();
  const first = box.slots.get(names[2]);
  await a.change(a.run, roll("pilot", 6));
  view.deliver();
  b.refresh();
  assert.equal(b.run.phase, "result");
  await launch();
  assert.equal(box.slots.get(names[2]), first);
  assert.equal((await b.change(b.run, game.advance)).status, "stale");
  assert.equal(b.run.log.length, 0);
  assert.equal(box.slots.get(names[2]), first, "The restart must survive");
});

test("late and out-of-order deliveries never take a tab back to a settled decision", async () => {
  const box = device(), visit = commitQueue();
  const a = tab(box, visit);
  await a.change(null, () => started(), { launch: true });
  const view = processView(box), b = tab(view, visit);
  await a.change(a.run, roll("pilot", 1));
  await a.change(a.run, rescue(true));
  assert.equal((await b.change(b.run, noDraw)).status, "stale");
  assert.equal(b.run.phase, "result");
  const writes = box.writes.length;
  while (view.waiting) {
    view.deliver(1);
    b.refresh();
    assert.equal(b.run.phase, "result", "An older write arrived later");
  }
  assert.equal(box.writes.length, writes, "A tab that is only behind has nothing to repair");
  // Writes from two processes can also reach the device in the wrong order.
  const old = new Map(box.slots);
  await a.change(a.run, game.advance);
  const newest = box.slots.get(counter);
  for (const [key, raw] of old) box.slots.set(key, raw);
  const c = tab(box, visit);
  assert.equal(c.run.phase, "result");
  assert.equal((await c.change(c.run, noDraw)).status, "stale", "A new visit catches up before its first decision");
  a.refresh();
  assert.equal(a.run.phase, "encounter");
  assert.deepEqual(c.run, a.run);
  assert.deepEqual(box.saved(2), a.run, "The tab that made the commit puts it back");
  assert.equal(box.slots.get(counter), newest);
  assert.equal((await c.change(c.run, roll("pilot", 6))).status, "done");
  assert.equal(box.saved(2).log.length, 2);
});

test("an older record beside the newest number cannot undo a commit", async () => {
  // Two tabs decide within milliseconds. Their records and numbers reach the
  // device over separate channels, and the older record lands last.
  for (const reader of ["first", "second", "visitor"]) for (const back of [1, 2]) {
    const box = device(), visit = commitQueue(), records = [];
    const a = tab(box, visit), b = tab(box, visit);
    await a.change(null, () => started(), { launch: true });
    records.unshift(box.slots.get(names[2]));
    await a.change(a.run, roll("pilot", 1));
    records.unshift(box.slots.get(names[2]));
    b.refresh();
    await b.change(b.run, rescue(true));
    box.slots.set(names[2], records[back - 1]);
    const late = { first: a, second: b, visitor: tab(box, visit) }[reader];
    late.refresh();
    if (!late.run.last) assert.equal((await late.change(late.run, noDraw)).status, "stale", reader);
    assert.equal(late.run.last.decision, "spend", reader);
    assert.equal((await late.change(late.run, game.advance)).status, "done");
    assert.equal(box.saved(2).log.length, 1);
    assert.equal(late.status().kind, "saved");
  }
});

// A repeatable random schedule for tabs in separate processes, as Chrome runs them.
// A tab sees its own write at once. The device takes writes from each tab in order,
// but in any order between tabs, and passes them on to every tab in its own order.
// A tab skips a write to a key while its own write to that key is on the way.
// Nothing is more than `lag` commits late.
async function busyTabs(seed, lag) {
  const random = () => {
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 2 ** 32;
  };
  const pick = list => list[Math.floor(random() * list.length)];
  const visit = commitQueue(), device = new Map();
  let tabs = [], commits = 0, launches = 0, last = null, writer = null;
  function openTab() {
    const tab = { copy: new Map(device), sent: [], arriving: [], pending: new Map() };
    const store = (key, raw) => {
      tab.copy.set(key, raw);
      tab.pending.set(key, (tab.pending.get(key) || 0) + 1);
      tab.sent.push({ key, raw, tab, commits });
    };
    tab.saves = open({ storage: () => ({ getItem: key => tab.copy.get(key) ?? null, setItem: store }),
      restore: game.restore, visit });
    tabs.push(tab);
  }
  function land(tab) {
    const write = tab.sent.shift();
    device.set(write.key, write.raw);
    for (const other of tabs) other.arriving.push(write);
  }
  function hear(tab) {
    const { key, raw, tab: source } = tab.arriving.shift(), pending = tab.pending.get(key) || 0;
    if (source === tab) { tab.pending.set(key, pending - 1); return; }
    if (pending || tab.copy.get(key) === raw) return;
    tab.copy.set(key, raw);
    tab.saves.refresh();
  }
  function deliver(count) {
    while (count-- > 0) {
      const steps = tabs.flatMap(tab => [tab.sent.length && (() => land(tab)), tab.arriving.length && (() => hear(tab))]).filter(Boolean);
      if (!steps.length) return false;
      pick(steps)();
    }
    return true;
  }
  function overdue() {
    const late = queue => queue.length && commits - queue[0].commits >= lag;
    for (const tab of tabs) while (late(tab.sent)) land(tab);
    for (const tab of tabs) while (late(tab.arriving)) hear(tab);
  }
  const skill = () => pick(["pilot", "rigger"]), dice = () => pick([.05, .5, .95]);
  // Equal first rolls would make two expeditions look like one that forked.
  const firstDice = () => { let n = ++launches; return () => { const side = n % 6; n = Math.floor(n / 6); return (side + .5) / 6; }; };
  function decide(run) {
    if (!run || random() < .12 || run.phase === "won" || run.phase === "lost") return () => started(skill());
    if (run.phase === "encounter") return seen => game.roll(seen, skill(), seen.log.length ? dice : firstDice());
    if (run.phase === "rescue") return seen => game.rescue(seen, random() < .5 && seen.focus > 0, dice);
    return seen => seen.phase === "upgrade" ? game.upgrade(seen, skill()) : game.advance(seen);
  }
  for (let n = 0; n < 3; n++) openTab();
  for (let step = 0; step < 60; step++) {
    const turns = Array.from({ length: 1 + Math.floor(random() * 3) }, () => {
      const { saves } = pick(tabs), next = decide(saves.run);
      const turn = saves.change(saves.run, seen => {
        assert.deepEqual(seen, last, `Step ${step} built on an old run`);
        commits++;
        writer = saves;
        return last = next(seen);
      });
      deliver(Math.floor(random() * 5));
      return turn;
    });
    await Promise.all(turns);
    overdue();
    deliver(Math.floor(random() * 9));
    for (const { saves } of tabs) assert.equal(saves.status().kind, "saved", `Step ${step}`);
    if (random() < .06 && tabs[0].saves !== writer) {
      while (tabs[0].sent.length) land(tabs[0]);
      tabs.shift();
      openTab();
    }
  }
  // Once every write has landed, storage and every tab hold the last commit.
  while (deliver(1));
  assert.deepEqual(JSON.parse(device.get(names[2])), last, "Storage ended on an older record");
  for (const { saves } of tabs) assert.deepEqual(saves.run, last, "A tab ended on an older record");
  return commits;
}

test("three busy tabs with late and reordered storage build every commit on the last one", async () => {
  let commits = 0;
  // In the larger seeds an older record or number lands last, and only the repair removes it.
  const larger = { 1: [], 2: [60, 229, 347], 4: [41, 55, 223], 7: [269, 330, 464] };
  for (const lag of [1, 2, 4, 7]) for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, ...larger[lag]]) {
    try { commits += await busyTabs(seed, lag); }
    catch (error) { throw Error(`Seed ${seed}, lag ${lag}: ${error.message}`, { cause: error }); }
  }
  assert.ok(commits > 1500, `Only ${commits} commits`);
});

test("a record that an older build writes later is never mistaken for an old commit", async () => {
  const box = device(), visit = commitQueue();
  const a = tab(box, visit);
  await a.change(null, () => started(), { launch: true });
  await a.change(a.run, roll("pilot", 6));
  await a.change(a.run, game.advance);
  const elsewhere = game.roll(a.run, "rigger", face(6));
  box.put(elsewhere);
  a.refresh();
  assert.deepEqual(a.run, elsewhere);
  assert.equal((await a.change(a.run, game.advance)).status, "done");
  assert.equal(a.run.log.length, 2);
});

test("an outside restart counts once late writes have had time to land", async t => {
  const clock = clocks(t);
  // The restart writes the same bytes as an earlier launch.
  for (const turned of [0, -36e5, 36e5]) for (const reader of ["open", "opened later"]) {
    const box = device(), visit = commitQueue(), a = tab(box, visit);
    await a.change(null, () => started(), { launch: true });
    const launch = box.slots.get(names[2]);
    clock.pass(200);
    await a.change(a.run, roll("pilot", 6));
    clock.turn(turned);
    clock.pass(5100);
    // A tab with an older build restarts.
    box.slots.set(names[2], launch);
    const late = reader === "open" ? a : tab(box, visit), unsure = late !== a && turned < 0;
    // A set-back clock hides from a later visit how old the last commit is. For five
    // seconds it shows that commit, and the restart stays in storage.
    assert.equal(await late.ready, unsure);
    assert.equal(late.run.log.length, late === a || unsure ? 1 : 0);
    if (unsure) clock.pass(5100);
    late.refresh();
    assert.equal(late.run.log.length, 0);
    assert.equal((await late.change(late.run, roll("rigger", 6))).status, "done", `${reader}, clock turned ${turned} ms`);
  }
});

test("the tab that sees an older record land on its commit puts the commit back", async t => {
  const clock = clocks(t);
  const box = device(), visit = commitQueue(), a = tab(box, visit), b = tab(box, visit);
  await a.change(null, () => started(), { launch: true });
  await a.change(a.run, roll("pilot", 1));
  const older = box.slots.get(names[2]);
  b.refresh();
  await b.change(b.run, rescue(true));
  box.slots.set(names[2], older);
  box.writable = false;
  assert.equal(b.refresh(), false);
  assert.equal(b.status().kind, "saved");
  box.writable = true;
  b.refresh();
  assert.deepEqual(box.saved(2), b.run);
  clock.pass(6000);
  assert.deepEqual(tab(box, visit).run, b.run);
});

test("the question of which run to keep follows every change to the stored one", async () => {
  const box = device(), visit = commitQueue();
  box.put(started());
  const a = tab(box, visit), b = tab(box, visit);
  box.writable = false;
  await a.change(a.run, roll("pilot", 6));
  box.writable = true;
  await b.change(b.run, () => started("listener"), { launch: true });
  assert.equal(a.refresh(), true);
  assert.equal(a.status().kind, "conflict");
  assert.equal(a.status().stored.specialty, "listener");
  assert.equal(a.refresh(), false, "Nothing new to show");
  await b.change(b.run, () => started("rigger"), { launch: true });
  assert.equal(a.refresh(), true, "The question named an expedition that is gone");
  assert.equal(a.status().stored.specialty, "rigger");
});

test("an answer or a choice counts only for what the player saw", async () => {
  // Each click waits its turn behind another tab, whose write arrives first.
  for (const keep of [true, false]) {
    const box = device(), visit = commitQueue();
    box.put(started());
    const a = tab(box, visit);
    box.writable = false;
    await a.change(a.run, roll("pilot", 6));
    box.writable = true;
    box.put(started("listener"));
    a.refresh();
    assert.equal(a.status().stored.specialty, "listener");
    const free = visit.hold(), answer = a.settle(keep);
    box.put(started("rigger"));
    a.refresh();
    free();
    assert.equal((await answer).status, "stale", keep ? "Keep" : "Discard");
    assert.equal(box.saved(2).specialty, "rigger");
    assert.equal(a.status().stored.specialty, "rigger");
    assert.equal(a.run.specialty, "pilot");
  }

  const box = device(), visit = commitQueue(), a = tab(box, visit);
  await a.change(null, () => started(), { launch: true });
  let free = visit.hold();
  const choice = a.change(a.run, noDraw);
  box.slots.set(names[2], "{");
  a.refresh();
  free();
  assert.equal((await choice).status, "stale");
  assert.equal(a.status().kind, "damaged");

  box.put(started("pilot", 1));
  const b = tab(box, visit);
  await b.ready;
  free = visit.hold();
  const resumed = b.resume();
  box.put(started("rigger", 1));
  b.refresh();
  free();
  assert.equal((await resumed).status, "stale");
  assert.equal(b.run, null);
  assert.equal((await b.resume()).run.specialty, "rigger");
});

test("a decision waits when its run stops being the saved one", async () => {
  const box = device(), visit = commitQueue(), a = tab(box, visit);
  await a.change(null, () => started(), { launch: true });
  box.slots.set(names[2], "{");
  assert.equal((await a.change(a.run, noDraw)).status, "stale");
  assert.equal(a.status().kind, "damaged");
  // The player has seen the question by now, and may play on or start again.
  assert.equal((await a.change(a.run, roll("pilot", 6))).status, "done");
  assert.equal(a.status().kind, "damaged");
  await a.change(a.run, () => started("rigger"), { launch: true });
  assert.equal(a.status().kind, "saved");
  assert.deepEqual(box.saved(2), a.run);
});

test("a tab that opens beside a first launch learns of it from the journal", async () => {
  const box = device(), visit = commitQueue(), a = tab(box, visit);
  const view = processView(box);
  await a.change(null, () => started(), { launch: true });
  const b = tab(view, visit);
  assert.equal(b.run, null);
  assert.equal((await b.change(null, noDraw, { launch: true })).status, "stale");
  assert.deepEqual(b.run, a.run);
});

test("a visit starts from the journal when storage lost the last decisions", async () => {
  const box = device(), visit = commitQueue(), a = tab(box, visit);
  await a.change(null, () => started(), { launch: true });
  await a.change(a.run, roll("pilot", 1));
  assert.equal(await tab(box, visit).ready, false, "Nothing to correct");
  const behind = new Map(box.slots);
  await a.change(a.run, rescue(true));
  await a.change(a.run, game.advance);
  // The browser stopped before storage reached the disk.
  box.slots.clear();
  for (const [key, raw] of behind) box.slots.set(key, raw);
  const early = tab(box, visit);
  assert.equal((await early.change(early.run, noDraw)).status, "stale", "A click before the first look");
  const b = tab(box, visit);
  assert.equal(b.run.phase, "rescue");
  assert.equal(await b.ready, true);
  assert.deepEqual(b.run, a.run);
  assert.equal((await b.change(b.run, roll("pilot", 6))).status, "done");

  // An outside write and a database that does not answer leave the visit as it is.
  box.put(started("listener"));
  const c = tab(box, visit);
  assert.equal(await c.ready, false);
  assert.equal(c.run.specialty, "listener");
  assert.equal(await tab(box, async () => ({ status: "busy" })).ready, false);
});

test("a decision made while a tab waits for its database is not old history", async t => {
  const clock = clocks(t);
  // Neither an empty device nor a save from an older build has a commit number.
  // During the wait, the clock may be set forward before the decision or back after it.
  for (const saved of [null, game.roll(started(), "pilot", face(1))]) for (const [before, after] of [[0, 0], [36e5, 0], [0, -36e5]]) {
    const box = device(), visit = commitQueue(), launch = !saved;
    if (saved) box.put(saved);
    const a = tab(box, visit);
    await a.ready;
    let connect;
    const connected = new Promise(resolve => { connect = resolve; });
    const b = tab(processView(box), async work => { await connected; return visit(work); });
    clock.pass(1500);
    clock.turn(before);
    await a.change(a.run, launch ? () => started() : rescue(true), { launch });
    clock.turn(after);
    clock.pass(1500);
    const second = b.change(b.run, noDraw, { launch });
    connect();
    assert.equal((await second).status, "stale");
    assert.equal(await b.ready, true);
    assert.deepEqual(b.run, a.run);
    assert.deepEqual(box.saved(2), a.run);
  }
});

test("the journal keeps only records that a late write could still bring back", async t => {
  const clock = clocks(t);
  const visit = commitQueue(), a = tab(device(), visit), kept = [];
  await a.change(null, () => started(), { launch: true });
  for (const pause of [6000, 1000, 1000, 6000]) {
    clock.pass(pause);
    await a.change(a.run, a.run.phase === "encounter" ? roll("pilot", 6) : game.advance);
    kept.push(visit.latest().replaced.length);
  }
  assert.deepEqual(kept, [1, 1, 2, 1]);
});

test("a cleared device with an earlier clock starts a new history", async t => {
  const clock = clocks(t);
  const box = device(), visit = commitQueue(), a = tab(box, visit);
  await a.change(null, () => started(), { launch: true });
  // Clearing site data empties storage and the journal together.
  box.slots.clear();
  visit.put(undefined);
  clock.pass(6000);
  clock.turn(-36e5);
  const fresh = tab(box, visit);
  await fresh.change(null, () => started("rigger"), { launch: true });
  await fresh.change(fresh.run, roll("rigger", 6));
  assert.equal((await a.change(a.run, noDraw)).status, "stale");
  assert.deepEqual(a.run, fresh.run);
  assert.equal((await a.change(a.run, game.advance)).status, "done");
  assert.equal((await fresh.change(fresh.run, noDraw)).status, "stale");
  assert.deepEqual(fresh.run, a.run);
});

test("a number or a commit that makes no sense is ignored", async () => {
  for (const number of ["abc", "1e21", "12.5", "-3", "", "0"]) {
    const box = device(), visit = commitQueue(), a = tab(box, visit);
    await a.change(null, () => started(), { launch: true });
    box.slots.set(counter, number);
    box.put(started("rigger"));
    a.refresh();
    for (const view of [a, tab(box, visit)]) assert.equal(view.run.specialty, "rigger", `With ${number}`);
    assert.equal((await a.change(a.run, roll("rigger", 6))).status, "done");
    assert.ok(Number(box.slots.get(counter)) > 1e12);
  }
  const other = JSON.stringify(started("listener"));
  for (const commit of [{ raws: [other, null], at: 1e300 }, { raws: [other, null], at: "9e15" }, { raws: [other], at: 9e15 }, { at: 9e15 }, "x"]) {
    for (const early of [true, false]) {
      const box = device(), visit = commitQueue();
      if (early) visit.put(commit);
      const a = tab(box, visit);
      await a.change(null, () => started(), { launch: true });
      visit.put(commit);
      assert.equal((await a.change(a.run, roll("pilot", 6))).status, "done", JSON.stringify(commit));
      assert.ok(Number(box.slots.get(counter)) < 2e15);
    }
  }
  for (const replaced of [undefined, "abc", [1, null, {}, { raws: [] }]]) {
    const box = device(), visit = commitQueue(), a = tab(box, visit);
    await a.change(null, () => started(), { launch: true });
    visit.put({ ...visit.latest(), replaced });
    box.put(started("listener"));
    a.refresh();
    assert.equal((await a.change(a.run, roll("listener", 6))).status, "done");
  }
});

test("a clock that is set around a commit does not hide a late write", async t => {
  const clock = clocks(t);
  for (const [before, after] of [[1e4, 0], [-6e4, 0], [0, 1e4], [0, -6e4]]) {
    const box = device(), visit = commitQueue(), a = tab(box, visit), b = tab(box, visit), label = `${before}, ${after}`;
    await a.change(null, () => started(), { launch: true });
    await a.change(a.run, roll("pilot", 1));
    const older = box.slots.get(names[2]);
    b.refresh();
    clock.turn(before);
    await b.change(b.run, rescue(true));
    clock.turn(after);
    box.slots.set(names[2], older);
    // A forward jump makes the commit look old to a tab that opens in this moment.
    const visitor = tab(box, visit);
    if (after <= 0) assert.equal((await visitor.change(visitor.run, noDraw)).status, "stale", label);
    b.refresh();
    assert.equal(b.run.phase, "result", label);
    assert.deepEqual(box.saved(2), b.run, label);
  }
});

test("commit numbers keep rising after site data is cleared or the clock is set back", async () => {
  const box = device(), open = tab(box, commitQueue());
  for (const role of ["pilot", "rigger", "listener"]) await open.change(open.run, () => started(role), { launch: true });
  // Clearing site data also empties the journal. The open tab only notices the next save.
  box.slots.clear();
  await new Promise(resolve => setTimeout(resolve, 5));
  const fresh = tab(box, commitQueue());
  await fresh.change(null, () => started("rigger"), { launch: true });
  open.refresh();
  assert.equal(open.run.specialty, "rigger");

  const ahead = Date.now() + 1e9, visit = commitQueue();
  box.slots.set(counter, String(ahead));
  const a = tab(box, visit), b = tab(box, visit);
  await a.change(a.run, roll("rigger", 6));
  assert.ok(Number(box.slots.get(counter)) > ahead);
  assert.equal((await b.change(b.run, noDraw)).status, "stale");
  assert.deepEqual(b.run, a.run);
});

test("a full device that cannot number a commit still saves it", async () => {
  const box = device(), visit = commitQueue(), write = box.setItem;
  box.setItem = (key, raw) => { if (key === counter) throw new DOMException("Full", "QuotaExceededError"); write(key, raw); };
  const a = tab(box, visit), b = tab(box, visit);
  await a.change(null, () => started(), { launch: true });
  assert.equal(a.status().kind, "saved");
  b.refresh();
  assert.equal((await b.change(b.run, roll("pilot", 6))).status, "done");
  assert.equal((await a.change(a.run, noDraw)).status, "stale");
  assert.deepEqual(a.run, b.run);

  // A tab that is also behind still hears about later writes.
  box.setItem = write;
  const view = processView(box), c = tab(view, visit), number = view.setItem;
  await a.change(a.run, game.advance);
  assert.equal((await c.change(c.run, noDraw)).status, "stale");
  view.setItem = (key, raw) => { if (key === counter) throw new DOMException("Full", "QuotaExceededError"); number(key, raw); };
  assert.equal((await c.change(c.run, roll("pilot", 6))).status, "done");
  view.setItem = number;
  number(names[2], JSON.stringify(started("listener")));
  c.refresh();
  assert.equal(c.run.specialty, "listener");
});

test("the journal never revives a cleared run or outranks a later outside write", async () => {
  const box = device(), visit = commitQueue();
  const a = tab(box, visit), b = tab(box, visit);
  await a.change(null, () => started(), { launch: true });
  b.refresh();
  box.slots.clear();
  for (const seen of [a, b]) {
    assert.equal(seen.refresh(), true);
    assert.equal(seen.run, null);
  }
  assert.equal((await b.change(null, () => started("listener"), { launch: true })).status, "done");
  assert.equal(box.saved(2).specialty, "listener");

  // An older build plays on while no current tab is open, then a new visit starts.
  const older = game.roll(started("listener"), "listener", face(6));
  box.put(older);
  visit.age(60_000);
  const c = tab(box, visit);
  assert.equal((await c.change(c.run, game.advance)).status, "done");
  assert.equal(c.run.log.length, 1);
  // If the clock was set back, the last commit is dated in the future.
  for (const age of [60_000, -60_000]) {
    box.slots.clear();
    visit.age(age);
    const d = tab(box, visit);
    assert.equal((await d.change(null, () => started("rigger"), { launch: true })).status, "done", `Aged ${age} ms`);
  }
});

// The parts of IndexedDB that the journal uses.
function database({ opens = true, runs = true, fails = false, full = false } = {}) {
  const box = { latest: undefined, opened: 0 };
  box.open = () => {
    box.opened++;
    const request = {};
    let closed = false;
    box.close = () => { closed = true; request.result.onclose(); };
    request.result = { close() {}, transaction() {
      if (closed) throw new DOMException("Closed", "InvalidStateError");
      const transaction = {
        abort() { queueMicrotask(() => transaction.onabort()); },
        objectStore: () => ({
          get() {
            const read = { result: box.latest };
            if (fails) transaction.abort();
            else if (runs) queueMicrotask(() => {
              let aborted = false;
              const abort = transaction.abort;
              transaction.abort = () => { aborted = true; abort(); };
              read.onsuccess();
              if (!aborted) queueMicrotask(() => transaction.oncomplete());
            });
            return read;
          },
          put(commit) {
            if (full) transaction.abort();
            else box.latest = commit;
          }
        })
      };
      return transaction;
    } };
    if (opens) queueMicrotask(() => request.onsuccess());
    return request;
  };
  return box;
}

test("the journal passes on the last commit and surfaces an illegal decision once", async () => {
  const db = database(), visit = journal(() => db);
  assert.equal(await visit((commit, record) => { record("first"); return commit; }), undefined);
  assert.equal(await visit(commit => commit), "first");
  assert.equal(db.opened, 1);
  db.close();
  assert.equal(await visit(commit => commit), "first", "A closed database opens again");
  let runs = 0;
  await assert.rejects(visit(() => { runs++; throw Error("illegal"); }), /illegal/);
  assert.equal(runs, 1);
});

test("a database that fails after a roll keeps that roll and never draws again", async () => {
  const box = device();
  box.put(started());
  const a = tab(box, journal(() => database({ full: true })));
  let draws = 0;
  const outcome = await a.change(a.run, run => game.roll(run, "pilot", () => { draws++; return .8; }));
  assert.equal(outcome.status, "done");
  assert.equal(draws, 3);
  assert.deepEqual(box.saved(2), a.run);
  assert.equal(a.status().kind, "saved");
});

test("resuming needs an earlier expedition and storage events are matched by key", async () => {
  const box = device(), a = tab(box);
  assert.equal((await a.resume()).status, "stale");
  box.put(started());
  a.refresh();
  assert.equal((await a.resume()).status, "stale");
  assert.equal(a.run.specialty, "pilot");
  assert.deepEqual([null, names[1], names[2], counter, "far-weather-atlas.music.v1"].map(a.owns), [true, true, true, true, false]);
});

test("a missing or broken database still plays and a blocked one changes nothing", async t => {
  const missing = [() => undefined, () => { throw new DOMException("No", "SecurityError"); }, () => database({ fails: true })];
  for (const factory of missing) {
    const box = device();
    box.put(started());
    const a = tab(box, journal(factory));
    assert.equal((await a.change(a.run, roll("pilot", 6))).status, "done");
    assert.equal(box.writes.length, 1);
    let runs = 0;
    await assert.rejects(a.change(a.run, () => { runs++; throw Error("illegal"); }), /illegal/);
    assert.equal(runs, 1);
  }

  t.mock.timers.enable({ apis: ["setTimeout"] });
  const settle = () => new Promise(setImmediate);
  let work = 0;
  const blocked = journal(() => database({ runs: false }))(() => { work++; });
  await settle();
  t.mock.timers.tick(4000);
  assert.deepEqual(await blocked, { status: "busy" });
  assert.equal(work, 0);

  // A database that never answers costs one wait, not one for each decision.
  let request;
  const db = database({ opens: false }), open = db.open;
  db.open = () => request = open();
  const visit = journal(() => db), play = () => visit((commit, record) => { work++; record("late"); return commit; });
  const wedged = play();
  await settle();
  t.mock.timers.tick(4000);
  assert.equal(await wedged, null);
  assert.equal(await play(), null);
  assert.deepEqual([work, db.opened], [2, 1]);
  // It is used again if it does answer later.
  request.onsuccess();
  assert.equal(await play(), undefined);
  assert.equal(await play(), "late");
  assert.deepEqual([work, db.opened], [4, 1]);
});
