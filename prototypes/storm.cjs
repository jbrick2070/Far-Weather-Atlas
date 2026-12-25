"use strict";

// Playtest copies of the game with a storm over the final check. The game itself
// never loads any of this. docs/review/TRAINING.md has the measurements behind it.
//
//   storm        The first crossing gives odds of 60%, 40% and clear. The second
//                shows where the storm landed. It adds 8 to that skill's target.
//   storm-crew   Odds of 50%, 30% and 20%, and 7 points. A pass at the ferry, the
//                Pressure Line or the Paper Forecast also takes 2 off the final
//                target for the other two skills.
//
//   node prototypes/storm.cjs storm            write prototypes/build/storm
//   node prototypes/storm.cjs storm-crew <folder>
//
// copy.cjs makes the copy and keeps its saves apart from a real expedition. A
// crossing draws its part of the storm when the skiff enters it. The save keeps that
// draw, so loading a save never rolls the storm again.

const path = require("node:path");
const { edit, write, releaseFiles } = require("./copy.cjs");

// odds are in tenths. The versions follow the two forecast copies.
const kinds = {
  storm: { version: 5, finale: 16, odds: [6, 4, 0], rise: 8, ferry: 2 },
  "storm-crew": { version: 6, finale: 18, odds: [5, 3, 2], rise: 7, crew: 2 }
};
const ownName = kind => `far-weather-atlas.prototype.${kind}`;

