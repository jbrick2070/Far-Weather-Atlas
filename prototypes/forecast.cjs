"use strict";

// A playtest copy of the game with one extra rule. A trained skill that reads the
// Paper Forecast takes three or four points off the final target for a different
// trained skill. The game itself never loads any of this.
//
//   node prototypes/forecast.cjs 3          write prototypes/build/forecast-3
//   node prototypes/forecast.cjs 4 <folder>
//
// The copy is made from the shipping files with the exact edits below. An edit
// that no longer matches its source stops the build. The copy has its own rules
// version, save slot, commit journal and sound settings, so it can neither read
// nor write a real expedition.

const { cpSync, mkdirSync, readFileSync, writeFileSync } = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const read = file => readFileSync(path.join(root, file), "utf8").replaceAll("\r\n", "\n");

function replace(text, edits, file) {
  for (const [from, to, count = 1] of edits) {
    const found = text.split(from).length - 1;
    if (found !== count) throw new Error(`${file} has ${found} of ${count} expected: ${from}`);
    text = text.replaceAll(from, () => to);
  }
  return text;
}

const ownName = benefit => `far-weather-atlas.prototype.forecast-${benefit}`;

function sources(benefit) {
  if (benefit !== 3 && benefit !== 4) throw new RangeError("The prototype compares a benefit of 3 or 4.");
  // The rules version is the benefit, so a save always replays under its own rule.
  const version = benefit;
  const own = ownName(benefit);
  const edits = {
    "game.js": [
      ["version !== 1 && version !== 2", `version !== 1 && version !== ${version}`],
      ["if (version === 2) state.pending = null;", `if (version === ${version}) state.pending = null;`],
      ["state.version !== 2", `state.version !== ${version}`, 3],
      ["state.version === 2", `state.version === ${version}`],
      ["saved.version === 2", `saved.version === ${version}`, 2],
      ["![1, 2].includes(saved.version)", `saved.version !== ${version}`],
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
      ["version === 2", `version === ${version}`, 5],
      ["game.create(id.slice(5),2)", `game.create(id.slice(5),${version})`],
      ['"fallow-signal.sound.v1"', `"${own}.sound"`],
      ['"far-weather-atlas.music.v1"', `"${own}.music"`],
      ["restore: game.restore,", `restore: game.restore, keys: { ${version}: "${own}.campaign" }, counter: "${own}.commit",`],
      ["journal(() => window.indexedDB)", `journal(() => window.indexedDB, "${own}")`],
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
    ],
    "index.html": [
      ["<body>", `<body>\n  <p class="playtest">Playtest copy. The Paper Forecast is worth ${benefit}. Your real expedition is saved elsewhere.</p>`]
    ],
    "styles.css": [
      [".save-alert { margin-bottom", ".playtest { margin: 0; padding: 6px 16px; background: #ffa56b; color: #101313; text-align: center; font-size: 13px; }\n.save-alert { margin-bottom"]
    ]
  };
  return Object.fromEntries(Object.entries(edits).map(([file, list]) => [file, replace(read(file), list, file)]));
}

// The files that the game's own server sends
const releaseFiles = () => read("server.cjs").match(/releaseFiles = new Set\(\[([^\]]*)\]\)/)[1].match(/[^"\s,]+/g);

function build(benefit, folder = path.join(__dirname, "build", "forecast-" + benefit)) {
  const changed = sources(benefit);
  for (const file of [...releaseFiles(), "server.cjs"]) {
    const target = path.join(folder, file);
    mkdirSync(path.dirname(target), { recursive: true });
    if (changed[file]) writeFileSync(target, changed[file]);
    else cpSync(path.join(root, file), target);
  }
  return folder;
}

if (require.main === module) {
  const [benefit, folder] = process.argv.slice(2);
  const written = build(Number(benefit), folder && path.resolve(folder));
  console.log(`Wrote ${written}\nPlay it with: node "${path.join(written, "server.cjs")}" --port ${4180 + Number(benefit)}`);
}
module.exports = { sources, build, releaseFiles, campaignKey: benefit => ownName(benefit) + ".campaign" };
