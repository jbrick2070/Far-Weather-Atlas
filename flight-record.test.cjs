"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const game = require("./game.js");
const record = require("./flight-record.js");
const { bonusDistribution, poolDistribution, passChance } = require("./tools/balance/dice.cjs");

const faces = (...values) => () => (values.shift() - .5) / 6;
const sameFace = n => () => (n - .5) / 6;
const reload = run => game.restore(JSON.parse(JSON.stringify(run)));
const freeze = value => { if (value && typeof value === "object") Object.values(Object.freeze(value)).forEach(freeze); return value; };
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-10, `${label}: ${actual} and ${expected}`);
const newest = run => record.entries(run)[0];

function flyTo(role, id, skill = role) {
  let run = game.create(role, 2);
  while (run.phase === "upgrade" || game.encounter(run).id !== id)
    run = run.phase === "upgrade" ? game.upgrade(run, role) : game.advance(game.roll(run, skill, sameFace(6)));
  return run;
}

// Any read that rolls a die fails the test that made it.
const random = Math.random;
test.before(() => { Math.random = () => assert.fail("Reading odds and records cannot roll."); });
test.after(() => { Math.random = random; });

test("one Focus covers each shortfall in the share of the 216 face sequences that reach it", () => {
  for (let shortfall = 1; shortfall <= 19; shortfall++) {
    let reached = 0;
    for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) for (let c = 1; c <= 6; c++) {
      const total = a + (a === 6 ? b + (b === 6 ? c : 0) : 0);
      if (total >= shortfall) reached++;
    }
    near(game.rescueChance(shortfall), reached / 216, "shortfall " + shortfall);
    near(game.rescueChance(shortfall), passChance(bonusDistribution, shortfall), "model at " + shortfall);
  }
  const published = { 1: "100.00", 4: "50.00", 6: "16.67", 7: "16.67", 12: "2.78", 13: "2.78", 15: "1.85" };
  for (const [shortfall, chance] of Object.entries(published))
    assert.equal((100 * game.rescueChance(Number(shortfall))).toFixed(2), chance);
});

test("pool odds match the independent dice model at every reachable target", () => {
  for (let pool = 1; pool <= 6; pool++) for (let target = 0; target <= 45; target++)
    near(game.passChance(pool, target), passChance(poolDistribution(pool), target), `${pool} dice against ${target}`);
  assert.equal((100 * game.passChance(3, 11)).toFixed(2), "52.47");
});

test("only a certainty reads as 0% or 100%", () => {
  assert.deepEqual([0, 1/216, .0278, .5, .996, 1].map(record.percent), ["0%", "under 1%", "3%", "50%", "over 99%", "100%"]);
  let run = game.roll(game.create("pilot", 2), "listener", faces(1, 5));
  assert.equal(record.pending(run).odds, "1 Focus passes this check");
  run = game.roll(game.create("pilot", 2), "rigger", faces(1, 5));
  assert.equal(record.pending(run).odds, "50% chance with 1 Focus");
});

test("the ferry record gives its dice, the Focus decision and what it changed at the station", () => {
  const missed = game.roll(flyTo("rigger", "lock"), "pilot", faces(4, 5));
  const waiting = newest(missed);
  assert.deepEqual([waiting.outcome, waiting.roll.dice, waiting.roll.total, waiting.roll.target], ["pending", [4, 5], 9, 11]);
  assert.deepEqual(waiting.facts, ["2 short. 83% chance with 1 Focus.",
    "The crossing ahead returns 1 Focus. Spend now and you still start the next sector with 2."]);

  // With one hull left, only a passing Focus roll reaches the crossing.
  const fragile = { ...missed, hull: 1, supplies: 0 };
  assert.equal(record.pending(fragile).endsOnMiss, true);
  assert.equal(record.pending(fragile).refill,
    "If it passes, the crossing ahead returns 1 Focus and you still start the next sector with 2.");

  const saved = newest(game.rescue(missed, true, faces(2)));
  assert.deepEqual([saved.outcome, saved.roll.total, saved.roll.bonus, saved.changes], ["passed", 11, [2], "focus down 1"]);
  assert.deepEqual(saved.facts, ["The roll was 2 short. 1 Focus added 2.",
    "Carried to the station. Pilot target 13 → 10 at The Broken Iris. Rigger target 17 → 16 at The Last Window."]);

  const accepted = game.rescue(missed, false);
  assert.deepEqual(newest(accepted).facts, ["The roll was 2 short. You accepted the miss and kept your Focus.",
    "Carried to the station. Pilot target 13 → 15 at The Broken Iris."]);
  assert.equal(newest(accepted).changes, "hull down 2");

  // A workshop repair later in the flight corrects the ferry entry.
  let run = game.upgrade(game.advance(accepted), "rigger");
  for (let i = 0; i < 2; i++) run = game.advance(game.roll(run, "rigger", sameFace(6)));
  assert.equal(record.entries(run).at(-3).facts.at(-1), "Carried to the station. Collar repaired at the workshop.");

  const lost = game.rescue(game.roll(flyTo("listener", "lock"), "rigger", faces(1, 1)), false);
  assert.equal(newest(lost).facts.at(-1), "This earned no help at the station.");
});

