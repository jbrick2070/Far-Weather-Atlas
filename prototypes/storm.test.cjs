"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const shipping = require("../game.js");
const shippingRecord = require("../flight-record.js");
const { solve, rules } = require("../tools/balance/training.cjs");
const { load, exact, fly, finalChance, lessons, dice } = require("../tools/playtest/virtual.cjs");
const { kinds, sources, build } = require("./storm.cjs");
const { write } = require("./copy.cjs");
const skills = ["pilot", "rigger", "listener"];
const rule = name => rules.find(entry => entry[0] === name)[1];
const measured = { storm: rule("Storm forecast 60 / 40 / clear"), "storm-crew": rule("50 / 30 / 20 with crew help, final target 18") };
const copied = value => JSON.parse(JSON.stringify(value));

// Fly to a turn. helpers says who takes the three stops that crew help looks at,
// and whether they pass. storm holds the die for the order and the one for the landing.
function flyTo(game, kind, end, { role = "pilot", helpers = {}, storm = [1, 1] } = {}) {
  let run = game.create(role, kinds[kind].version);
  for (let turn = 0; turn < end; turn++) {
    const [skill, passed] = helpers[turn] || [role, true];
    run = game.roll(run, skill, () => passed ? .95 : 0);
    if (run.phase === "rescue") run = game.rescue(run, false);
    const [value, sides] = turn === 2 ? [storm[0], 6] : [storm[1], 10];
    run = game.advance(run, () => (value - .5) / sides);
    if (run.phase === "upgrade" && turn < end - 1) run = game.upgrade(run, role);
  }
  return run;
}

