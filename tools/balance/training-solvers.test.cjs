"use strict";

// The slow half of the training checks, in its own file so that both run at once.
const test = require("node:test");
const assert = require("node:assert/strict");
const model = require("./candidate-model.cjs");
const { solver } = require("./experiments.cjs");
const { solve, rules, thumbs } = require("./training.cjs");
const roles = ["pilot", "rigger", "listener"];
const find = name => rules.find(rule => rule[0] === name)[1];
const forecast = find("Storm forecast 60 / 40 / clear"), deep = find("Storm forecast 50 / 30 / 20 with crew help");
const near = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-10, `${label}: ${a} and ${b}`);

// training.cjs compares every rule with free training. This keeps to the starting
// skill, which visits far fewer states and still reaches each part of a rule.
test("a solver that steps the engine agrees on each kind of rule", () => {
  rules.slice(1, 11).forEach(([name, rule], i) => near(solve(i % 3, rule, { training: [i % 3, i % 3] }).value,
    solver(roles[i % 3], { rule, training: "specialize" }).value(), name));
});

// Written again from the rule's own words, with names in place of numbers. x reads
// "storm;passes", such as "rigger hit;pl".
test("a second reading of the storm and of crew help gives the same win rates", () => {
  const relays = ["pilot", "rigger", "listener"], chances = [.5, .3, .2];
  const orders = relays.flatMap(a => relays.filter(b => b !== a).map(b => [a, b, relays.find(c => c !== a && c !== b)]));
  const part = (x, i) => (String(x).split(";")[i] || "");
  const rule = { finale: 19, ferry: 0,
    next: (x, turn, skill, hit) => part(x, 0) + ";" + part(x, 1) + (hit && ["lock", "front", "ledger"].includes(model.scenes[turn].id) ? relays[skill][0] : ""),
    reveal: (turn, x) => turn === 3 ? orders.map(order => [1 / 6, order.join(">") + ";" + part(x, 1)])
      : part(x, 0).split(">").map((relay, i) => [chances[i], `${relay} hit;${part(x, 1)}`]),
    shift: (x, skill) => (part(x, 0) === relays[skill] + " hit" ? 7 : 0) - 2 * [...part(x, 1)].filter(letter => letter !== relays[skill][0]).length };
  near(solver("listener", { rule, training: "specialize" }).value(), solve(2, deep, { training: [2, 2] }).value, "with crew help");
  const alone = { finale: 16, ferry: 2, reveal: (turn, x) => rule.reveal(turn, x).map(([, seen], i) => [turn === 3 ? 1 / 6 : [.6, .4, 0][i], seen]),
    shift: (x, skill) => part(x, 0) === relays[skill] + " hit" ? 8 : 0 };
  near(solver("rigger", { rule: alone }).value(), solve(1, forecast).value, "the forecast alone");
});

// Every state in which a plain player can reach the first crossing, with the wins
// after each first lesson there. The second lesson follows the screen.
function firstLessons(start, rule) {
  const states = new Map(), follow = thumbs["highest chance shown"];
  for (const lesson of [0, 1, 2]) {
    const training = (run, ...rest) => run.turn === 3 ? lesson : follow(run, ...rest);
    for (const { run, weight, lessons } of solve(start, rule, { plain: true, training }).crossings()) {
      if (run.turn !== 3) continue;
      const key = [run.hull, run.supplies, run.focus, run.aid, run.x].join(), state = states.get(key) || { run, weight, wins: [] };
      state.wins[lesson] = lessons[0].value;
      states.set(key, state);
    }
  }
  return [...states.values()];
}

test("a plain player's first lesson depends on the storm, and much less with crew help", () => {
  // The Pilot in the two fixed flights of docs/review/PLAYTEST.md, part 3
  const crew = find("50 / 30 / 20 with crew help, final target 18");
  const fixed = rule => [1, 4].map(order => firstLessons(0, rule).find(({ run }) =>
    run.x % 16 === order && run.aid === 1 && run.hull === 6 && run.supplies === 5 && run.focus === 2).wins.map(win => Math.round(100 * win)));
  assert.deepEqual(fixed(forecast), [[72, 77, 70], [91, 75, 70]]);
  for (const [pilot, ...others] of fixed(crew)) assert.ok(pilot > Math.max(...others));
  // How often another first lesson beats the starting skill, and what the starting skill costs on average, in percent
  const found = [0, 1, 2].map(start => {
    const states = firstLessons(start, crew), sum = part => states.reduce((all, state) => all + state.weight * part(state), 0);
    const lost = ({ wins }) => Math.max(...wins) - wins[start];
    return [sum(state => lost(state) > 1e-9), sum(lost)].map(part => (100 * part / sum(() => 1)).toFixed(2));
  });
  assert.deepEqual(found, [["0.39", "0.01"], ["0.00", "0.00"], ["14.73", "0.08"]]);
});