test("the final entry names the ferry's help and the changed target", () => {
  let run = game.advance(game.rescue(game.roll(flyTo("rigger", "lock"), "pilot", faces(4, 5)), true, faces(2)));
  while (run.phase === "upgrade" || game.encounter(run).id !== "broadcast")
    run = run.phase === "upgrade" ? game.upgrade(run, "rigger") : game.advance(game.roll(run, "rigger", sameFace(6)));
  const last = newest(game.roll(run, "rigger", sameFace(6)));
  assert.equal(last.cause, "The ferry's sketch locates the mast hinge. Target 17 → 16.");
});

test("records list a pending roll first, then the newest check, and never change the run", () => {
  for (const role of ["pilot", "rigger", "listener"]) {
    let run = game.create(role, 2);
    for (let turn = 0; turn < 9; turn++) {
      const missed = turn === 0 || turn === 4;
      const rolled = freeze(game.roll(run, role, sameFace(missed ? 1 : 6)));
      const list = record.entries(rolled);
      assert.deepEqual(list.map(entry => entry.turn), Array.from({ length: turn + 1 }, (_, i) => turn - i));
      assert.equal(list[0].outcome, missed ? "pending" : "passed");
      assert.deepEqual(record.entries(reload(rolled)), list, "A reload keeps every fact");
      run = game.advance(missed ? game.rescue(rolled, turn === 4, sameFace(6)) : rolled);
      if (run.phase === "upgrade") run = game.upgrade(run, role);
    }
    assert.equal(run.phase, "won");
  }
  assert.deepEqual(record.entries(null), []);
  assert.deepEqual(record.entries(game.create("pilot", 2)), []);
});

test("a coming refill is mentioned only with full Focus at the end of a sector that has a crossing", () => {
  const hint = (role, id, focus) => {
    const run = { ...flyTo(role, id), focus };
    return record.pending(game.roll(run, "listener", sameFace(1))).refill !== "";
  };
  assert.deepEqual(["wake", "lock", "front", "broadcast"].map(id => hint("pilot", id, 2)), [false, true, true, false]);
  assert.equal(hint("pilot", "lock", 1), false);
  // The claim itself: both decisions start the next sector with two charges.
  const missed = game.roll(flyTo("pilot", "lock"), "listener", sameFace(1));
  for (const spend of [true, false])
    assert.equal(game.upgrade(game.advance(game.rescue(missed, spend, sameFace(1))), "pilot").focus, 2);
});

test("each rules version keeps its own Focus guidance", () => {
  const [old, current] = [1, 2].map(version => record.guide(version).map(section => section.title + " " + section.body).join("\n"));
  assert.match(old, /Spend Focus before a roll/);
  assert.doesNotMatch(old, /ferry|after a miss/);
  assert.match(current, /Use Focus after a miss/);
  assert.match(current, /once per check/);
  assert.match(current, /At the ferry/);
  for (const guide of [old, current]) assert.match(guide, /never hold more than two/);
  const legacy = game.resolve(game.create("listener", 1), "listener", true, sameFace(3));
  assert.deepEqual(newest(legacy).facts, ["You used 1 Focus before the roll."]);
});

test("surge dice count toward a miss, before and after the decision", () => {
  // The first die shows six and surges for one more. The final check needs 17.
  let run = game.create("pilot", 2);
  for (let turn = 0; turn < 8; turn++) {
    run = game.advance(game.roll(run, "pilot", () => .95));
    if (run.phase === "upgrade") run = game.upgrade(run, "pilot");
  }
  run = game.roll(run, "rigger", faces(6, 2, 1));
  const [waiting] = record.entries(run);
  assert.deepEqual([record.pending(run).total, record.pending(run).shortfall], [9, 7]);
  assert.equal(waiting.facts[0], "7 short. 17% chance with 1 Focus.");
  assert.equal(waiting.changes, "Accepting ends the expedition.");
  assert.deepEqual([waiting.stop, waiting.name, waiting.label], ["S03 / 03", "The Last Window", "Raise the broken mast"]);
  const [spent] = record.entries(game.rescue(run, true, faces(5)));
  assert.equal(spent.facts[0], "The roll was 7 short. 1 Focus added 5.");
});

test("each entry names its stop and what accepting a miss would cost", () => {
  let run = game.advance(game.roll(game.create("rigger", 2), "rigger", () => .95));
  run = game.roll(run, "listener", faces(1, 2));
  const [waiting, settled] = record.entries(run);
  assert.deepEqual([waiting.stop, settled.stop], ["S01 / 02", "S01 / 01"]);
  assert.equal(waiting.changes, "If you accept the miss. Lose 1 supply. Keep your Focus.");
});

test("an original-rules ferry earns no later help and says so nowhere", () => {
  let run = game.create("pilot", 1);
  for (let turn = 0; turn < 3; turn++) run = game.advance(game.resolve(run, "pilot", turn === 1, () => .95));
  const [ferry, focused, plain] = record.entries(run);
  assert.equal(ferry.name, "A Door in the Dark");
  assert.deepEqual([ferry.facts, focused.facts, plain.facts], [[], ["You used 1 Focus before the roll."], []]);
});
