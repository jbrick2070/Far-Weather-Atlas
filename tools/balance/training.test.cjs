"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const model = require("./candidate-model.cjs");
const { solver } = require("./experiments.cjs");
const { solve, storm, rules, measure, marks, thumbs, odds } = require("./training.cjs");
const roles = ["pilot", "rigger", "listener"];
const find = name => rules.find(rule => rule[0] === name)[1];
const forecast = find("Storm forecast 60 / 40 / clear"), deep = find("Storm forecast 50 / 30 / 20 with crew help");
const near = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-10, `${label}: ${a} and ${b}`);

test("the current rules match both older models", () => {
  roles.forEach((role, start) => {
    near(solve(start, {}).value, model.campaign(role), role);
    near(solve(start, {}, { training: [start, start] }).value, model.campaign(role, { training: "specialize" }), role + " alone");
  });
});

test("a storm with no force changes nothing, and a closed relay never helps", () => {
  const plain = { finale: 16, ferry: 2 }, value = hit => solve(0, storm({ chances: [.6, .4, 0], hit })).value;
  near(value(0), solve(0, plain).value, "no force");
  assert.ok(value(99) <= value(8) && value(8) <= value(4));
  // Targets above 100 once shared a key with a larger pool in both solvers.
  assert.equal(odds(3, 115).rescued, 0);
  near(solve(0, storm({ chances: [.6, .4, 0], hit: 99 }), { training: [0, 0] }).value,
    solver("pilot", { rule: storm({ chances: [.6, .4, 0], hit: 99 }), training: "specialize" }).value(), "closed");
});

test("the forecast passes every mark except the one about rules of thumb", () => {
  const passed = rule => { const all = measure(rule); return Object.values(marks).map(mark => mark(all)); };
  assert.deepEqual(passed({}), [true, false, false, true, false, false]);
  assert.deepEqual(passed(forecast), [true, true, true, true, true, false]);
});

test("an approach that a rule bars counts the same as one that cannot pass", () => {
  const reader = find("Whoever reads the Paper Forecast cannot send. A pass takes 3 off, a miss adds 3");
  const hopeless = { next: reader.next, shift: (x, skill) => reader.shift(x) + (reader.barred(x, 8, skill) ? 99 : 0) };
  for (const start of [0, 1, 2]) for (const skill of [0, 1, 2]) {
    const forced = rule => solve(start, rule, { force: [8, skill] }).value;
    assert.ok(forced(reader) > .5);
    near(forced(reader), forced(hopeless), `${roles[start]} start, ${roles[skill]} sends`);
  }
});

test("good play in the older solver sees the storm before it trains", () => {
  const older = solver("rigger", { rule: forecast, training: "specialize" }), seen = older.goodPlay();
  for (const [sector, storms] of [[0, 6], [1, 3]]) {
    const here = seen.filter(({ run }) => run.sector === sector);
    near(here.reduce((sum, { weight, choices }) => sum + weight * Math.max(...choices.map(item => item.value)), 0), older.value(), `crossing ${sector + 1}`);
    for (const list of [here, older.reachable().filter(({ run }) => run.sector === sector)]) assert.equal(new Set(list.map(({ run }) => run.x)).size, storms);
  }
});

// The table in docs/review/TRAINING.md, for a Pilot that the ferry has helped to the mast.
test("the first crossing asks a Pilot for different training in different storms", () => {
  const seen = solve(0, forecast).crossings().filter(({ run }) => run.turn === 3 && run.aid === 1);
  const expected = { "0,1,2": [72, 80, 72], "0,2,1": [72, 86, 72], "1,0,2": [79, 78, 72], "2,0,1": [79, 86, 72], "1,2,0": [91, 78, 72], "2,1,0": [91, 80, 72] };
  for (const [order, wins] of Object.entries(expected)) {
    const [likely, possible] = order.split(",").map(Number);
    const here = seen.filter(({ run }) => forecast.risk(run.x, likely) === .6 && forecast.risk(run.x, possible) === .4);
    const total = here.reduce((sum, item) => sum + item.weight, 0);
    const mean = [0, 1, 2].map(skill => Math.round(100 * here.reduce((sum, item) => sum + item.weight * item.lessons[skill].value, 0) / total));
    assert.deepEqual(mean, wins, order);
  }
});

// A player who compares the final odds after both lessons plays the forecast alone
// perfectly. Crew help still to be earned is what such a player cannot see.
test("the chance on the screen misleads a third of first lessons", () => {
  for (const [name, least, most] of [["Storm forecast 60 / 40 / clear", 7, 10.5], ["50 / 30 / 20 with crew help, final target 18", 4, 6.5]]) {
    const rule = rules.find(entry => entry[0] === name)[1];
    let misled = 0, total = 0;
    for (const { run, weight, lessons } of solve(0, rule).crossings()) {
      if (run.turn !== 3) continue;
      const values = lessons.map(lesson => lesson.value), loss = 100 * (Math.max(...values) - values[thumbs["highest chance shown"](run, 0, rule)]);
      total += weight;
      if (loss < 1) continue;
      misled += weight;
      assert.ok(loss >= least && loss <= most, `${name} ${loss}`);
    }
    assert.ok(Math.abs(misled / total - 1 / 3) < .01, `${name} ${misled / total}`);
  }
});

test("adding up the odds solves the forecast alone but not the one with crew help", () => {
  const cost = (start, rule) => solve(start, rule).value - solve(start, rule, { training: thumbs["best finish after both lessons"] }).value;
  assert.ok(cost(1, forecast) < .0001);
  assert.ok(cost(1, deep) > .01);
});

test("play carries all of its probability to both crossings that it survives", () => {
  const seen = solve(1, forecast).crossings();
  for (const turn of [3, 6]) {
    const weight = seen.filter(item => item.run.turn === turn).reduce((sum, item) => sum + item.weight, 0);
    assert.ok(weight > .99 && weight <= 1 + 1e-12, String(weight));
  }
});
