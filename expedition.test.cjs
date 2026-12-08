"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const game = require("./game.js");
const legacy = require("./test/fixtures/campaign-v1.json");
const { poolDistribution, passChance } = require("./tools/balance/dice.cjs");
const model = require("./tools/balance/candidate-model.cjs");

const skills = ["pilot", "rigger", "listener"];
const sameFace = face => () => (face - 0.5) / 6;
const noDraw = () => assert.fail("This action cannot consume dice.");

function faces(...sequence) {
  let index = 0;
  return () => {
    assert.ok(index < sequence.length, "Unexpected random draw");
    return (sequence[index++] - 0.5) / 6;
  };
}

function roundTrip(state) {
  const restored = game.restore(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(restored, state);
  return restored;
}

function finishTurn(state, skill = "rigger", hit = true) {
  let result = game.roll(state, skill, sameFace(hit ? 6 : 1));
  if (result.phase === "rescue") result = game.rescue(result, false, noDraw);
  assert.equal(result.last.success, hit);
  return nextScene(result);
}

function nextScene(result) {
  const state = game.advance(result);
  return state.phase === "upgrade" ? game.upgrade(state, state.specialty) : state;
}

function ferryEncounter() {
  return finishTurn(finishTurn(game.create("rigger", 2)));
}

test("published 1.0 checkpoints retain their complete state and original rules", () => {
  for (const save of Object.values(legacy.saves)) {
    let state = roundTrip(save);
    if (state.phase === "won" || state.phase === "lost") continue;
    while (state.phase !== "won") {
      if (state.phase === "result") state = game.advance(state);
      else if (state.phase === "upgrade") state = game.upgrade(state, state.specialty);
      else state = game.resolve(state, state.specialty, state.focus > 0, sameFace(6));
      assert.notEqual(state.phase, "lost");
      assert.equal(state.version, 1);
    }
    assert.equal(state.last.target, 14);
  }
});

test("a pending ferry roll can be resumed and settled exactly once in either direction", () => {
  const before = ferryEncounter();
  const pending = roundTrip(game.roll(before, "pilot", faces(4, 5)));
  assert.equal(pending.phase, "rescue");
  assert.deepEqual(pending.pending, { choiceId: "pilot", dice: [4, 5], surges: [] });
  assert.equal(pending.last, null);
  for (const key of ["hull", "supplies", "focus", "log"]) assert.deepEqual(pending[key], before[key]);
  assert.throws(() => game.roll(pending, "pilot", noDraw));
  assert.throws(() => game.advance(pending));
  const hit = roundTrip(game.rescue(pending, true, faces(2)));
  assert.equal(hit.last.total, 11);
  assert.equal(hit.last.success, true);
  assert.equal(hit.last.focusSpent, 1);
  assert.equal(hit.last.decision, "spend");
  assert.deepEqual(hit.last.bonus, [2]);
  assert.equal(hit.supplies, Math.min(before.maxSupplies, before.supplies + 1));
  const miss = roundTrip(game.rescue(pending, false, noDraw));
  assert.equal(miss.last.success, false);
  assert.equal(miss.last.decision, "accept");
  assert.equal(miss.focus, before.focus);
  assert.equal(miss.hull, before.hull - 2);
  for (const result of [hit, miss]) {
    assert.equal(result.pending, null);
    assert.equal(result.log.length, before.log.length + 1);
    assert.throws(() => game.rescue(result, true, noDraw));
    const crossing = roundTrip(game.advance(result));
    assert.equal(crossing.phase, "upgrade");
    const after = roundTrip(game.upgrade(crossing, "rigger"));
    assert.equal(after.focus, Math.min(2, result.focus + 1));
    let station = after;
    while (game.encounter(station).id !== "broadcast") station = finishTurn(station);
    assert.equal(game.preview(roundTrip(station), "rigger").target, result.last.success ? 16 : 17);
  }
});

test("all ferry histories match the engine, model and actual iris and relay resolutions", () => {
  // Iris and finale targets are always ordered Pilot, Rigger, Listener.
  const cases = [
    { ferry: "pilot", hit: true, tag: "sketch", iris: [10,12,10], relay: [17,16,17] },
    { ferry: "rigger", hit: true, tag: "bridge", iris: [13,12,8], relay: [17,17,16] },
    { ferry: "listener", hit: true, tag: "lamps", iris: [13,12,8], relay: [16,17,17] },
    { ferry: "pilot", hit: false, tag: "crack", iris: [15,12,10], relay: [17,17,17] },
    { ferry: "pilot", hit: false, repair: "hit", tag: "", iris: [13,12,10], relay: [17,17,17] },
    { ferry: "pilot", hit: false, repair: "miss", tag: "crack", iris: [15,12,10], relay: [17,17,17] },
    { ferry: "rigger", hit: false, tag: "", iris: [13,12,10], relay: [17,17,17] },
    { ferry: "listener", hit: false, tag: "", iris: [13,12,10], relay: [17,17,17] }
  ];
  for (const route of cases) {
    let state = ferryEncounter();
    const ferryTag = model.nextFerry(game.encounter(state), route.ferry, route.hit, "");
    state = finishTurn(state, route.ferry, route.hit);
    state = finishTurn(state);
    const workshopSkill = route.repair ? "rigger" : "listener";
    const tag = model.nextFerry(game.encounter(state), workshopSkill, route.repair !== "miss", ferryTag);
    assert.equal(tag, route.tag);
    state = finishTurn(state, workshopSkill, route.repair !== "miss");
    state = finishTurn(state);
    const iris = roundTrip(state);
    assert.equal(game.encounter(iris).id, "iris");
    const relay = roundTrip(finishTurn(finishTurn(iris, "pilot", false)));
    assert.equal(game.encounter(relay).id, "broadcast");
    for (const [where, targets] of [[iris, route.iris], [relay, route.relay]]) {
      const scene = game.encounter(where);
      for (const [index, skill] of skills.entries()) {
        const choice = scene.choices.find(c => c.id === skill);
        const preview = game.preview(where, skill);
        const base = scene.id === "broadcast" ? 17 : choice.target;
        assert.equal(preview.pool, where.skills[skill]);
        assert.equal(preview.baseTarget, base);
        assert.equal(preview.target, targets[index]);
        assert.equal(model.targetFor(scene, choice, tag), targets[index]);
        if (base !== preview.target || (route.repair === "hit" && scene.id === "iris" && skill === "pilot")) {
          assert.ok(preview.reason, "An altered target or repaired collar needs a visible cause");
        }
        const result = roundTrip(game.roll(where, skill, sameFace(6)));
        assert.equal(result.last.target, preview.target);
        assert.equal(result.last.baseTarget, preview.baseTarget);
        assert.equal(result.last.reason, preview.reason);
        assert.equal(result.last.decision, "none");
        if (scene.id === "broadcast") assert.equal(roundTrip(game.advance(result)).phase, "won");
      }
    }
  }
});

test("ordinary two-die checks and post-roll rescue agree with exhaustive face enumeration", () => {
  const state = game.create("listener", 2);
  const empirical = [];
  // Every sequence is equiprobable. Unused reserved rerolls are marginalized.
  for (let signal = 1; signal <= 6; signal++) {
    for (let ordinary = 1; ordinary <= 6; ordinary++) {
      for (let first = 1; first <= 6; first++) {
        for (let second = 1; second <= 6; second++) {
          const rolled = game.roll(state, "rigger", faces(signal, ordinary, first, second));
          const result = rolled.phase === "rescue" ? game.rescue(rolled, false, noDraw) : rolled;
          empirical[result.last.total] = (empirical[result.last.total] || 0) + 1 / 1296;
        }
      }
    }
  }
  const expected = poolDistribution(2);
  for (let sum = 0; sum < Math.max(expected.length, empirical.length); sum++) {
    assert.ok(Math.abs((empirical[sum] || 0) - (expected[sum] || 0)) < 1e-10);
  }
  assert.ok(Math.abs(passChance(poolDistribution(6), 14) - 0.9645454675) < 1e-9);

  const target = game.preview(state, "rigger").target;
  for (let base = 2; base < target; base++) {
    const ordinary = Math.min(6, base - 1);
    const pending = game.roll(state, "rigger", faces(base - ordinary, ordinary));
    assert.equal(pending.phase, "rescue");
    let successes = 0;
    for (let first = 1; first <= 6; first++) {
      for (let second = 1; second <= 6; second++) {
        for (let third = 1; third <= 6; third++) {
          const result = game.rescue(pending, true, faces(first, second, third));
          const bonus = first !== 6 ? [first] : second !== 6 ? [6, second] : [6, 6, third];
          assert.deepEqual(result.last.bonus, bonus);
          assert.equal(result.last.total, bonus.reduce((sum, value) => sum + value, base));
          successes += Number(result.last.success);
        }
      }
    }
    assert.ok(Math.abs(successes / 216 - model.rescueChance(target - base)) < 1e-10);
  }
});

test("no-Focus misses settle immediately and both failure routes remain resumable", () => {
  let state = game.create("pilot", 2);
  for (const choice of ["pilot", "pilot"]) {
    const pending = game.roll(state, choice, sameFace(1));
    state = nextScene(roundTrip(game.rescue(pending, true, faces(1))));
  }
  assert.equal(state.focus, 0);
  const ferry = roundTrip(game.roll(state, "pilot", sameFace(1)));
  assert.equal(ferry.phase, "result");
  assert.equal(ferry.last.decision, "none");
  assert.equal(ferry.focus, 0);
  assert.equal(ferry.hull, 1);
  const littleHull = finishTurn(nextScene(ferry), "rigger", false);
  assert.equal(littleHull.phase, "lost");
  assert.equal(roundTrip(littleHull).hull, 0);
  const lethal = nextScene(ferry);
  const savingRoll = game.roll(lethal, "rigger", faces(3, 5));
  assert.equal(savingRoll.hull, 1);
  const repaired = roundTrip(game.rescue(savingRoll, true, faces(1)));
  assert.equal(repaired.last.success, true);
  assert.equal(repaired.hull, 1);

  state = game.create("listener", 2);
  while (game.encounter(state).id !== "broadcast") state = finishTurn(state, "listener");
  const finalMiss = roundTrip(game.rescue(game.roll(state, "listener", sameFace(1)), true, faces(1)));
  assert.equal(finalMiss.last.success, false);
  assert.ok(roundTrip(game.advance(finalMiss)).hull > 0);
  assert.equal(game.advance(finalMiss).phase, "lost");
});

test("v2 replay rebuilds display data and rejects impossible rolls, decisions and phases", () => {
  const start = game.create("listener", 2);
  const pending = game.roll(start, "rigger", faces(3, 4));
  const result = game.rescue(pending, true, faces(6, 6, 1));
  const editEntry = patch => ({ ...result, log: [{ ...result.log[0], ...patch }] });
  for (const invalid of [
    { ...pending, phase: "encounter" }, { ...pending, phase: "result" },
    { ...pending, pending: { ...pending.pending, dice: [5,5] } },
    { ...pending, pending: { ...pending.pending, surges: [2] } },
    { ...pending, pending: { ...pending.pending, dice: [6,1], surges: [] } },
    { ...pending, pending: { ...pending.pending, choiceId: "missing" } },
    { ...pending, sector: 1 }, { ...pending, upgrades: ["pilot"] },
    { ...result, pending: pending.pending },
    editEntry({ decision: "none", bonus: [] }), editEntry({ decision: "accept", bonus: [3] }),
    editEntry({ decision: "extra" }), editEntry({ decision: undefined }), editEntry({ dice: [5,5] }),
    editEntry({ bonus: [] }), editEntry({ bonus: [6] }), editEntry({ bonus: [6,6] }),
    editEntry({ bonus: [3,2] }), editEntry({ bonus: [6,6,6,1] }), editEntry({ bonus: [6,9] })
  ]) assert.equal(game.restore(invalid), null);
  const forged = editEntry({ target: 1, focusSpent: 0, text: "wrong", total: 0, success: false, reason: "wrong" });
  assert.deepEqual(game.restore({ ...forged, hull: 99, last: {} }), result);
  assert.throws(() => game.resolve(start, "pilot"));
  assert.throws(() => game.roll(game.create("pilot", 1), "pilot"));
  assert.throws(() => game.rescue(start, true, noDraw));
});
