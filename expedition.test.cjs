"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");
const game = require("./game.js");
const saveSlots = require("./save-slots.js");
const flightRecord = require("./flight-record.js");
const legacy = require("./test/fixtures/campaign-v1.json");
const current = require("./test/fixtures/campaign-v2.json");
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

// The expected states were captured from the engine at the recorded revision.
// Never regenerate them from the engine under test. A deliberate copy change
// belongs in this table, which leaves every die, target and resource fixed.
const emptied = " That empties the hold, and the hull takes the rest.";
const empty = " The hold is empty, so the hull takes the strain.";
const shortLull = { scene: "The Pressure Line", text: "The first lull is too short. By the second, " +
  "the heat exchangers have used two cells." + empty };
const revisedText = {
  couplingMissWith1Supplies: { scene: "The Paper Forecast", text: "The adapter burns out. You copy half the times " +
    "onto the last roll in the hold, then scratch the others into a strip of hull lining." },
  couplingMissWith0Supplies: { scene: "The Paper Forecast", text: "The adapter burns out. With no paper in the hold, " +
    "you unbolt two strips of hull lining and scratch the times into the metal." },
  lethalPending: shortLull,
  lostHull: shortLull
};

function applyCommand(state, [action, value, dice = []]) {
  if (action === "advance") return game.advance(state);
  if (action === "upgrade") return game.upgrade(state, value);
  return game[action](state, value, dice.length ? faces(...dice) : noDraw);
}

function withRevisedText(state, name) {
  const revised = structuredClone(state), change = revisedText[name];
  for (const entry of [revised.last, ...revised.log]) {
    if (change && entry?.encounterName === change.scene && !entry.success) entry.text = change.text;
  }
  return revised;
}

test("frozen v2 saves replay to the same state and take the same next step", () => {
  assert.equal(current.revision, "ecc6675033a7260999bc8caeea44149b4388d452");
  assert.equal(Object.keys(current.cases).length, 18);
  for (const [name, { state, next }] of Object.entries(current.cases)) {
    const restored = game.restore(structuredClone(state));
    assert.deepEqual(restored, withRevisedText(state, name), name);
    for (const { command, state: expected } of next) {
      assert.deepEqual(applyCommand(restored, command), withRevisedText(expected, name), `${name}: ${command}`);
    }
  }
});

test("a miss never spends supplies the hold does not have", () => {
  // Every approach whose supply cost can outrun a reachable hold, with the stock that is short.
  const short = { bowls: { listener: [0] }, tender: { rigger: [0], listener: [0] }, front: { listener: [0, 1] },
    lock: { rigger: [1] }, iris: { rigger: [0, 1], listener: [0, 1] }, ledger: { listener: [0], rigger: [0, 1] } };
  for (const [sector, { encounters }] of game.sectors.entries()) for (const [node, scene] of encounters.entries()) {
    for (const choice of scene.choices) for (const supplies of [0, 1, 2]) {
      const at = { ...game.create("pilot", 2), sector, node, supplies, focus: 0 };
      const miss = game.roll(at, choice.id, sameFace(1)).last;
      const where = `${scene.id}/${choice.id} with ${supplies}`;
      assert.equal(miss.success, false);
      const shortfall = Math.max(0, -(supplies + choice.miss.supplies));
      assert.equal(miss.hullDelta, choice.miss.hull - shortfall, where);
      if (!shortfall) assert.equal(miss.text, choice.miss.text, where);
      else {
        if (scene.id === "ledger" && choice.id === "rigger") assert.match(miss.text, /hull lining/, where);
        else assert.equal(miss.text, choice.miss.text + (supplies ? emptied : empty), where);
      }
      if (short[scene.id]?.[choice.id]?.includes(supplies)) assert.ok(shortfall, where);
      // Legacy expeditions keep the words they were written with.
      const legacy = game.resolve({ ...at, version: 1 }, choice.id, false, sameFace(1)).last;
      assert.equal(legacy.text, choice.miss.text, where);
    }
  }
});

