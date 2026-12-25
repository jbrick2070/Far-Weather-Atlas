"use strict";

// Rules that could make training a real choice. Far Weather Atlas has none of them.
//
//   node tools/balance/training.cjs          every rule, several processes at once
//   node tools/balance/training.cjs 11       one rule, by its number in that list
//   node tools/balance/training.cjs 11 stops what the approach at each stop is worth
//
// This model has its own campaign walk on the tables of candidate-model.cjs. The
// solver in experiments.cjs steps the shipping engine instead, and every report
// compares the two. docs/review/TRAINING.md explains the marks and the results.

const { execFile } = require("node:child_process");
const { cpus } = require("node:os");
const { scenes, targetFor, nextFerry, rescueChance } = require("./candidate-model.cjs");
const { poolDistribution } = require("./dice.cjs");
const { solver } = require("./experiments.cjs");
const skills = ["pilot", "rigger", "listener"];
const every = [0, 1, 2];
const aids = ["", "sketch", "bridge", "lamps", "crack"];
const choices = scenes.map(scene => skills.map(skill => scene.choices.find(choice => choice.skill === skill)));
const last = scenes.length - 1;

// The chance to pass at once, and the misses grouped by what one Focus can do.
const checks = new Map();
function odds(pool, target) {
  const key = pool + "/" + target;
  if (!checks.has(key)) {
    const misses = new Map();
    let pass = 0;
    poolDistribution(pool).forEach((weight, total) => {
      const chance = total < target && rescueChance(target - total);
      if (total >= target) pass += weight; else misses.set(chance, (misses.get(chance) || 0) + weight);
    });
    checks.set(key, { pass, misses: [...misses], rescued: [...misses].reduce((sum, [chance, weight]) => sum + chance * weight, pass) });
  }
  return checks.get(key);
}

// A rule may set
//   finale, ferry        the final target, and the points that the ferry's help takes off it
//   reveal(turn, x)      what a crossing shows before training, as [chance, x]
//   next(x, turn, skill, hit)   what a settled check changes
//   shift(x, skill, run) points added to the final target
//   barred(x, turn, skill)      an approach that is not available
//   risk(x, skill)       the chance shown at the first crossing that a relay is hit
// x is one whole number below 4096 that holds whatever the rule has to remember.
const finalTarget = (rule, run, skill) =>
  targetFor(scenes[last], choices[last][skill], aids[run.aid], rule.finale ?? 17, rule.ferry ?? 1) + (rule.shift ? rule.shift(run.x, skill, run) : 0);

