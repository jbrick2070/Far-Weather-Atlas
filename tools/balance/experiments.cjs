"use strict";

// Rules that Far Weather Atlas does not have, measured before anyone builds them.
//
//   forecast  A trained skill that reads the Paper Forecast takes points off the
//             final target for a different trained skill.
//   supplies  A crossing may also trade two supplies for one hull.
//   order     The first two encounters of a sector change places.
//
//   node tools/balance/experiments.cjs              every report, one process each
//   node tools/balance/experiments.cjs forecast 3   one report
//
// The solver here steps the shipping engine: its previews, resource changes,
// crossings and odds. candidate-model.cjs has its own target table and dice, so
// agreement between the two checks both.

const { execFile } = require("node:child_process");
const game = require("../../game.js");
const model = require("./candidate-model.cjs");
const skills = game.specialties.map(role => role.id);
const names = Object.fromEntries(game.specialties.map(role => [role.id, role.name]));

const passes = new Map();
function passChance(count, target) {
  const key = count * 1000 + target;
  if (!passes.has(key)) passes.set(key, game.passChance(count, target));
  return passes.get(key);
}
const rescues = Array.from({ length: 40 }, (_, shortfall) => game.rescueChance(shortfall));

// engine and version let the same solver check a prototype of these rules. rule takes
// one from training.cjs. A prototype that draws something at a crossing lists it in
// arrivals and adds it to the key in detail.
function solver(role, { forecast = 0, training = "any", repairs = false, rule = {}, engine = game, version = 2, detail = () => "",
  arrivals = run => rule.reveal ? rule.reveal(3 * run.sector + 3, run.x).map(([chance, x]) => [chance, { ...run, x }]) : [[1, run]] } = {}) {
  const start = { ...engine.create(role, version), x: 0 };
  const values = new Map(), reachable = [];
  const isTrained = (run, skill) => run.skills[skill] > start.skills[skill];
  const find = (run, id) => run.log.find(entry => engine.encounter(entry).id === id);

  // Runs with the same key have the same future. Only three past checks matter.
  function keyOf(run) {
    const past = ["lock", "tender", "ledger"].map(id => {
      const entry = find(run, id);
      return entry ? entry.choiceId[0] + Number(entry.success) : "";
    });
    return [run.phase, run.sector, run.node, run.x, run.hull, run.supplies, run.focus, ...skills.map(skill => run.skills[skill]), ...past, detail(run)].join();
  }

  function targetOf(run, check, skill) {
    if (engine.encounter(run).id !== "broadcast") return check.target;
    const reading = find(run, "ledger"), change = (rule.finale ?? check.baseTarget) - check.baseTarget +
      (check.baseTarget - check.target) * (1 - (rule.ferry ?? 1)) + (rule.shift?.(run.x, skills.indexOf(skill), run) || 0);
    const helped = reading && reading.success && reading.choiceId !== skill &&
      isTrained(run, reading.choiceId) && isTrained(run, skill);
    return check.target + change - (helped ? forecast : 0);
  }

  function settle(run, choice, check, success, focus) {
    const { hull, supplies } = check[success ? "hit" : "miss"];
    const entry = { sector: run.sector, node: run.node, choiceId: choice.id, success };
    const x = rule.next ? rule.next(run.x, 3 * run.sector + run.node, skills.indexOf(choice.id), success) : run.x;
    return engine.advance({ ...run, phase: "result", x, hull, supplies, focus, last: entry, log: [...run.log, entry] });
  }

  // Every way to leave a crossing. A repair costs two supplies and restores one hull.
  function departures(run) {
    const list = skills.filter(skill => training === "any" || (training === "split" ? !isTrained(run, skill) : skill === role))
      .map(skill => ({ skill, repaired: false, next: engine.upgrade(run, skill) }));
    if (!repairs || run.supplies < 2 || run.hull >= start.maxHull) return list;
    return [...list, ...list.map(({ skill, next }) =>
      ({ skill, repaired: true, next: { ...next, hull: next.hull + 1, supplies: next.supplies - 2 } }))];
  }

  // Every approach with its win chance and the weighted runs that follow it.
  function options(run) {
    const open = choice => !rule.barred?.(run.x, 3 * run.sector + run.node, skills.indexOf(choice.id));
    return engine.encounter(run).choices.filter(open).map(choice => {
      const check = engine.preview(run, choice.id), target = targetOf(run, check, choice.id);
      const results = [[true, 0], [false, 0], [true, 1], [false, 1]].map(([success, spent]) =>
        spent > run.focus ? null : settle(run, choice, check, success, run.focus - spent));
      const [hit, accept, rescued, wasted] = results.map(next => next ? value(next) : 0);
      const weights = [passChance(check.pool, target), 0, 0, 0];
      for (let total = check.pool; total < target; total++) {
        const weight = passChance(check.pool, total) - passChance(check.pool, total + 1), chance = rescues[target - total] || 0;
        if (run.focus && chance * rescued + (1 - chance) * wasted > accept) {
          weights[2] += weight * chance;
          weights[3] += weight * (1 - chance);
        } else weights[1] += weight;
      }
      return { value: weights[0] * hit + weights[1] * accept + weights[2] * rescued + weights[3] * wasted,
        next: results.map((next, i) => ({ run: next, weight: weights[i] })).filter(item => item.weight > 0) };
    });
  }

  function value(run) {
    if (run.phase === "won") return 1;
    if (run.phase === "lost") return 0;
    const key = keyOf(run);
    if (!values.has(key)) {
      if (run.phase === "upgrade") reachable.push(run);
      values.set(key, run.phase === "upgrade"
        ? arrivals(run).reduce((sum, [chance, seen]) => sum + chance * Math.max(...departures(seen).map(item => value(item.next))), 0)
        : Math.max(...options(run).map(option => option.value)));
    }
    return values.get(key);
  }

  const crossing = run => ({ run, choices: departures(run).map(item => ({ ...item, value: value(item.next) })) });

  // The crossings that the best decisions lead to, weighted by how often they do.
  // Equal choices share the traffic, so a tie never hides an alternative.
  function goodPlay() {
    let current = new Map([[keyOf(start), { run: start, weight: 1 }]]);
    const found = [];
    while (current.size) {
      const following = new Map();
      const add = (run, weight) => {
        const known = following.get(keyOf(run));
        if (known) known.weight += weight; else following.set(keyOf(run), { run, weight });
      };
      const spread = (list, weight, follow) => {
        const best = Math.max(...list.map(item => item.value)), equal = list.filter(item => best - item.value < 1e-9);
        equal.forEach(item => follow(item, weight / equal.length));
      };
      for (const { run, weight } of current.values()) {
        if (run.phase === "won" || run.phase === "lost") continue;
        if (run.phase === "upgrade") {
          for (const [chance, seen] of arrivals(run)) {
            const state = { ...crossing(seen), weight: weight * chance };
            found.push(state);
            spread(state.choices, state.weight, (item, share) => add(item.next, share));
          }
        } else spread(options(run), weight, (item, share) => item.next.forEach(next => add(next.run, share * next.weight)));
      }
      current = following;
    }
    return found;
  }

  return { value: () => value(start), goodPlay, reachable: () => (value(start), reachable.flatMap(run => arrivals(run).map(([, seen]) => crossing(seen)))) };
}