function sources(kind) {
  if (!Object.hasOwn(kinds, kind)) throw new RangeError("Choose storm or storm-crew.");
  const { version, finale, odds, rise, ferry, crew } = kinds[kind];

  // The storm raises one target. Crew help, where the copy has it, lowers them.
  const stormTarget = `    if (scene.id === "broadcast" && choiceId === stormOver(state)) {
      check.target += ${rise};
      check.reason = (check.reason + " The storm is over this relay.").trim();
    }
`;
  const ferryBlock = `    const help = ferryApproaches[ferry.choiceId];
    if (scene.id === "broadcast" && ferry.success && choiceId === help.finalSkill) {
      check.target -= 1;
      check.reason = help.finalReason;
    }
`;
  const finalCheck = crew ? [
    ["    if (!ferry) return check;\n", `    if (scene.id === "broadcast") {
      const passes = crewHelp(state, choiceId);
      check.target -= ${crew} * passes;
      if (passes) check.reason = \`Crew help from \${passes} \${passes === 1 ? "pass" : "passes"}.\`;
    }
${stormTarget}    if (!ferry) return check;
`],
    [ferryBlock, ""],
    ["Take the iris and mast sketch (", "Take the iris sketch ("],
    ["Free a hand for the iris and receiver (", "Free a hand for the iris ("],
    ["Teach lamp signals for docking and the final flyover. A", "Teach lamp signals for docking. A"],
    ["marks the docking gap and the hinge under the broadcast mast.", "marks the docking gap."],
    ["offers to watch the station door and take the receiver at the relay.", "offers to watch the station door."],
    ["They practice a lamp signal for an open door, then one for a storm warning.", "They practice a lamp signal for an open door."]
  ] : [[ferryBlock, ferryBlock.replace("target -= 1", `target -= ${ferry}`) + stormTarget]];

  const rules = {
    "game.js": [
      [`if (version === ${version}) state.pending = null;`, `if (version === ${version}) { state.pending = null; state.storm = null; }`],
      ["  function face(rng) {", "  function face(rng, sides = 6) {"],
      ["Math.floor(n * 6) + 1", "Math.floor(n * sides) + 1"],
      ['scene.id === "broadcast" ? 17 :', `scene.id === "broadcast" ? ${finale} :`],
      ["  function preview(state, choiceId) {", `  // The first crossing draws the order of the odds. The second draws where the
  // storm lands, from one to ten.
  const stormRise = ${rise}, stormOdds = ${JSON.stringify(odds)};
  const stormOrders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]].map(order => order.map(i => skillIds[i]));
  function drift(storm, rng) {
    return storm ? { ...storm, roll: face(rng, 10) } : { order: face(rng), roll: null };
  }
  function stormOver(state) {
    if (!state.storm?.roll) return null;
    let left = state.storm.roll;
    return stormOrders[state.storm.order - 1].find((skill, i) => (left -= stormOdds[i]) <= 0);
  }
  // What the first crossing says, likeliest first. Null before it and after the storm lands.
  function stormForecast(state) {
    return state.storm && !state.storm.roll
      ? stormOrders[state.storm.order - 1].map((skill, i) => ({ skill, chance: stormOdds[i] / 10 })) : null;
  }
${crew ? `  const helpStops = ["lock", "front", "ledger"];
  function crewHelp(state, skill) {
    return state.log.filter(entry => entry.success && entry.choiceId !== skill && helpStops.includes(encounter(entry).id)).length;
  }
` : ""}
  function preview(state, choiceId) {`],
      ...finalCheck,
      ["  function advance(state) {", "  function advance(state, rng = Math.random) {"],
      ['if (sectorFinished) return { ...state, phase: "upgrade" };', 'if (sectorFinished) return { ...state, phase: "upgrade", storm: drift(state.storm, rng) };'],
      ["    let state = create(saved.specialty, saved.version);\n", `    let state = create(saved.specialty, saved.version);
    const draws = [[saved.storm?.order, 6], [saved.storm?.roll, 10]];
    const redraw = () => {
      const [n, sides] = draws.shift();
      if (!Number.isInteger(n) || n < 1 || n > sides) throw new Error("Invalid storm.");
      return (n - .5) / sides;
    };
`],
      ["        state = advance(state);\n", "        state = advance(state, redraw);\n"],
      ["        state.sector !== saved.sector || state.node !== saved.node) return null;", `        state.sector !== saved.sector || state.node !== saved.node ||
        ["order", "roll"].some(key => (state.storm?.[key] ?? null) !== (saved.storm?.[key] ?? null))) return null;`],
      ["const game = {", `const game = { stormOver, stormForecast, stormRise,${crew ? " helpStops, crewHelp," : ""}`]
    ],
    "flight-record.js": [
      ['    if (run.version === 1 || stops[turn].encounter.id !== "lock") return "";\n', '    if (stops[turn].encounter.id !== "lock") return "";\n    run = { ...run, storm: null };\n'],
      ...(crew ? [
        ["      const visit = { ...run, sector: station, node };\n", '      if (encounter.id === "broadcast") return;\n      const visit = { ...run, sector: station, node };\n'],
        ["  function pending(run) {", `  // Every display of the Focus decision and the log show refill.
  function pending(run) {
    const check = missed(run);
    return { ...check, refill: [check.refill, helpAhead(run)].filter(Boolean).join(" ") };
  }
  function helpAhead(run) {
    return game.helpStops.includes(game.encounter(run).id) ? "A pass here takes ${crew} off the final target for the other two skills." : "";
  }
  function missed(run) {`],
        ["  function decision(run, entry) {", `  function helped(run, turn) {
    if (!game.helpStops.includes(stops[turn].encounter.id) || !run.log[turn].success) return "";
    const others = game.specialties.filter(role => role.id !== run.log[turn].choiceId).map(role => role.name);
    return \`This pass takes ${crew} off the final target for \${others.join(" and ")}.\`;
  }

  function decision(run, entry) {`]
      ] : []),
      ["  function decision(run, entry) {", `  // The storm in one sentence, from the forecast or from where it landed.
  function forecastText(run) {
    return game.stormForecast(run).map(({ skill, chance }) => \`\${roleName(skill)} \${chance ? percent(chance) : "clear"}\`).join(", ");
  }
  function stormText(run) {
    const over = game.stormOver(run);
    return over ? \`The storm has settled over the \${roleName(over)}'s relay.\` : run.storm ? \`Storm forecast: \${forecastText(run)}.\` : "";
  }
  function stormAt(run, turn) {
    if (turn === 2 && run.storm) return \`The first crossing gave the storm forecast. \${forecastText({ ...run, storm: { ...run.storm, roll: null } })}.\`;
    if (turn === 5 && run.storm?.roll) return \`At the second crossing the storm settled over the \${roleName(game.stormOver(run))}'s relay.\`;
    return "";
  }
  // What to keep in mind while choosing an approach. The final check shows its own targets.
  function outlook(run) {
    const { id } = game.encounter(run), last = game.sectors[station].encounters.length - 1;
    if (id === "broadcast") return "";
    const targets = game.specialties.map(role =>
      \`\${role.name} \${game.preview({ ...run, sector: station, node: last }, role.id).target}\`).join(", ");
    return [stormText(run), run.storm?.roll && \`Final targets: \${targets}.\`,
      ${crew ? "helpAhead(run)" : `""`}].filter(Boolean).join(" ");
  }

${crew ? `  // The low headset panel holds three lines, so its final check puts the reasons in one.
  function finalText(run) {
    const helped = game.specialties.map(role => [role.name, ${crew} * game.crewHelp(run, role.id)]).filter(([, help]) => help);
    return \`The storm is over the \${roleName(game.stormOver(run))}'s relay.\` +
      (helped.length ? \` Crew help lowers \${helped.map(([name, help]) => \`\${name} by \${help}\`).join(", ")}.\` : "");
  }
` : ""}
  function decision(run, entry) {`],
      ["facts: [decision(run, entry), carried(run, turn)]", `facts: [decision(run, entry), carried(run, turn),${crew ? " helped(run, turn)," : ""} stormAt(run, turn)]`],
      ...(crew ? [["At the ferry, each approach can earn help with docking at the station and with one way to send the final warning. The approach cards show what you can bring along. The flight log records what you earned.",
        `At the ferry, each approach can earn help with docking at the station. A pass at the ferry, The Pressure Line or The Paper Forecast also takes ${crew} off the final target for the other two skills. The flight log records what you earned.`]] : []),
      // The headset's guide has no room for another subject.
      ["Train at each crossing", "Train and watch the storm"],
      ["never hold more than two.", `never hold more than two. The final check tests one skill, and you choose which. At the first crossing you see how likely the storm is to settle over each skill's relay. At the second you see where it settled. It adds ${rise} to that skill's final target.`],
      ["const record = {", `const record = { stormText, forecastText, outlook,${crew ? " finalText," : ""}`]
    ],
    // Two tabs that enter a crossing at the same moment each draw a storm.
    "save-slots.js": [
      ["    if (trainedApart) return shared > 0;\n", `    const stormsApart = ["order", "roll"].some(key => a.storm?.[key] && b.storm?.[key] && a.storm[key] !== b.storm[key]);
    if (trainedApart || stormsApart) return shared > 0;
`]
    ],
    "app.js": [
      ["    const body = `Ahead lies ${sectors[sector].name}. Add a permanent die to one skill${refill}. ${timing}`;",
        `    const uncertain = game.stormForecast(state);
    const storm = uncertain
      ? \`A storm will settle over one skill's relay and add ${rise} to its final target. Forecast: \${record.forecastText(state)}. You will see where it lands at the next crossing.${crew ? ` A pass at the ferry, The Pressure Line or The Paper Forecast takes ${crew} off the final target for the other two skills.` : ""}\`
      : \`\${record.stormText(state)} That adds ${rise} to its final target.\`;
    const body = \`\${storm} Ahead lies \${sectors[sector].name}. Add a permanent die to one skill\${refill}. \${timing}\`;`],
      ["      const chance = pool => record.percent(game.passChance(pool, relay.target));\n", `      const chance = (pool, extra = 0) => record.percent(game.passChance(pool, relay.target + extra));
      const risk = uncertain?.find(entry => entry.skill === id).chance;
      const under = !uncertain ? "." : risk ? \`, or \${relay.target + game.stormRise} under the storm (\${record.percent(risk)}).\` : ". The storm will miss it.";
`],
      ["`Final target ${record.targetRange(relay)}.`, relay.reason,", `\`Final target \${record.targetRange(relay)}\${under}\`, ${crew ? "!uncertain && " : ""}relay.reason,`],
      ["        `Chance ${chance(state.skills[id])} → ${chance(relay.pool)} before Focus.`]", `        risk
          ? \`Chance before Focus: clear \${chance(state.skills[id])} → \${chance(relay.pool)}, stormed \${chance(state.skills[id], game.stormRise)} → \${chance(relay.pool, game.stormRise)}.\`
          : \`Chance \${chance(state.skills[id])} → \${chance(relay.pool)} before Focus.\`]`],
      ['    return `<div class="section-head"><h2>Choose an approach</h2>${focusButton}</div>${hint}${status}<div class="action-list">',
        '    const outlook = record.outlook(state);\n    const storm = outlook ? `<p class="storm">${icon("pulse")}<span>${esc(outlook)}</span></p>` : "";\n    return `<div class="section-head"><h2>Choose an approach</h2>${focusButton}</div>${hint}${status}${storm}<div class="action-list">'],
      ['body:[e.description,...reasons].join(" ")',
        `body:[e.description,record.outlook(state),${crew ? '...(e.id === "broadcast" ? [record.finalText(state)] : reasons)' : "...reasons"}].filter(Boolean).join(" ")`]
    ],
    "styles.css": [
      [".save-alert { margin-bottom", ".storm { display: flex; gap: 9px; margin: 0 0 12px; padding: 9px 12px; border-left: 3px solid #ffa56b; font-size: 14px; line-height: 1.5; }\n.storm svg { flex: none; width: 17px; height: 17px; margin-top: 2px; }\n.save-alert { margin-bottom"]
    ]
  };
  return edit(version, ownName(kind), rules);
}

const build = (kind, folder) => write(sources(kind), folder ?? path.join(__dirname, "build", kind));

if (require.main === module) {
  const [kind, folder] = process.argv.slice(2);
  const written = build(kind, folder && path.resolve(folder));
  console.log(`Wrote ${written}\nPlay it with: node "${path.join(written, "server.cjs")}" --port ${4180 + kinds[kind].version}`);
}
module.exports = { kinds, sources, build, releaseFiles, campaignKey: kind => ownName(kind) + ".campaign" };