// training is "any", a plan of two skills, or a function that names one skill.
// force is a turn and the only skill allowed there. If the rule bars that skill, the
// flight is lost, so good play keeps the skill free.
// A plain player takes the approach with the best chance on the screen and spends
// Focus on an even chance or better, or when nothing is left to lose.
function solve(start, rule, { training = "any", plain = false, force } = {}) {
  const values = new Map();
  const keyOf = run => ((((((run.turn * 7 + run.hull) * 7 + run.supplies) * 3 + run.focus) * 5 + run.dice[0]) * 5 + run.dice[1]) * 5 + run.dice[2]) * 5 * 4096 + run.aid * 4096 + run.x;

  function after(run, skill, hit, focus) {
    const choice = choices[run.turn][skill], outcome = hit ? choice.hit : choice.miss;
    const stock = run.supplies + outcome.supplies, hull = Math.min(6, run.hull + outcome.hull + Math.min(0, stock));
    if (hull <= 0) return 0;
    if (run.turn === last) return Number(hit);
    return { turn: run.turn + 1, hull, supplies: Math.max(0, Math.min(6, stock)), focus, dice: run.dice,
      aid: aids.indexOf(nextFerry(scenes[run.turn], choice.skill, hit, aids[run.aid])),
      x: rule.next ? rule.next(run.x, run.turn, skill, hit) : run.x, crossing: run.turn % 3 === 2 };
  }

  function lessons(run) {
    const list = training === "any" ? every : [typeof training === "function" ? training(run, start, rule) : training[run.turn / 3 - 1]];
    return list.map(skill => {
      const next = { ...run, focus: Math.min(2, run.focus + 1), dice: run.dice.map((count, i) => count + (i === skill)), crossing: false };
      return { skill, next, value: value(next) };
    });
  }

  const shown = run => (rule.reveal ? rule.reveal(run.turn, run.x) : [[1, run.x]]).map(([chance, x]) => [chance, { ...run, x }]);

  function options(run) {
    const open = skill => !rule.barred?.(run.x, run.turn, skill) && (force?.[0] !== run.turn || force[1] === skill);
    return every.filter(open).map(skill => {
      const target = run.turn === last ? finalTarget(rule, run, skill) : targetFor(scenes[run.turn], choices[run.turn][skill], aids[run.aid]);
      const { pass, misses } = odds(run.dice[skill], target);
      const next = [after(run, skill, true, run.focus), after(run, skill, false, run.focus)];
      if (run.focus) next.push(after(run, skill, true, run.focus - 1), after(run, skill, false, run.focus - 1));
      const worth = next.map(value), weights = next.map(() => 0);
      weights[0] = pass;
      for (const [chance, weight] of misses) {
        const spend = run.focus && (plain ? chance >= .5 || worth[1] === 0 : chance * worth[2] + (1 - chance) * worth[3] > worth[1]);
        if (spend) { weights[2] += weight * chance; weights[3] += weight * (1 - chance); } else weights[1] += weight;
      }
      return { pass, value: worth.reduce((sum, win, i) => sum + win * weights[i], 0),
        next: next.map((item, i) => [item, weights[i]]).filter(([item, weight]) => typeof item === "object" && weight > 0) };
    });
  }

  // The approaches that this player takes. Equal ones share the traffic.
  function taken(list) {
    const score = item => plain ? item.pass : item.value, best = Math.max(...list.map(score));
    const equal = list.filter(item => best - score(item) < 1e-12);
    return plain ? equal.slice(0, 1) : equal;
  }

  function value(run) {
    if (typeof run === "number") return run;
    if (run.crossing) return shown(run).reduce((sum, [chance, seen]) => sum + chance * Math.max(...lessons(seen).map(item => item.value)), 0);
    const key = keyOf(run);
    if (!values.has(key)) values.set(key, taken(options(run))[0]?.value ?? 0);
    return values.get(key);
  }

  const first = { turn: 0, hull: 6, supplies: 3, focus: 2, dice: every.map(skill => 2 + (skill === start)), aid: 0, x: 0, crossing: false };

  // The crossings that this play reaches, weighted by how often it does.
  function crossings() {
    const found = [];
    let current = new Map([["", [first, 1]]]);
    while (current.size) {
      const following = new Map();
      const add = (run, weight) => {
        const key = keyOf(run) + (run.crossing ? "c" : ""), known = following.get(key);
        if (known) known[1] += weight; else following.set(key, [run, weight]);
      };
      for (const [run, weight] of current.values()) {
        if (!run.crossing) {
          const list = taken(options(run));
          for (const item of list) for (const [next, chance] of item.next) add(next, weight * chance / list.length);
        } else for (const [chance, seen] of shown(run)) {
          const list = lessons(seen), best = Math.max(...list.map(item => item.value)), equal = list.filter(item => best - item.value < 1e-9);
          found.push({ run: seen, weight: weight * chance, lessons: list });
          for (const item of equal) add(item.next, weight * chance / equal.length);
        }
      }
      current = following;
    }
    return found;
  }

  return { value: value(first), crossings };
}

