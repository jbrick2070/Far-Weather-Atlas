"use strict";

const game = require("../../game.js");
const { poolDistribution, passChance } = require("./dice.cjs");
const skills = game.specialties.map(role => role.id);

// Backward induction on v1. Once pass/fail is known the engine produces the
// same resource transition for any total, so the two extremes suffice.
function campaign(specialty, policy) {
  const values = new Map();
  const openingChoices = {};
  const allowedSkills = policy === "adaptive" ? skills : [specialty];

  function value(state) {
    if (state.phase === "won") return 1;
    if (state.phase === "lost") return 0;
    const key = [state.phase, state.sector, state.node, state.hull, state.supplies,
      state.focus, ...skills.map(skill => state.skills[skill])].join(",");
    if (values.has(key)) return values.get(key);

    let best = 0;
    for (const skill of allowedSkills) {
      if (state.phase === "upgrade") {
        best = Math.max(best, value(game.upgrade(state, skill)));
        continue;
      }
      const choice = game.encounter(state).choices.find(item => item.skill === skill);
      let spends = state.focus ? [false, true] : [false];
      const finale = state.sector === game.sectors.length - 1 && state.node === game.sectors[state.sector].encounters.length - 1;
      if (policy === "heuristic") {
        const beforeRefill = state.sector < game.sectors.length - 1 && state.node === game.sectors[state.sector].encounters.length - 1;
        spends = [state.focus > 0 && (finale || (state.focus === state.maxFocus && (choice.target >= 11 || beforeRefill)))];
      }
      if (policy === "hoard") spends = [finale && state.focus > 0];
      let choiceValue = 0;
      for (const spend of spends) {
        const probability = passChance(poolDistribution(game.pool(state, skill, spend)), choice.target);
        const hit = game.resolve(state, skill, spend, () => 0.99);
        const miss = game.resolve(state, skill, spend, () => 0);
        if (!hit.last.success || miss.last.success) throw new Error("Target outside modeled dice range.");
        const result = probability * value(game.advance(hit)) + (1 - probability) * value(game.advance(miss));
        choiceValue = Math.max(choiceValue, result);
      }
      if (state.sector === 0 && state.node === 0) openingChoices[skill] = choiceValue;
      best = Math.max(best, choiceValue);
    }
    values.set(key, best);
    return best;
  }
  const probability = value(game.create(specialty, 1));
  return { probability, openingChoices };
}

if (require.main === module) {
  for (const role of skills) {
    for (const policy of ["adaptive", "locked", "heuristic", "hoard"]) {
      const result = campaign(role, policy);
      console.log(role, policy, (result.probability * 100).toFixed(6) + "%", result.openingChoices);
    }
  }
}
module.exports = { campaign };