for (const kind of Object.keys(kinds)) {
  const copy = load(kind), { game, record, version, text } = copy, { odds, rise, finale, ferry, crew } = kinds[kind];

  test(`${kind}: each crossing draws the storm that its forecast promises`, () => {
    const seen = new Map();
    for (let order = 1; order <= 6; order++) {
      const first = flyTo(game, kind, 3, { storm: [order, 1] }), forecast = game.stormForecast(first);
      assert.equal(game.stormOver(first), null);
      assert.deepEqual(forecast.map(entry => entry.chance), odds.map(tenths => tenths / 10));
      assert.deepEqual(forecast.map(entry => entry.skill).sort(), [...skills].sort());
      seen.set(forecast.map(entry => entry.skill).join(), true);
      const hits = Object.fromEntries(skills.map(skill => [skill, 0]));
      for (let roll = 1; roll <= 10; roll++) {
        const second = flyTo(game, kind, 6, { storm: [order, roll] });
        assert.equal(game.stormForecast(second), null);
        hits[game.stormOver(second)]++;
      }
      for (const { skill, chance } of forecast) assert.equal(hits[skill], chance * 10, `${skill} in order ${order}`);
    }
    assert.equal(seen.size, 6);
  });

  test(`${kind}: final targets count the storm and the crew once each`, () => {
    for (const lock of skills) for (const lockPass of [true, false]) for (const front of skills) for (const frontPass of [true, false])
      for (const ledger of skills) for (const ledgerPass of [true, false]) for (const roll of [1, 8]) {
        const helpers = { 2: [lock, lockPass], 5: [front, frontPass], 7: [ledger, ledgerPass] };
        const run = flyTo(game, kind, 8, { role: "listener", helpers, storm: [4, roll] });
        if (run.phase === "lost") continue;
        const over = game.stormOver(run), helped = { pilot: "rigger", rigger: "listener", listener: "pilot" }[lock];
        for (const skill of skills) {
          const passes = Object.values(helpers).filter(([who, passed]) => passed && who !== skill).length;
          const help = crew ? crew * passes : lockPass && skill === helped ? ferry : 0;
          const check = game.preview(run, skill);
          assert.equal(check.target, finale - help + (skill === over ? rise : 0));
          assert.equal(check.baseTarget, finale);
          assert.equal(check.reason.includes("storm is over"), skill === over);
          assert.equal(Boolean(check.reason), Boolean(help) || skill === over);
        }
        // The log credits each stop with its own help and leaves the storm out of it.
        for (const entry of record.entries(run).filter(item => helpers[item.turn])) {
          const facts = entry.facts.join(" "), [who, passed] = helpers[entry.turn];
          const lower = skills.filter(skill => passed && (crew ? skill !== who : entry.turn === 2 && skill === helped));
          const says = crew ? `takes ${crew} off the final target for ${lower.join(" and ")}\\.` : `${lower[0]} target ${finale} → ${finale - ferry} at The Last Window`;
          assert.equal(/takes \d off|at The Last Window/.test(facts), lower.length > 0, facts);
          if (lower.length) assert.match(facts, new RegExp(says, "i"));
        }
      }
  });

  test(`${kind}: a virtual player weighs the storm still to come`, () => {
    for (let order = 1; order <= 6; order++) for (const skill of skills) for (const count of [2, 3, 4, 5]) {
      const first = flyTo(game, kind, 3, { storm: [order, 1] });
      let sum = 0;
      for (let roll = 1; roll <= 10; roll++) sum += finalChance(game, { ...first, storm: { order, roll } }, skill, count) / 10;
      assert.ok(Math.abs(finalChance(game, first, skill, count) - sum) < 1e-12);
    }
  });

  test(`${kind}: a save keeps its storm, and a missing or impossible one is refused`, () => {
    for (const storm of [[1, 1], [4, 7], [6, 10]]) for (let end = 1; end <= 8; end++) {
      const run = flyTo(game, kind, end, { storm });
      const pending = run.phase === "encounter" && game.roll(run, "pilot", () => 0);
      for (const stop of [run, pending].filter(Boolean)) {
        assert.deepEqual(game.restore(copied(stop)), stop);
        assert.equal(shipping.restore(copied(stop)), null);
      }
    }
    const early = flyTo(game, kind, 2), first = flyTo(game, kind, 3), second = flyTo(game, kind, 6);
    const broken = [[early, { order: 1, roll: null }], [first, null], [first, undefined], [first, { order: 1, roll: 3 }], [first, { order: 0, roll: null }],
      [first, { order: 7, roll: null }], [first, { order: "1", roll: null }], [second, { order: 1, roll: null }], [second, { order: 1, roll: 11 }], [second, { order: 1, roll: 1.5 }]];
    for (const [run, storm] of broken) assert.equal(game.restore(copied({ ...run, storm })), null, JSON.stringify(storm));
    for (const other of [shipping.create("pilot", 2), shipping.create("pilot"), { ...early, version: version === 5 ? 6 : 5 }]) assert.equal(game.restore(copied(other)), null);
    // Extra fields in a save never reach the run.
    assert.deepEqual(game.restore(copied({ ...first, storm: { ...first.storm, over: "pilot" } })), first);
  });

  test(`${kind}: two tabs that drew different storms ask which one to keep`, () => {
    const window = {};
    new Function("window", "module", text["save-slots.js"])(window, undefined);
    const { forked, open } = window.SaveSlots, apart = (a, b) => [forked(a, b), forked(b, a)];
    // At the second crossing both tabs know the forecast, so only the landing differs.
    for (const [end, storms] of [[3, [[1, 1], [2, 8]]], [6, [[1, 1], [1, 8]]]]) {
      const [mine, other] = storms.map(storm => flyTo(game, kind, end, { storm }));
      assert.deepEqual(apart(mine, other), [true, true]);
      // One tab may be behind the other, or start again.
      const next = game.upgrade(mine, "rigger"), before = { ...flyTo(game, kind, end - 1), storm: end === 3 ? null : { order: 1, roll: null } };
      for (const run of [mine, next, game.roll(next, "pilot", () => .95), before, game.create("pilot", version)]) assert.deepEqual(apart(mine, run), [false, false]);

      // Without IndexedDB, the other tab's record lands in the storage that this one reads.
      const box = new Map([["slot", JSON.stringify(mine)]]);
      const storage = { getItem: key => box.get(key) ?? null, setItem: (key, raw) => box.set(key, raw), removeItem: key => box.delete(key) };
      const tab = open({ storage: () => storage, restore: game.restore, visit: async work => work(null, () => {}), keys: { [version]: "slot" }, counter: "count" });
      box.set("slot", JSON.stringify(other));
      tab.refresh();
      assert.equal(tab.status().kind, "conflict");
      assert.deepEqual(tab.run, mine);
    }
  });

  test(`${kind}: the Focus decision and its log entry say what a pass would earn`, () => {
    for (let turn = 0; turn < 9; turn++) for (const skill of skills) {
      let run = flyTo(game, kind, turn);
      if (run.phase === "upgrade") run = game.upgrade(run, "pilot");
      run = game.roll(run, skill, () => 0);
      assert.equal(run.phase, "rescue");
      const says = "A pass here takes 2 off the final target for the other two skills.", helps = Boolean(crew) && [2, 5, 7].includes(turn);
      // After the game's own words about Focus
      assert.equal(record.pending(run).refill, [shippingRecord.pending({ ...run, version: 2 }).refill, helps && says].filter(Boolean).join(" "), `turn ${turn}`);
      assert.equal(record.entries(run)[0].facts.join(" ").includes(says), helps, `turn ${turn}`);
    }
  });

  test(`${kind}: the guide explains the storm without another subject`, () => {
    // The headset has room for the game's own subjects and the way back.
    assert.equal(record.guide(version).length, shippingRecord.guide(2).length);
    assert.equal(record.guide(version).filter(({ body }) => body.includes(`adds ${rise} to that skill's final target`)).length, 1);
  });

  test(`${kind}: the copy has the win rates that the report measured`, () => {
    skills.forEach((role, start) => assert.ok(Math.abs(exact(copy, role, "specialize") - solve(start, measured[kind], { training: [start, start] }).value) < 1e-10, role));
    // Rolled dice agree with the exact odds of the same plain player.
    const rng = dice(7), flights = 6000;
    let won = 0;
    for (let i = 0; i < flights; i++) won += fly(copy, "rigger", lessons["always trains the starting skill"], rng).won;
    const expected = solve(1, measured[kind], { training: [1, 1], plain: true }).value;
    assert.ok(Math.abs(won / flights - expected) < 4 * Math.sqrt(expected * (1 - expected) / flights), `${won / flights} and ${expected}`);
  });

  test(`${kind}: the copy never names a real save`, () => {
    for (const [file, content] of Object.entries(text)) if (file !== "index.html")
      assert.doesNotMatch(content, /restore: game\.restore,\s*visit|"fallow-signal\.sound|"far-weather-atlas\.music|indexedDB\)/, file);
  });
}