const points = value => (100 * value).toFixed(2);
const share = value => (100 * value).toFixed(0) + "%";
const row = (label, values, text = points) => console.log("  " + label.padEnd(44) + values.map(value => String(text(value)).padStart(10)).join(""));
const heading = title => { console.log(title); row("", skills.map(skill => names[skill]), String); };
const span = values => Math.max(...values) - Math.min(...values);
const clear = .01;

// The best skill and its lead over the next one, with the best repair for each.
function preferred(state) {
  const values = new Map();
  for (const item of state.choices) values.set(item.skill, Math.max(values.get(item.skill) || 0, item.value));
  const [first, second] = [...values].sort((a, b) => b[1] - a[1]);
  return { skill: first[0], lead: second ? first[1] - second[1] : 1 };
}

// The conditional win rates printed in docs/review/FEATURES.md before this tool existed.
const published = {
  0: [.7018, .6858, .7018], 1: [.7593, .7499, .7647], 2: [.8094, .8064, .8194], 3: [.8501, .8531, .8639], 4: [.8812, .8891, .8978]
};

function forecastReport(forecast) {
  heading(`Paper Forecast worth ${forecast} on the final target, wins in percent`);
  const rates = training => skills.map(role => model.campaign(role, { forecast, training }));
  const best = rates("any"), split = rates("split");
  const solved = skills.map(role => solver(role, { forecast, training: "split" }).value());
  row("Best decisions", best);
  row("Train the starting skill twice", rates("specialize"));
  row("Train two different skills", split);
  row("Starting skill for every check", skills.map(role => model.campaign(role, { forecast, locked: true })));
  row("Splitting costs, in points", best.map((value, i) => value - split[i]));
  for (const [encounter, place] of [["lock", "the ferry"], ["ledger", "the forecast"], ["broadcast", "the finale"]])
    for (const skill of skills) row(`${names[skill]} at ${place}`, skills.map(role => model.campaign(role, { forecast, force: { encounter, skill } })));

  // Every reachable crossing, then only the ones that the best decisions lead to.
  const all = skills.map(role => solver(role, { forecast }));
  const divided = [];
  skills.forEach((role, i) => {
    const groups = new Map();
    for (const state of all[i].reachable()) {
      const { skill, lead } = preferred(state), earlier = state.run.upgrades[0] || "";
      if (!groups.has(earlier)) groups.set(earlier, new Map());
      const leads = groups.get(earlier);
      if (lead >= clear && lead > (leads.get(skill) || 0)) leads.set(skill, lead);
    }
    for (const [earlier, leads] of groups) if (leads.size > 1)
      divided.push(`${names[role]} start, ${earlier ? names[earlier] + " trained first" : "first crossing"}: ` + [...leads].map(([skill, lead]) => `${names[skill]} by up to ${points(lead)}`).join(", "));
  });
  const played = all.map((item, i) => {
    const totals = [0, 0, 0], seen = [0, 0];
    for (const state of item.goodPlay()) {
      const { skill, lead } = preferred(state), at = state.run.sector;
      seen[at] += state.weight;
      totals[lead < clear ? 1 : skill === skills[i] ? 0 : 2] += state.weight;
    }
    return totals.map(value => value / (seen[0] + seen[1]));
  });
  console.log("  At the crossings that the best decisions lead to");
  row("  the starting skill leads by a point or more", played.map(item => item[0]), share);
  row("  the best two are within a point", played.map(item => item[1]), share);
  row("  another skill leads by a point or more", played.map(item => item[2]), share);
  console.log("  Histories that want different training, over every reachable crossing");
  for (const line of divided) console.log("    " + line);

  const off = Math.max(...split.map((value, i) => Math.abs(value - published[forecast][i])));
  const apart = Math.max(...split.map((value, i) => Math.abs(value - solved[i])));
  const gates = {
    [`Published table within 0.01 point (${(100 * off).toFixed(4)})`]: off <= .0001,
    [`Two solvers agree (${apart.toExponential(0)})`]: apart < 1e-10,
    "Best decisions win 78 to 90%": best.every(value => value >= .78 && value <= .9),
    "Starts within 2 points": span(best) <= .02,
    "Splitting costs under 5 points": best.every((value, i) => value - split[i] < .05),
    "Two reachable histories want different training": divided.length > 0,
    "Best decisions ever clearly want another skill": played.some(item => item[2] > 0)
  };
  for (const [name, passed] of Object.entries(gates)) console.log(`  ${passed ? "yes" : "NO "}  ${name}`);
}

