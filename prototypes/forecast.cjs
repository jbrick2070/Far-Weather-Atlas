"use strict";

// A playtest copy of the game with one extra rule. A trained skill that reads the
// Paper Forecast takes three or four points off the final target for a different
// trained skill. The game itself never loads any of this.
//
//   node prototypes/forecast.cjs 3          write prototypes/build/forecast-3
//   node prototypes/forecast.cjs 4 <folder>
//
// copy.cjs makes the copy and keeps its saves apart from a real expedition.

const path = require("node:path");
const { edit, write, releaseFiles } = require("./copy.cjs");

const ownName = benefit => `far-weather-atlas.prototype.forecast-${benefit}`;

function sources(benefit) {
  if (benefit !== 3 && benefit !== 4) throw new RangeError("The prototype compares a benefit of 3 or 4.");
  // The rules version is the benefit, so a save always replays under its own rule.
  const version = benefit;
  const rules = {
    "game.js": [
      ["  function preview(state, choiceId) {", `  // The skill that the forecast helps at the final check, if any.
  function forecastHelp(state) {
    const reading = pastCheck(state, "ledger");
    if (!reading?.success || !state.upgrades.includes(reading.choiceId)) return null;
    return state.upgrades.find(skill => skill !== reading.choiceId) || null;
  }

  function preview(state, choiceId) {`],
      ["    const check = { pool: pool(state, choice.skill), baseTarget,",
        `    if (scene.id === "ledger" && state.upgrades.includes(choiceId) && state.upgrades.some(skill => skill !== choiceId)) {
      const other = specialties.find(role => role.id === state.upgrades.find(skill => skill !== choiceId)).name;
      pattern += \` A pass takes ${benefit} off \${other}'s final target.\`;
    }
    const check = { pool: pool(state, choice.skill), baseTarget,`],
      ["      check.reason = help.finalReason;\n    }\n", `      check.reason = help.finalReason;
    }
    if (scene.id === "broadcast" && choiceId === forecastHelp(state)) {
      check.target -= ${benefit};
      check.reason = (check.reason + " The forecast marks the moment to send.").trim();
    }
`],
      ["const game = {", "const game = { forecastHelp,"]
    ],
    "flight-record.js": [
      ['    if (run.version === 1 || stops[turn].encounter.id !== "lock") return "";\n', `    if (stops[turn].encounter.id === "ledger") {
      const helped = game.forecastHelp(run);
      return helped ? \`The forecast takes ${benefit} off \${roleName(helped)}'s target at The Last Window.\` : "";
    }
    if (stops[turn].encounter.id !== "lock") return "";
    run = { ...run, log: run.log.slice(0, 7) };
`],
      ['The flight log records what you earned." }', `The flight log records what you earned." },
      { icon: "listener", title: "Time the final warning",
        body: "Train two different skills. If one of them reads the Paper Forecast, the final target drops by ${benefit} for the other. A miss leaves the target where it was." }`]
    ],
    "app.js": [
      ["one skill${refill}. ${timing}`;", `one skill\${refill}. Train two skills and one can read the Paper Forecast to take ${benefit} off the other's final target. \${timing}\`;`],
      ["before Focus.`].filter(", `before Focus.\`,
        bestSplit(trained, id, relay)].filter(`],
      ["    const options = game.specialties.map(", `    // Either trained skill can read the forecast. Show the order with the better finish.
    function bestSplit(trained, id, relay) {
      const other = state.upgrades[0];
      if (!other || other === id) return "";
      const chance = check => game.passChance(check.pool, check.target - ${benefit});
      const swapped = forecast(trained, other, "broadcast");
      const [reader, sender, check] = chance(swapped) > chance(relay) ? [id, other, swapped] : [other, id, relay];
      return \`If \${labelSkill(reader)} passes the forecast, \${labelSkill(sender)} \${record.percent(chance(check))}.\`;
    }
    const options = game.specialties.map(`]
    ]
  };
  return edit(version, ownName(benefit), rules);
}

const build = (benefit, folder = path.join(__dirname, "build", "forecast-" + benefit)) => write(sources(benefit), folder);

if (require.main === module) {
  const [benefit, folder] = process.argv.slice(2);
  const written = build(Number(benefit), folder && path.resolve(folder));
  console.log(`Wrote ${written}\nPlay it with: node "${path.join(written, "server.cjs")}" --port ${4180 + Number(benefit)}`);
}
module.exports = { sources, build, releaseFiles, campaignKey: benefit => ownName(benefit) + ".campaign" };
