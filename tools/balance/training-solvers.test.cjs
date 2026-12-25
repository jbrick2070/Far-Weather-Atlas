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

test("a plain player's first lesson depends on the storm only without crew help", () => {
  // Wins after each first lesson for the Pilot in the fixed flights of docs/review/PLAYTEST.md, part 3
  const follow = thumbs["highest chance shown"], wins = (name, order) => [0, 1, 2].map(lesson => {
    const rule = rules.find(entry => entry[0] === name)[1];
    const [{ lessons }] = solve(0, rule, { plain: true, training: (run, ...rest) => run.turn === 3 ? lesson : follow(run, ...rest) }).crossings()
      .filter(({ run }) => run.turn === 3 && run.x % 16 === order && run.aid === 1 && run.hull === 6 && run.supplies === 5 && run.focus === 2);
    return Math.round(100 * lessons[0].value);
  });
  assert.deepEqual([1, 4].map(order => wins("Storm forecast 60 / 40 / clear", order)), [[72, 77, 70], [91, 75, 70]]);
  for (let order = 1; order <= 6; order++) {
    const [pilot, ...others] = wins("50 / 30 / 20 with crew help, final target 18", order);
    assert.ok(pilot > Math.max(...others), `order ${order}`);
  }
});
