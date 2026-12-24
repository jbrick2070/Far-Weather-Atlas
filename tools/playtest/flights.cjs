"use strict";

// The two fixed flights for the comprehension test in docs/review/PLAYTEST.md.
// Both stop at the same missed roll on the Paper Forecast. One skiff is whole.
// The other has one hull and an empty hold, so accepting the miss ends the flight.
//
//   node tools/playtest/flights.cjs full
//   node tools/playtest/flights.cjs worn
//
// Paste the printed line into the browser console on the game's page. It replaces
// the expedition saved in that browser, so use a private window.

const game = require("../../game.js");

// Skill, dice, then the Focus die when one was spent. Later rolls include training.
const flights = {
  full: [["rigger", [5, 4, 3]], ["listener", [5, 5]], ["pilot", [4, 5], 2], ["rigger", [3, 5, 4, 2]],
    ["rigger", [4, 4, 5, 3]], ["rigger", [2, 6, 4, 3]], ["rigger", [5, 3, 4, 4, 2]]],
  worn: [["rigger", [2, 3, 3]], ["pilot", [3, 2]], ["pilot", [4, 5], 2], ["rigger", [3, 1, 4, 2]],
    ["pilot", [4, 3]], ["listener", [2, 5]], ["rigger", [1, 2, 2, 1, 2]]]
};
const reading = ["listener", [3, 4]];

function roll(run, [skill, dice]) {
  let next = 0;
  return game.roll(run, skill, () => (dice[next++] - .5) / 6);
}

function fly(name) {
  let run = game.create("rigger", 2);
  for (const check of flights[name]) {
    const focus = check[2];
    run = roll(run, check);
    if (run.phase === "rescue") run = game.rescue(run, Boolean(focus), () => (focus - .5) / 6);
    run = game.advance(run);
    if (run.phase === "upgrade") run = game.upgrade(run, "rigger");
  }
  return roll(run, reading);
}

if (require.main === module) {
  const name = process.argv[2];
  if (!Object.hasOwn(flights, name)) throw new Error("Usage: node tools/playtest/flights.cjs full|worn");
  console.log(`localStorage.setItem("fallow-signal.campaign.v2", ${JSON.stringify(JSON.stringify(fly(name)))}); location.reload();`);
}
module.exports = { fly };