// What the training screen shows for a skill after one more die: its chance at the
// final check before Focus, here averaged over what the storm may still do.
function shownChance(run, skill, rule) {
  return ahead(run, rule).reduce((sum, [chance, x]) => sum + chance * finalChance(rule, { ...run, x }, skill, run.dice[skill] + 1, "pass"), 0);
}
const ahead = (run, rule) => run.turn === 3 && rule.reveal ? rule.reveal(6, run.x) : [[1, run.x]];
const finalChance = (rule, run, skill, dice, kind = "rescued") => rule.barred?.(run.x, last, skill) ? 0 : odds(dice, finalTarget(rule, run, skill))[kind];
// The chance with one Focus, taking the best second lesson once the storm is known.
function finish(run, first, rule) {
  if (run.turn !== 3) return Math.max(...every.map(sender => finalChance(rule, run, sender, run.dice[sender] + (sender === first))));
  return ahead(run, rule).reduce((sum, [chance, x]) => sum + chance * Math.max(...every.flatMap(second => every.map(sender =>
    finalChance(rule, { ...run, x }, sender, run.dice[sender] + (sender === first) + (sender === second))))), 0);
}
function highest(run, rule, list) {
  return list.reduce((best, skill) => shownChance(run, skill, rule) > shownChance(run, best, rule) + 1e-12 ? skill : best);
}
// Simple rules for training. If one of them is as good as thinking, there is no choice.
const thumbs = {
  "always the starting skill": (run, start) => start,
  "highest chance shown": (run, start, rule) => highest(run, rule, [start, ...every.filter(skill => skill !== start)]),
  "safest relay first": (run, start, rule) => {
    if (run.turn !== 3 || !rule.risk) return highest(run, rule, every);
    const risks = every.map(skill => rule.risk(run.x, skill)), low = Math.min(...risks);
    return highest(run, rule, every.filter(skill => risks[skill] === low));
  },
  "starting skill, then adapt": (run, start, rule) => run.turn === 3 ? start : highest(run, rule, every),
  "another skill, then adapt": (run, start, rule) => highest(run, rule, every.filter(skill => run.turn !== 3 || skill !== start)),
  // Found in review: it plays the forecast alone perfectly.
  "the safer of the starting skill and a relay with help, or the safest": (run, start, rule) => {
    if (run.turn !== 3 || !rule.risk) return highest(run, rule, every);
    const targets = every.map(skill => finalTarget(rule, run, skill)), low = Math.min(...targets);
    const list = targets.every(target => target === low) ? every : every.filter(skill => skill === start || targets[skill] === low);
    return list.reduce((best, skill) => rule.risk(run.x, skill) < rule.risk(run.x, best) ? skill : best, start);
  },
  "best finish after both lessons": (run, start, rule) =>
    [start, ...every.filter(skill => skill !== start)].reduce((best, skill) => finish(run, skill, rule) > finish(run, best, rule) + 1e-12 ? skill : best)
};

const plans = every.flatMap(first => every.map(second => [first, second]));
function measure(rule) {
  return every.map(start => {
    const run = options => solve(start, rule, options).value;
    const free = solve(start, rule), best = free.value, fixed = plans.map(training => run({ training }));
    const [thumb, thumbCost] = Object.entries(thumbs).map(([name, training]) => [name, best - run({ training })]).reduce((a, b) => b[1] < a[1] ? b : a);
    const leads = [0, 0, 0], seen = free.crossings();
    for (const { weight, lessons } of seen) {
      const [one, two] = [...lessons].sort((a, b) => b.value - a.value);
      leads[one.value - two.value < .01 ? 1 : one.skill === start ? 0 : 2] += weight;
    }
    const total = seen.reduce((sum, item) => sum + item.weight, 0), plain = run({ plain: true, training: thumbs["highest chance shown"] });
    return { best, reading: best - Math.max(...fixed), own: best - fixed[4 * start], thumb, thumbCost,
      startLeads: leads[0] / total, close: leads[1] / total, otherLeads: leads[2] / total,
      plain, plainReading: plain - Math.max(...plans.map(training => run({ plain: true, training }))) };
  });
}

