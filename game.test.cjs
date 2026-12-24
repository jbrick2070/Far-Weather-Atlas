const test = require("node:test");
const assert = require("node:assert/strict");
const game = require("./game.js");

const sameFace = face => () => (face - 0.5) / 6;

function checkSave(state) {
  assert.deepEqual(game.restore(JSON.parse(JSON.stringify(state))), state);
  return state;
}

function next(state, skill, face = 6) {
  return game.advance(game.resolve(state, skill, false, sameFace(face)));
}

test("specialties establish distinct starting pools and focus adds one die", () => {
  for (const specialty of game.specialties) {
    const state = game.create(specialty.id);
    checkSave(state);
    for (const skill of game.specialties) {
      assert.equal(game.pool(state, skill.id), skill.id === specialty.id ? 3 : 2);
      assert.equal(game.pool(state, skill.id, true), game.pool(state, skill.id) + 1);
    }
  }
});

test("the surge die alone adds bonus dice, equality succeeds, and focus is consumed once", () => {
  const initial = game.create("pilot");
  const faces = [6, 1, 1, 1, 6, 5];
  const result = game.resolve(initial, "pilot", true, () => (faces.shift() - 0.5) / 6);
  assert.deepEqual(result.last.dice, [6, 1, 1, 1]);
  assert.deepEqual(result.last.surges, [6, 5]);
  assert.equal(result.last.total, 20);
  assert.equal(result.focus, 1);
  assert.equal(initial.focus, 2);
  assert.equal(initial.phase, "encounter");
  assert.equal(initial.log.length, 0);
  const ordinary = [1, 6, 1];
  const exact = game.resolve(initial, "pilot", false, () => (ordinary.shift() - 0.5) / 6);
  assert.deepEqual(exact.last.surges, []);
  assert.equal(exact.last.total, exact.last.target);
  assert.equal(exact.last.success, true);
  checkSave(result);
  assert.throws(() => game.resolve(result, "pilot"));
});

test("supplies cannot go negative and their unmet cost falls on hull", () => {
  let state = game.create("pilot");
  state = next(state, "listener", 1);
  state = next(state, "listener", 1);
  assert.equal(state.supplies, 1);
  const result = game.resolve(state, "rigger", false, sameFace(1));
  assert.equal(result.last.success, false);
  assert.equal(result.supplies, 0);
  assert.equal(result.last.suppliesDelta, -1);
  assert.equal(result.last.hullDelta, -1);
  checkSave(result);
});

test("every phase survives JSON storage and all three final approaches can win", () => {
  const endings = new Set();
  for (const specialty of game.specialties) {
    let state = checkSave(game.create(specialty.id));
    while (state.phase === "encounter") {
      const focused = state.focus > 0;
      state = checkSave(game.resolve(state, specialty.id, focused, sameFace(6)));
      assert.ok(state.last.success);
      assert.ok(state.hull <= state.maxHull);
      assert.ok(state.supplies <= state.maxSupplies);
      state = checkSave(game.advance(state));
      if (state.phase === "upgrade") {
        const before = state;
        state = checkSave(game.upgrade(state, specialty.id));
        assert.equal(state.skills[specialty.id], before.skills[specialty.id] + 1);
        assert.equal(state.focus, Math.min(state.maxFocus, before.focus + 1));
      }
    }
    assert.equal(state.phase, "won");
    assert.equal(state.log.length, 9);
    assert.equal(state.upgrades.length, 2);
    endings.add(state.last.text);
  }
  assert.equal(endings.size, 3);
});

test("wreck and missed broadcast are independently reachable loss conditions", () => {
  let wreck = game.create("pilot");
  while (wreck.phase !== "lost") {
    if (wreck.phase === "upgrade") wreck = game.upgrade(wreck, "pilot");
    const scene = game.encounter(wreck);
    const costly = [...scene.choices].sort((a, b) => a.miss.hull - b.miss.hull)[0];
    wreck = next(wreck, costly.id, 1);
  }
  assert.equal(wreck.hull, 0);
  assert.ok(wreck.log.length < 9);
  checkSave(wreck);

  let late = game.create("listener");
  for (let n = 0; n < 9; n++) {
    late = next(late, "listener", n === 8 ? 1 : 6);
    if (late.phase === "upgrade") late = game.upgrade(late, "listener");
  }
  assert.equal(late.phase, "lost");
  assert.ok(late.hull > 0);
  assert.equal(late.log.length, 9);
  checkSave(late);
});

test("invalid commands and inconsistent save histories cannot advance a run", () => {
  const start = game.create("listener");
  assert.throws(() => game.create("other"));
  assert.throws(() => game.advance(start));
  assert.throws(() => game.upgrade(start, "pilot"));
  assert.throws(() => game.resolve(start, "other"));
  for (const value of [-.01, 1, NaN]) assert.throws(() => game.resolve(start, "pilot", false, () => value), /Random value/);
  assert.equal(game.resolve(start, "pilot", undefined, sameFace(4)).last.focusSpent, 0);
  assert.deepEqual(game.resolve(start, "pilot", false, () => 0).last.dice, [1, 1], "Zero is a legal random value");
  assert.equal(game.pool({ ...start, focus: 0 }, "pilot", true), 2);
  const first = game.resolve(start, "pilot", true, sameFace(6));
  const second = game.resolve(game.advance(first), "pilot", true, sameFace(4));
  assert.throws(() => game.resolve(game.advance(second), "pilot", true));
  for (const edited of [null, {}, { ...first, version: 2 }, { ...first, version: 3 }, { ...first, phase: "won" },
    { ...first, specialty: "cook" }, { ...first, log: {} }, { ...first, upgrades: {} },
    { ...first, log: Array(10).fill(first.last) }, { ...first, upgrades: ["pilot", "pilot", "pilot"] },
    { ...first, log: [{ ...first.last, dice: [6, 2.5, 6] }] },
    { ...first, node: 2 }, { ...first, upgrades: ["pilot"] },
    { ...first, log: [{ ...first.last, surges: [] }] },
    { ...first, log: [{ ...first.last, dice: [0, 2, 2] }] }]) {
    assert.equal(game.restore(edited), null);
  }
  assert.deepEqual(game.restore({ ...first, hull: 99, last: { text: "tampered" } }), first);
});
