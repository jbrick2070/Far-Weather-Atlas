"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const shipping = require("../game.js");
const model = require("../tools/balance/candidate-model.cjs");
const { solver } = require("../tools/balance/experiments.cjs");
const { sources } = require("./forecast.cjs");
const skills = ["pilot", "rigger", "listener"];

function load(benefit) {
  const window = {}, text = sources(benefit);
  for (const file of ["game.js", "flight-record.js"]) new Function("window", "module", text[file])(window, undefined);
  return { game: window.FallowGame, record: window.FlightRecord, text };
}

// Fly to the final check. picks holds each check's skill, decision and die value.
function fly(game, benefit, role, training, ledger) {
  let run = game.create(role, benefit);
  for (let turn = 0; turn < 8; turn++) {
    const [skill, value, spend] = turn === 7 ? ledger : [role, .95];
    run = game.roll(run, skill, () => value);
    if (run.phase === "rescue") run = game.rescue(run, spend, () => .95);
    run = game.advance(run);
    if (run.phase === "upgrade") run = game.upgrade(run, training[run.upgrades.length]);
  }
  return run;
}

for (const benefit of [3, 4]) {
  const { game, record, text } = load(benefit);

  test(`a ${benefit}-point forecast helps only another trained skill, and only after a pass`, () => {
    for (const role of skills) for (const first of skills) for (const second of skills) for (const reader of skills)
      for (const [value, spend, passed] of [[.95, false, true], [0, false, false], [.4, true, true]]) {
        const run = fly(game, benefit, role, [first, second], [reader, value, spend]);
        assert.equal(run.log[7].success, passed);
        const plain = { ...run, log: run.log.slice(0, 7) };
        for (const skill of skills) {
          const trained = [first, second].includes(skill) && [first, second].includes(reader);
          const helped = passed && trained && skill !== reader;
          const check = game.preview(run, skill), usual = game.preview(plain, skill);
          assert.equal(check.target, usual.target - (helped ? benefit : 0));
          assert.equal(check.reason.includes("forecast"), helped);
        }
        const fact = record.entries(run).find(entry => entry.turn === 7).facts.join(" ");
        assert.equal(fact.includes(`takes ${benefit} off`), passed && first !== second && [first, second].includes(reader));
        assert.doesNotMatch(record.entries(run).find(entry => entry.turn === 2).facts.join(" "), new RegExp(`17 → ${17 - benefit}\\b`));
      }
  });

  test(`a ${benefit}-point save replays under its own rules and never under the shipping rules`, () => {
    for (const role of skills) for (const first of skills) for (const second of skills) for (const value of [0, .4, .95]) {
      let run = fly(game, benefit, role, [first, second], [first, value, true]);
      for (const choice of [second, first]) {
        const pending = game.roll(run, choice, () => .4);
        const stops = [run, pending];
        if (pending.phase === "rescue") stops.push(game.rescue(pending, true, () => .6), game.rescue(pending, false));
        for (const stop of stops) {
          const saved = JSON.parse(JSON.stringify(stop));
          assert.deepEqual(game.restore(saved), stop);
          assert.equal(shipping.restore(saved), null);
        }
      }
    }
    assert.equal(game.restore(JSON.parse(JSON.stringify(shipping.create("pilot", 2)))), null);
    assert.equal(game.restore(JSON.parse(JSON.stringify(shipping.create("pilot")))), null);
  });

  test(`the ${benefit}-point prototype has the win rates that the experiment measured`, () => {
    const role = benefit === 3 ? "rigger" : "listener";
    const played = solver(role, { engine: game, version: benefit, training: "split" }).value();
    assert.ok(Math.abs(played - model.campaign(role, { forecast: benefit, training: "split" })) < 1e-12);
  });

  test(`the ${benefit}-point prototype never names a real save`, () => {
    for (const [file, content] of Object.entries(text)) if (file !== "index.html")
      assert.doesNotMatch(content, /restore: game\.restore,\s*visit|"fallow-signal\.sound|"far-weather-atlas\.music|indexedDB\)/, file);
  });
}

test("the prototype refuses any other benefit", () => assert.throws(() => sources(2), RangeError));