test("a changed target cannot reinterpret a frozen pending roll", () => {
  const { state } = current.cases.pendingOneShort;
  const choice = game.encounter(state).choices.find(item => item.id === state.pending.choiceId);
  const target = choice.target;
  try {
    choice.target = target - 1;
    assert.equal(game.restore(structuredClone(state)), null);
  } finally { choice.target = target; }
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

test("approach cards show only the room left for rewards and split unpaid supply costs", () => {
  const start = game.create("rigger", 2);
  const coils = finishTurn(start);
  const wind = game.preview(coils, "rigger");
  assert.equal(wind.hit.suppliesDelta, 1);
  assert.match(wind.stakes, /\+1 supply\b/);
  const ferry = finishTurn(coils);
  assert.equal(ferry.supplies, wind.hit.supplies);
  assert.equal(ferry.log.at(-1).suppliesDelta, wind.hit.suppliesDelta);
  assert.match(game.preview(ferry, "pilot").stakes, /sketch \(hold full\)/);
  assert.match(game.preview(ferry, "rigger").stakes, /receiver \(hull full\)/);

  const low = finishTurn(finishTurn(start, "rigger", false), "listener", false);
  const bridge = game.preview(low, "rigger");
  assert.deepEqual(bridge.miss, { hull: 5, supplies: 0, hullDelta: -1, suppliesDelta: -1,
    shortfall: 1, wrecked: false });
  assert.match(bridge.stakes, /costs 1 supply and 1 hull/);
  assert.equal(bridge.endsOnMiss, false);
  assert.equal(bridge.acceptDetail, "Lose 1 supply and 1 hull. Keep your Focus.");
  const missed = roundTrip(finishTurn(low, "rigger", false));
  assert.equal(missed.hull, bridge.miss.hull);
  assert.equal(missed.supplies, bridge.miss.supplies);
});

test("a lethal miss says that supplies are gone only when they are", () => {
  let state = game.create("rigger", 2);
  for (const [skill, passes] of [["listener", false], ["pilot", false], ["pilot", false], ["rigger", false], ["rigger", true]])
    state = finishTurn(state, skill, passes);
  assert.equal(game.encounter(state).id, "front");
  const warning = supplies => game.preview({ ...state, hull: 1, supplies }, "listener").acceptDetail;
  assert.equal(warning(0), "Accepting this miss wrecks the skiff. No supplies remain.");
  assert.equal(warning(1), "Accepting this miss wrecks the skiff. Your supplies cannot cover the cost.");
  assert.equal(warning(2), "Lose 2 supplies. Keep your Focus.");
});

test("a pending Pressure Line miss warns of a wreck before and after reload", () => {
  let state = game.create("pilot", 2);
  for (const skill of ["rigger", "pilot", "rigger", "pilot", "pilot"]) {
    state = finishTurn(state, skill, false);
  }
  assert.equal(game.encounter(state).id, "front");
  assert.deepEqual([state.hull, state.supplies, state.focus], [1, 0, 2]);
  const check = game.preview(state, "listener");
  assert.match(check.stakes, /costs 1 hull\. A miss wrecks the skiff/);
  assert.deepEqual(check.miss, { hull: 0, supplies: 0, hullDelta: -1, suppliesDelta: 0,
    shortfall: 2, wrecked: true });
  assert.equal(check.endsOnMiss, true);
  assert.equal(check.acceptDetail, "Accepting this miss wrecks the skiff. No supplies remain.");
  const pending = roundTrip(game.roll(state, "listener", sameFace(1)));
  assert.deepEqual(game.preview(pending, pending.pending.choiceId), check);
  assert.deepEqual(pending.pending, { choiceId: "listener", dice: [1, 1], surges: [] });
  assert.equal(pending.log.length, 5);
  const accepted = roundTrip(game.rescue(pending, false, noDraw));
  assert.equal(accepted.last.hullDelta, check.miss.hullDelta);
  assert.equal(accepted.last.suppliesDelta, check.miss.suppliesDelta);
  assert.equal(game.advance(accepted).phase, "lost");
  const saved = roundTrip(game.rescue(pending, true, faces(6, 2)));
  assert.equal(saved.hull, 1);
  assert.equal(saved.log.length, 6);
  assert.equal(game.advance(saved).phase, "upgrade");
  assert.equal("acceptDetail" in saved.last, false);
  assert.equal("miss" in saved.last, false);
});

function openConsole(first) {
  const slot = "fallow-signal.campaign.v" + first.version;
  const writes = [];
  const localStorage = {
    getItem(key) { return key === slot ? writes.at(-1) ?? JSON.stringify(first) : null; },
    setItem(key, bytes) { assert.equal(key, slot); writes.push(bytes); }
  };
  // Drive the real delegated click listener and inspect the same adapter the headset receives.
  const onClick = [];
  let cockpitView;
  const screen = { querySelector() { return null; }, focus() {}, addEventListener() {},
    setAttribute() {}, removeAttribute() {} };
  const document = {
    querySelector(id) { return id === "#screen" ? screen : { lastElementChild: {}, setAttribute() {}, addEventListener() {} }; },
    querySelectorAll() { return []; },
    addEventListener(type, listener) { if (type === "click") onClick.push(listener); }
  };
  const window = {
    FallowGame: game, SaveSlots: saveSlots, FlightRecord: flightRecord, localStorage,
    addEventListener() {}, scrollTo() {}, isSecureContext: true,
    FallowVR: { supported: () => true, enter(adapter) { cockpitView = adapter.view; } }
  };
  runInNewContext(readFileSync(join(__dirname, "app.js"), "utf8"), {
    window, document, localStorage, performance, location: { protocol: "file:" }, navigator: { xr: {} }, setTimeout(fn) { fn(); }, clearTimeout() {}
  });
  // A decision settles after the save check. Without IndexedDB that is a microtask.
  const click = act => {
    const event = { detail: 0, preventDefault() {}, target: { closest: () => ({ dataset: { act } }) } };
    for (const listener of onClick) listener(event);
    return new Promise(resolve => setImmediate(resolve));
  };
  return { screen, writes, click, cockpit() { click("vr"); return cockpitView(); } };
}

test("opening the desktop flight log shows the first pending roll without settling it", async () => {
  const first = game.roll(game.create("pilot", 2), "pilot", faces(1, 3, 2));
  const { screen, writes, click } = openConsole(first);
  click("log");
  assert.match(screen.innerHTML, /Focus decision pending/);
  assert.match(screen.innerHTML, /Catch its orbit/);
  assert.match(screen.innerHTML, /<b>6<\/b> \/ target 8/);
  assert.doesNotMatch(screen.innerHTML, /Awaiting first roll|Failed|Passed/);
  click("deck");
  assert.equal(writes.length, 0);
  await click("rescue-accept");
  click("log");
  assert.equal(writes.length, 1);
  assert.deepEqual(JSON.parse(writes[0]), game.rescue(first, false, noDraw));
  assert.equal(screen.innerHTML.match(/<details /g).length, 1);
  assert.match(screen.innerHTML, /Failed/);
  assert.doesNotMatch(screen.innerHTML, /Focus decision pending/);
});

function trainingDetails(crossing) {
  const { screen, writes, cockpit } = openConsole(crossing);
  const { actions } = cockpit();
  assert.equal(writes.length, 0);
  assert.equal(actions.length, 3);
  return Object.fromEntries(actions.map(({ id, detail }) => {
    const skill = id.slice("train-".length);
    const trained = game.upgrade(crossing, skill);
    assert.ok(detail.startsWith(`${crossing.skills[skill]} dice → ${trained.skills[skill]} dice.`));
    // The odds use the displayed target and today's log, before and after this one die.
    const [text, target, before, after] = detail.match(/Final target (?:17 → )?(\d+)\..*Chance (\S+?%) → (\S+?%) before Focus\.$/);
    const chance = pool => Math.round(100 * passChance(poolDistribution(pool), Number(target))) + "%";
    assert.deepEqual([before, after], [chance(crossing.skills[skill]), chance(trained.skills[skill])], text);
    assert.ok(screen.innerHTML.replaceAll("&#39;", "'").includes(detail), "Desktop and cockpit training forecasts must agree");
    return [skill, detail];
  }));
}

test("both crossings show projected dice and the earned iris and final targets on the right skills", () => {
  for (const [ferry, iris, irisChange, final] of [
    ["pilot", "pilot", "13 → 10", "rigger"],
    ["rigger", "listener", "10 → 8", "listener"],
    ["listener", "listener", "10 → 8", "pilot"]
  ]) {
    const first = game.advance(game.roll(ferryEncounter(), ferry, sameFace(6)));
    const front = finishTurn(finishTurn(game.upgrade(first, "rigger")));
    const second = game.advance(game.roll(front, "rigger", sameFace(6)));
    for (const crossing of [first, second]) {
      const details = trainingDetails(crossing);
      assert.ok(details[iris].includes("Iris target " + irisChange));
      assert.match(details[final], /Final target 17 → 16\. The ferry/);
      for (const other of skills.filter(skill => skill !== final)) assert.match(details[other], /Final target 17\. Chance/);
    }
  }
});

test("training reflects collar damage and repair while legacy runs retain the original final target", () => {
  const first = game.advance(game.rescue(game.roll(ferryEncounter(), "pilot", sameFace(1)), false, noDraw));
  assert.match(trainingDetails(first).pilot, /Iris target 13 → 15\. The cracked collar.*repair it at the workshop/);
  const tender = finishTurn(game.upgrade(first, "pilot"));
  for (const repair of [false, true]) {
    const front = finishTurn(tender, "rigger", repair);
    const second = game.advance(game.roll(front, "pilot", sameFace(6)));
    const { pilot } = trainingDetails(second);
    assert.match(pilot, repair ? /Iris target 13\. Collar repaired/ : /Iris target 13 → 15\. The cracked collar/);
    assert.doesNotMatch(pilot, /repair it at the workshop/);
  }
  for (const text of Object.values(trainingDetails(legacy.saves.beforeTraining))) {
    assert.match(text, /Iris target \d+\. Final target 14\. Chance/);
  }
});

test("only a cracked docking collar turns the spare plate into a collar repair", () => {
  for (const ferry of skills) for (const passed of [false, true]) {
    const check = game.roll(ferryEncounter(), ferry, sameFace(passed ? 6 : 1));
    const settled = check.phase === "rescue" ? game.rescue(check, false, noDraw) : check;
    const tender = finishTurn(game.upgrade(game.advance(settled), "pilot"));
    assert.equal(game.encounter(tender).id, "tender");
    for (const skill of skills) {
      const repairs = skill === "rigger" && ferry === "pilot" && !passed;
      assert.equal(/docking collar/.test(game.preview(tender, skill).stakes), repairs, [ferry, passed, skill].join(" "));
    }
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
  assert.equal(game.preview(lethal, "rigger").acceptDetail, "Accepting this miss wrecks the skiff.");
  const savingRoll = game.roll(lethal, "rigger", faces(3, 5));
  assert.equal(savingRoll.hull, 1);
  const repaired = roundTrip(game.rescue(savingRoll, true, faces(1)));
  assert.equal(repaired.last.success, true);
  assert.equal(repaired.hull, 1);

  state = game.create("listener", 2);
  while (game.encounter(state).id !== "broadcast") state = finishTurn(state, "listener");
  for (const skill of skills) {
    const check = game.preview(state, skill);
    assert.equal(check.miss.wrecked, false);
    assert.equal(check.endsOnMiss, true);
    assert.equal(check.acceptDetail, "Accepting ends the expedition.");
    assert.match(check.stakes, /A miss ends the expedition/);
    const accepted = game.rescue(roundTrip(game.roll(state, skill, sameFace(1))), false, noDraw);
    assert.equal(game.advance(accepted).phase, "lost");
  }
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
    { ...pending, pending: { ...pending.pending, decision: "accept" } },
    { ...pending, pending: { ...pending.pending, bonus: [] } }, { ...pending, pending: null },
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
  const passed = game.roll(start, "listener", sameFace(6));
  assert.equal(game.restore({ ...passed, log: [{ ...passed.log[0], bonus: [3] }] }), null);
  assert.equal(game.restore({ ...passed, log: [{ ...passed.log[0], decision: "spend" }] }), null);
  assert.throws(() => game.roll(game.create("pilot", 1), "pilot"), /Choose an approach/);
  assert.throws(() => game.roll(pending, "pilot", noDraw), /Choose an approach/);
  assert.throws(() => game.rescue({ ...pending, focus: 0 }, true, noDraw), /no check to rescue/);
  assert.throws(() => game.rescue(start, true, noDraw));
});
