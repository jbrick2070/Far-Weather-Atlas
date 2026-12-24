"use strict";

const game = require("../../game.js");
const { bonusDistribution, poolDistribution, passChance } = require("./dice.cjs");
const skills = game.specialties.map(role => role.id);
const scenes = game.sectors.flatMap(sector => sector.encounters);
const endings = new Set(game.sectors.map(sector => sector.encounters.at(-1).id));
const finalHelp = { sketch: "rigger", bridge: "listener", lamps: "pilot" };
const ferryAids = { pilot: "sketch", rigger: "bridge", listener: "lamps" };

// Comparing hypothetical tuning requires an independent target table. The
// regression tests compare each relevant history with the shipping engine.
function targetFor(scene, choice, ferry, finale = 17, discount = 1) {
  if (scene.id === "broadcast") return finale - (finalHelp[ferry] === choice.skill ? discount : 0);
  if (scene.id === "iris") {
    if (choice.skill === "pilot" && ferry === "sketch") return choice.target - 3;
    if (choice.skill === "pilot" && ferry === "crack") return choice.target + 2;
    if (choice.skill === "listener" && ["bridge", "lamps"].includes(ferry)) return choice.target - 2;
  }
  return choice.target;
}

function nextFerry(scene, skill, hit, ferry) {
  if (scene.id === "lock") {
    if (hit) return ferryAids[skill];
    return skill === "pilot" ? "crack" : "";
  }
  if (scene.id === "tender" && skill === "rigger" && hit && ferry === "crack") return "";
  return ferry;
}

// Frequencies of each possible margin determine whether spending after seeing
// the roll is worth more than saving Focus for a later encounter.
const rescueChances = new Map();
function rescueChance(shortfall) {
  if (!rescueChances.has(shortfall)) rescueChances.set(shortfall, passChance(bonusDistribution, shortfall));
  return rescueChances.get(shortfall);
}

// Diagnostic options for experiments.cjs. The game has none of them.
//   training  "any", "specialize" (only the starting skill) or "split" (two different skills).
//             locked also restricts every approach, so it is a separate policy.
//   forecast  points off the final target after a trained skill reads the Paper
//             Forecast, for a different trained skill.
//   order     the nine encounters in another order, each still in its own sector.
function campaign(specialty, { finale = 17, discount = 1, useFerry = true, locked = false, force,
  training: policy = "any", forecast = 0, order = scenes } = {}) {
  if (!["any", "specialize", "split"].includes(policy)) throw new RangeError("Unknown training policy.");
  const initial = game.create(specialty, 2);
  const allowedSkills = locked ? [specialty] : skills;
  const start = skills.map(skill => initial.skills[skill]);
  const isTrained = (training, skill) => training[skills.indexOf(skill)] > start[skills.indexOf(skill)];
  const trainable = training => allowedSkills.filter(skill =>
    policy === "any" || (policy === "split" ? !isTrained(training, skill) : skill === specialty));
  const values = new Map();

  function value(turn, hull, supplies, focus, training, ferry, reader = "") {
    const key = [turn, hull, supplies, focus, ...training, ferry, reader].join(",");
    if (values.has(key)) return values.get(key);
    const scene = order[turn];
    let best = 0;
    for (const choice of scene.choices) {
      if (!allowedSkills.includes(choice.skill)) continue;
      if (force && scene.id === force.encounter && choice.skill !== force.skill) continue;
      const helped = scene.id === "broadcast" && reader && reader !== choice.skill && isTrained(training, choice.skill);
      const target = targetFor(scene, choice, ferry, finale, discount) - (helped ? forecast : 0);
      function after(hit, remainingFocus) {
        const outcome = hit ? choice.hit : choice.miss;
        const stock = supplies + outcome.supplies;
        const nextHull = Math.min(initial.maxHull, hull + outcome.hull + Math.min(0, stock));
        if (nextHull <= 0) return 0;
        if (turn === scenes.length - 1) return Number(hit);
        const nextStock = Math.max(0, Math.min(initial.maxSupplies, stock));
        const aid = useFerry ? nextFerry(scene, choice.skill, hit, ferry) : "";
        const read = !forecast || scene.id !== "ledger" ? reader : hit && isTrained(training, choice.skill) ? choice.skill : "";
        if (!endings.has(scene.id)) return value(turn + 1, nextHull, nextStock, remainingFocus, training, aid, read);
        let bestTraining = 0;
        const refilled = Math.min(initial.maxFocus, remainingFocus + 1);
        for (const skill of trainable(training)) {
          const trained = training.slice();
          trained[skills.indexOf(skill)]++;
          bestTraining = Math.max(bestTraining, value(turn + 1, nextHull, nextStock, refilled, trained, aid));
        }
        return bestTraining;
      }
      const naturalHit = after(true, focus);
      const acceptMiss = after(false, focus);
      const rescueHit = focus ? after(true, focus - 1) : 0;
      const rescueMiss = focus ? after(false, focus - 1) : 0;
      let winProbability = 0;
      poolDistribution(training[skills.indexOf(choice.skill)]).forEach((probability, total) => {
        if (total >= target) {
          winProbability += probability * naturalHit;
        } else if (!focus) {
          winProbability += probability * acceptMiss;
        } else {
          const chance = rescueChance(target - total);
          const spend = chance * rescueHit + (1 - chance) * rescueMiss;
          winProbability += probability * Math.max(acceptMiss, spend);
        }
      });
      best = Math.max(best, winProbability);
    }
    values.set(key, best);
    return best;
  }
  return value(0, initial.hull, initial.supplies, initial.focus, start, "");
}

if (require.main === module) {
  const percent = probability => (100 * probability).toFixed(6);
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== "--ferry" || !/^[1-9]\d*$/.test(args[1]))) {
    throw new Error("Usage: node tools/balance/candidate-model.cjs [--ferry 17]");
  }
  if (args.length) {
    const finale = Number(args[1]);
    for (const discount of [1, 2, 3]) {
      for (const role of skills) {
        const opts = { finale, discount };
        const adaptive = campaign(role, opts);
        const locked = campaign(role, { ...opts, locked: true });
        console.log("Target", finale, "discount", discount, role, "adaptive / locked / gain in points",
          ...[adaptive, locked, adaptive - locked].map(percent));
        if (discount !== 1) continue;
        for (const encounter of ["wake", "lock"]) {
          const forced = skills.map(skill => campaign(role, { ...opts, force: {encounter, skill} }));
          console.log("Fixed approach at", encounter, "(pilot / rigger / listener)", ...forced.map(percent));
        }
      }
    }
  } else {
    for (const finale of [14, 16, 17]) {
      for (const role of skills) {
        const focusOnly = campaign(role, { finale, useFerry: false });
        const irisOnly = campaign(role, { finale, discount: 0 });
        const all = campaign(role, { finale });
        console.log("Target", finale, role, "Focus alone / iris / iris and final assist", ...[focusOnly, irisOnly, all].map(percent));
      }
    }
  }
}
module.exports = { campaign, scenes, targetFor, nextFerry, rescueChance };