test("the builder never writes over the game or another page", t => {
  // No changed files here, so a missing guard could not damage anything.
  for (const folder of ["..", "../prototypes/.."]) assert.throws(() => write({}, path.join(__dirname, folder)), /not a playtest copy/);
  const folder = mkdtempSync(path.join(tmpdir(), "far-weather-copy-")), page = path.join(folder, "index.html");
  t.after(() => rmSync(folder, { recursive: true }));
  // An unset shell variable reaches the command as an empty name.
  for (const [script, copy] of [["storm.cjs", "storm"], ["forecast.cjs", "3"]]) {
    const { status, stderr } = spawnSync(process.execPath, [path.join(__dirname, script), copy, ""], { cwd: folder, encoding: "utf8" });
    assert.equal(status, 1);
    assert.match(stderr, /Name a folder/);
  }
  assert.deepEqual(readdirSync(folder), []);
  // An earlier copy may be replaced. Any other page stays.
  writeFileSync(page, sources("storm")["index.html"]);
  build("storm-crew", folder);
  assert.equal(readFileSync(path.join(folder, "game.js"), "utf8"), sources("storm-crew")["game.js"]);
  writeFileSync(page, "<h1>Mine</h1>");
  assert.throws(() => build("storm", folder), /not a playtest copy/);
  assert.equal(readFileSync(page, "utf8"), "<h1>Mine</h1>");
});

test("the builder refuses any other copy", () => {
  for (const kind of ["calm", "constructor", undefined]) for (const make of [sources, build]) assert.throws(() => make(kind), RangeError);
});
