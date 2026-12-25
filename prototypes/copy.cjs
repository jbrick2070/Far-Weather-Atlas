"use strict";

// What every playtest copy shares. A copy is made from the shipping files with
// exact edits. An edit that no longer matches its source stops the build. Each copy
// has its own rules version, save slot, commit journal and sound settings, so it
// can neither read nor write a real expedition.

const { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } = require("node:fs");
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

const banner = '<p class="playtest">';

// own is the name that every save, journal and setting of this copy starts with.
function separate(version, own) {
  return {
    "game.js": [
      ["version !== 1 && version !== 2", `version !== 1 && version !== ${version}`],
      ["if (version === 2) state.pending = null;", `if (version === ${version}) state.pending = null;`],
      ["state.version !== 2", `state.version !== ${version}`, 3],
      ["state.version === 2", `state.version === ${version}`],
      ["saved.version === 2", `saved.version === ${version}`, 2],
      ["![1, 2].includes(saved.version)", `saved.version !== ${version}`]
    ],
    "app.js": [
      ["version === 2", `version === ${version}`, 5],
      ["game.create(id.slice(5),2)", `game.create(id.slice(5),${version})`],
      ['"fallow-signal.sound.v1"', `"${own}.sound"`],
      ['"far-weather-atlas.music.v1"', `"${own}.music"`],
      ["restore: game.restore,", `restore: game.restore, keys: { ${version}: "${own}.campaign" }, counter: "${own}.commit",`],
      ["journal(() => window.indexedDB)", `journal(() => window.indexedDB, "${own}")`]
    ],
    "index.html": [
      ["<body>", `<body>\n  ${banner}Playtest copy. Your real expedition is saved elsewhere.</p>`]
    ],
    "styles.css": [
      [".save-alert { margin-bottom", ".playtest { margin: 0; padding: 6px 16px; background: #ffa56b; color: #101313; text-align: center; font-size: 13px; }\n.save-alert { margin-bottom"]
    ]
  };
}

// The changed files of a copy, by name.
function edit(version, own, rules) {
  const shared = separate(version, own);
  return Object.fromEntries([...new Set([...Object.keys(shared), ...Object.keys(rules)])].map(file =>
    [file, replace(read(file), [...(shared[file] || []), ...(rules[file] || [])], file)]));
}

// The files that the game's own server sends
const releaseFiles = () => read("server.cjs").match(/releaseFiles = new Set\(\[([^\]]*)\]\)/)[1].match(/[^"\s,]+/g);

function write(changed, folder) {
  // An unset shell variable arrives as "", which would mean the current folder.
  if (!folder) throw new Error("Name a folder for the playtest copy.");
  // The game's own folder has many spellings, but its page never has the banner.
  const page = path.join(folder, "index.html");
  if (existsSync(page) && !readFileSync(page, "utf8").includes(banner))
    throw new Error(`${folder} holds a page that is not a playtest copy. Choose another folder, so that nothing is overwritten.`);
  for (const file of [...releaseFiles(), "server.cjs"]) {
    const target = path.join(folder, file);
    mkdirSync(path.dirname(target), { recursive: true });
    if (changed[file]) writeFileSync(target, changed[file]);
    else cpSync(path.join(root, file), target);
  }
  return folder;
}

module.exports = { edit, write, releaseFiles };