const spread = list => Math.max(...list) - Math.min(...list);
const marks = {
  "Best play wins 78 to 90%, starts within 2 points": all => all.every(item => item.best >= .78 && item.best <= .9) && spread(all.map(item => item.best)) <= .02,
  "Reading the flight beats any fixed plan by 2 points": all => all.every(item => item.reading >= .02),
  "No autopilot at the crossings": all => all.every(item => item.startLeads <= 2 / 3 && item.otherLeads >= .2),
  "Always the starting skill costs 10 points at most": all => all.every(item => item.own <= .1),
  "A plain player gains a point from reading too": all => all.every(item => item.plainReading >= .01),
  "Best play beats every rule of thumb by a point": all => all.every(item => item.thumbCost >= .01)
};

// The storm. The first crossing gives each relay one of three odds. The second
// shows the relay that it hit. x is 1 to 6 for the forecast, then 7 to 9.
const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
function storm({ chances, hit = 8, finale = 16, ferry = 2 }) {
  const risk = (x, skill) => chances[orders[x - 1].indexOf(skill)];
  return { finale, ferry, risk,
    reveal: (turn, x) => turn === 3 ? orders.map((_, i) => [1 / 6, i + 1]) : every.map(skill => [risk(x, skill), 7 + skill]).filter(([chance]) => chance),
    shift: (x, skill) => x === 7 + skill ? hit : 0 };
}
// Crew help. A pass at the ferry, the Pressure Line or the Paper Forecast takes
// points off the final target for the other two skills. x holds the passes, in 16s.
const passes = (x, skill) => Math.floor(x / [16, 64, 256][skill]) % 4;
function crewHelp(points, finale, base = {}) {
  return { ...base, finale, ferry: 0,
    reveal: base.reveal && ((turn, x) => base.reveal(turn, x % 16).map(([chance, seen]) => [chance, x - x % 16 + seen])),
    risk: base.risk && ((x, skill) => base.risk(x % 16, skill)),
    next: (x, turn, skill, hit) => hit && [2, 5, 7].includes(turn) ? x + [16, 64, 256][skill] : x,
    shift: (x, skill) => (base.shift ? base.shift(x % 16, skill) : 0) - points * every.reduce((sum, other) => sum + (other === skill ? 0 : passes(x, other)), 0) };
}

const forecast = [.6, .4, 0];
const rules = [
  ["Current rules", {}],
  ["Whoever reads the Paper Forecast cannot send. A pass takes 3 off, a miss adds 3", {
    next: (x, turn, skill, hit) => turn === 7 ? 1 + 2 * skill + hit : x, barred: (x, turn, skill) => turn === last && (x - 1) >> 1 === skill,
    shift: x => x % 2 ? 3 : -3 }],
  ["Each relay leans on the skiff: hull, supplies or Focus take points off", {
    finale: 21, shift: (x, skill, run) => -[run.hull, run.supplies, 3 * run.focus][skill] }],
  ["Each miss adds 1 to the final target", { finale: 16, next: (x, turn, skill, hit) => x + !hit, shift: x => x }],
  ["Crew help: each of three passes takes 2 off for the other skills", crewHelp(2, 20)],
  ["Storm with no warning, shown at the second crossing", storm({ chances: [1 / 3, 1 / 3, 1 / 3] })],
  ["Storm named in full at the first crossing", storm({ chances: [1, 0, 0] })],
  ["Storm forecast 60 / 40 / clear", storm({ chances: forecast })],
  ["Storm forecast 60 / 30 / 10 and the ferry as it is", storm({ chances: [.6, .3, .1], ferry: 1 })],
  ["Storm die: 3 faces of six, 2 and 1", storm({ chances: [3 / 6, 2 / 6, 1 / 6] })],
  ["Storm forecast 50 / 30 / 20 with crew help", crewHelp(2, 19, storm({ chances: [.5, .3, .2], hit: 7 }))],
  // Around the forecast
  ["60 / 40 / clear, storm adds 7", storm({ chances: forecast, hit: 7 })],
  ["60 / 40 / clear, storm adds 9", storm({ chances: forecast, hit: 9 })],
  ["60 / 40 / clear, storm closes the relay", storm({ chances: forecast, hit: 99 })],
  ["60 / 40 / clear, final target 15", storm({ chances: forecast, finale: 15 })],
  ["60 / 40 / clear, final target 17", storm({ chances: forecast, finale: 17 })],
  ["60 / 40 / clear, ferry help 1", storm({ chances: forecast, ferry: 1 })],
  ["60 / 40 / clear, ferry help 3", storm({ chances: forecast, ferry: 3 })],
  ["50 / 50 / clear", storm({ chances: [.5, .5, 0] })],
  ["70 / 30 / clear", storm({ chances: [.7, .3, 0] })],
  // Around the die
  ["Storm die, storm adds 7", storm({ chances: [3 / 6, 2 / 6, 1 / 6], hit: 7 })],
  ["Storm die, storm adds 9", storm({ chances: [3 / 6, 2 / 6, 1 / 6], hit: 9 })],
  // Around the forecast with crew help
  ["50 / 30 / 20 with crew help, final target 18", crewHelp(2, 18, storm({ chances: [.5, .3, .2], hit: 7 }))]
];

