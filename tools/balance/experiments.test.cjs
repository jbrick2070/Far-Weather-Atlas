"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const model = require("./candidate-model.cjs");
const { solver, preferred, published } = require("./experiments.cjs");
const roles = ["pilot", "rigger", "listener"];

test("the split-training table matches the published experiment and leaves the default alone", () => {
  for (const [forecast, rates] of Object.entries(published)) roles.forEach((role, i) => {
    const split = model.campaign(role, { forecast: Number(forecast), training: "split" });
    assert.ok(Math.abs(split - rates[i]) <= .0001, `${role} at ${forecast}: ${split}`);
  });
  for (const role of roles) assert.equal(model.campaign(role, { forecast: 0, training: "any" }), model.campaign(role));
  assert.throws(() => model.campaign("pilot", { training: "both" }), RangeError);
});

test("a solver that steps the engine agrees with the independent model", () => {
  for (const options of [{}, { forecast: 4, training: "split" }])
    assert.ok(Math.abs(solver("rigger", options).value() - model.campaign("rigger", options)) < 1e-12);
});

test("good play carries all of its probability to both crossings that it survives", () => {
  const crossings = solver("pilot", { forecast: 3 }).goodPlay();
  for (const sector of [0, 1]) {
    const here = crossings.filter(state => state.run.sector === sector);
    const weight = here.reduce((sum, state) => sum + state.weight, 0);
    assert.ok(weight > .99 && weight <= 1 + 1e-12, String(weight));
    assert.ok(here.every(state => preferred(state).skill === "pilot"));
  }
});