function suppliesReport() {
  heading("Two supplies for one hull at a crossing, wins in percent");
  const repairs = skills.map(role => solver(role, { repairs: true }));
  row("Current rules", skills.map(role => solver(role).value()));
  row("With repairs", repairs.map(item => item.value()));
  // How much a repair adds where the skiff can afford and use one.
  const leads = repairs.map(item => item.reachable().filter(state => state.choices.some(choice => choice.repaired)).map(state => {
    const best = repaired => Math.max(...state.choices.filter(choice => choice.repaired === repaired).map(choice => choice.value));
    return best(true) - best(false);
  }));
  row("Reachable crossings where one is possible", leads.map(list => list.length), String);
  row("  a repair helps at", leads.map(list => list.filter(lead => lead > 1e-9).length), String);
  row("  most it adds, in points", leads.map(list => Math.max(...list)));
  row("  a repair hurts at", leads.map(list => list.filter(lead => lead < -1e-9).length), String);
  row("  most it costs, in points", leads.map(list => -Math.min(...list)));
}

function orderReport() {
  heading("First two encounters of a sector swapped, wins in percent");
  for (let mask = 0; mask < 8; mask++) {
    const order = model.scenes.map((scene, turn) => {
      const at = turn % 3;
      return at < 2 && mask & (1 << Math.floor(turn / 3)) ? model.scenes[turn + 1 - 2 * at] : scene;
    });
    const swapped = [0, 1, 2].filter(sector => mask & (1 << sector)).map(sector => sector + 1);
    row(swapped.length ? "Sector " + swapped.join(" and ") : "Current order", skills.map(role => model.campaign(role, { order })));
  }
}

const reports = { forecast: forecastReport, supplies: suppliesReport, order: orderReport };
if (require.main === module) {
  const [name, benefit] = process.argv.slice(2);
  const known = !name || (name === "forecast" ? benefit in published : name in reports && !benefit);
  if (!known) throw new Error("Usage: node tools/balance/experiments.cjs [forecast 0-4 | supplies | order]");
  if (name) reports[name](Number(benefit));
  else {
    const jobs = [...Object.keys(published).map(points => ["forecast", points]), ["supplies"], ["order"]];
    Promise.all(jobs.map(args => new Promise((resolve, reject) =>
      execFile(process.execPath, [__filename, ...args], (error, text) => error ? reject(error) : resolve(text)))))
      .then(texts => console.log(texts.join("\n").trimEnd()));
  }
}
module.exports = { solver, preferred, published };