function report(number) {
  const [name, rule] = rules[number - 1], all = measure(rule);
  const row = (label, text) => "  " + label.padEnd(46) + all.map(item => String(text(item)).padStart(12)).join("");
  const points = value => (100 * value).toFixed(2), share = value => (100 * value).toFixed(0) + "%";
  const passed = Object.values(marks).map(mark => mark(all));
  const apart = Math.max(...all.map((item, start) => Math.abs(item.best - solver(skills[start], { rule }).value())));
  return [`${number}. ${name}`, row("", (item => ["Pilot", "Rigger", "Listener"][all.indexOf(item)])),
    row("Best play wins, in percent", item => points(item.best)),
    row("Best plan fixed before launch costs", item => points(item.reading)),
    row("Always the starting skill costs", item => points(item.own)),
    row("Best rule of thumb costs", item => points(item.thumbCost)),
    ...[...new Set(all.map(item => item.thumb))].map(thumb => `    best thumb for ${all.map((item, i) => item.thumb === thumb && ["Pilot", "Rigger", "Listener"][i]).filter(Boolean).join(", ")}: ${thumb}`),
    row("Crossings: starting skill / close / another", item => [item.startLeads, item.close, item.otherLeads].map(value => Math.round(100 * value)).join("/")),
    row("Plain player wins, in percent", item => points(item.plain)),
    row("  and gains from reading the flight", item => points(item.plainReading)),
    ...Object.keys(marks).map((mark, i) => `  ${passed[i] ? "yes" : "NO "}  ${mark}`),
    `  ${apart < 1e-10 ? "yes" : "NO "}  A solver that steps the engine agrees on best play (${apart.toExponential(0)})`].join("\n");
}

// The gap between the best and the worst approach at each stop, in points.
function stops(number) {
  const [name, rule] = rules[number - 1];
  return [`${number}. ${name}`, ...scenes.map((scene, turn) => "  " + scene.name.padEnd(24) + every.map(start =>
    (100 * spread(every.map(skill => solve(start, rule, { force: [turn, skill] }).value))).toFixed(2).padStart(8)).join(""))].join("\n");
}

if (require.main === module) {
  const [number, view] = process.argv.slice(2);
  if (number !== undefined) {
    if (!rules[number - 1] || (view && view !== "stops")) throw new Error(`Usage: node tools/balance/training.cjs [1-${rules.length} [stops]]`);
    console.log((view ? stops : report)(Number(number)));
  } else {
    const texts = [];
    let started = 0;
    const work = () => started === rules.length ? null : new Promise((resolve, reject) => {
      const at = started++;
      execFile(process.execPath, [__filename, String(at + 1)], (error, text) => error ? reject(error) : resolve(texts[at] = text));
    }).then(work);
    Promise.all(Array.from({ length: Math.max(1, Math.floor(cpus().length / 2)) }, work)).then(() => console.log(texts.join("\n").trimEnd()));
  }
}
module.exports = { solve, storm, crewHelp, rules, measure, marks, thumbs, odds };
