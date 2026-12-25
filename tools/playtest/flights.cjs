"use strict";

// The two fixed flights for the playtest in docs/review/PLAYTEST.md.
// Both stop at the same missed roll on the Paper Forecast. One skiff is whole.
// The other has one hull and an empty hold, so accepting the miss ends the flight.
//
//   node tools/playtest/flights.cjs full
//   node tools/playtest/flights.cjs worn
//   node tools/playtest/flights.cjs worn 3   for the 3-point playtest copy
//
// In a playtest copy, both stop earlier, at the second crossing. The Rigger has
// trained once, and the next training choice can open the forecast bonus.
//
// serve.cjs opens these flights from links. To load one by hand, paste the printed
// line into the browser console on the game's page. It replaces the expedition saved
// in that browser, so use a private window.

const game = require("../../game.js");
const { sources, campaignKey } = require("../../prototypes/forecast.cjs");

// Skill, dice, then the Focus die when one was spent. Later rolls include training.
const flights = {
  full: [["rigger", [5, 4, 3]], ["listener", [5, 5]], ["pilot", [4, 5], 2], ["rigger", [3, 5, 4, 2]],
    ["rigger", [4, 4, 5, 3]], ["rigger", [2, 6, 4, 3]], ["rigger", [5, 3, 4, 4, 2]]],
  worn: [["rigger", [2, 3, 3]], ["pilot", [3, 2]], ["pilot", [4, 5], 2], ["rigger", [3, 1, 4, 2]],
    ["pilot", [4, 3]], ["listener", [2, 5]], ["rigger", [1, 2, 2, 1, 2]]]
};
const reading = ["listener", [3, 4]];

function copyRules(benefit) {
  const window = {};
  new Function("window", "module", sources(benefit)["game.js"])(window, undefined);
  return window.FallowGame;
}

function fly(name, benefit) {
  const rules = benefit ? copyRules(benefit) : game;
  function roll(run, [skill, dice]) {
    let next = 0;
    return rules.roll(run, skill, () => (dice[next++] - .5) / 6);
  }
  let run = rules.create("rigger", benefit || 2);
  for (const check of flights[name]) {
    const focus = check[2];
    run = roll(run, check);
    if (run.phase === "rescue") run = rules.rescue(run, Boolean(focus), () => (focus - .5) / 6);
    run = rules.advance(run);
    if (run.phase === "upgrade" && benefit && run.sector === 1) return run;
    if (run.phase === "upgrade") run = rules.upgrade(run, "rigger");
  }
  return roll(run, reading);
}

if (require.main === module) {
  const [name, benefit] = process.argv.slice(2);
  if (!Object.hasOwn(flights, name)) throw new Error("Usage: node tools/playtest/flights.cjs full|worn [3|4]");
  const slot = benefit ? campaignKey(Number(benefit)) : "fallow-signal.campaign.v2";
  console.log(`localStorage.setItem("${slot}", ${JSON.stringify(JSON.stringify(fly(name, Number(benefit))))}); location.reload();`);
}
module.exports = { fly, copyRules };
