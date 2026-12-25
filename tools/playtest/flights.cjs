"use strict";

// The fixed flights for the playtest in docs/review/PLAYTEST.md.
// Parts 1 and 2 share two of them, full and worn. Both stop at the same missed roll on the Paper Forecast. One skiff is whole.
// The other has one hull and an empty hold, so accepting the miss ends the flight.
//
//   node tools/playtest/flights.cjs full
//   node tools/playtest/flights.cjs worn
//   node tools/playtest/flights.cjs worn 3   for the 3-point playtest copy
//   node tools/playtest/flights.cjs own storm        or clear, or storm-crew
//
// In a playtest copy, both stop earlier, at the second crossing. The Rigger has
// trained once, and the next training choice can open the forecast bonus.
//
// The storm copies have their own two. A Pilot with a good ferry check stands at the
// first crossing. Only the storm is different. In own it is likeliest over the
// Pilot's relay. In clear it is likeliest over the Rigger's, and least likely over
// the Pilot's.
//
// serve.cjs opens these flights from links. To load one by hand, paste the printed
// line into the browser console on the game's page. It replaces the expedition saved
// in that browser, so use a private window.

const game = require("../../game.js");
const forecast = require("../../prototypes/forecast.cjs");
const storm = require("../../prototypes/storm.cjs");

// Skill, dice, then the Focus die when one was spent. Later rolls include training.
const flights = {
  full: [["rigger", [5, 4, 3]], ["listener", [5, 5]], ["pilot", [4, 5], 2], ["rigger", [3, 5, 4, 2]],
    ["rigger", [4, 4, 5, 3]], ["rigger", [2, 6, 4, 3]], ["rigger", [5, 3, 4, 4, 2]]],
  worn: [["rigger", [2, 3, 3]], ["pilot", [3, 2]], ["pilot", [4, 5], 2], ["rigger", [3, 1, 4, 2]],
    ["pilot", [4, 3]], ["listener", [2, 5]], ["rigger", [1, 2, 2, 1, 2]]]
};
const reading = ["listener", [3, 4]];
// The die that draws the order of the odds at the first crossing
const storms = { own: 1, clear: 4 };
const calmStart = [["pilot", [4, 3, 5]], ["pilot", [5, 3, 4]], ["pilot", [5, 4, 4]]];

// A copy is a number for the forecast copies and a name for the storm copies.
const maker = copy => Object.hasOwn(storm.kinds, copy) ? storm : forecast;
function copyRules(copy) {
  const window = {};
  new Function("window", "module", maker(copy).sources(copy)["game.js"])(window, undefined);
  return window.FallowGame;
}

function flyStorm(name, kind) {
  const rules = copyRules(kind);
  let run = rules.create("pilot", storm.kinds[kind].version);
  for (const [skill, dice] of calmStart) {
    let next = 0;
    run = rules.advance(rules.roll(run, skill, () => (dice[next++] - .5) / 6), () => (storms[name] - .5) / 6);
  }
  return run;
}

function fly(name, benefit) {
  if (Object.hasOwn(storm.kinds, benefit)) return flyStorm(name, benefit);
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
  const [name, given] = process.argv.slice(2), copy = Object.hasOwn(storm.kinds, given) ? given : Number(given);
  // A mistyped copy must never fall back to the real game's save.
  if ((given !== undefined && ![3, 4, ...Object.keys(storm.kinds)].includes(copy)) || !Object.hasOwn(maker(copy) === storm ? storms : flights, name))
    throw new Error("Usage: node tools/playtest/flights.cjs full|worn [3|4], or own|clear storm|storm-crew");
  const slot = copy ? maker(copy).campaignKey(copy) : "fallow-signal.campaign.v2";
  console.log(`localStorage.setItem("${slot}", ${JSON.stringify(JSON.stringify(fly(name, copy)))}); location.reload();`);
}
module.exports = { fly, copyRules };
