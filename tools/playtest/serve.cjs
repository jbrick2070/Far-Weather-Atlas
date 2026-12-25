"use strict";

// Serves the playtest in docs/review/PLAYTEST.md. Every flight opens from a link.
//
//   node tools/playtest/serve.cjs
//   node tools/playtest/serve.cjs --port 4190
//
// It has its own address, so the browser keeps its saves apart from the real game.
// It is only reachable from this computer. The game itself never uses this file.

const http = require("node:http");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { sources, releaseFiles, campaignKey } = require("../../prototypes/forecast.cjs");
const storm = require("../../prototypes/storm.cjs");
const { fly } = require("./flights.cjs");
const root = path.join(__dirname, "../..");
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".webp": "image/webp", ".mp3": "audio/mpeg" };

const served = releaseFiles();
const skiffs = ["full", "worn"];
const games = {
  "part-1": { edits: {}, slot: "fallow-signal.campaign.v2", flights: skiffs },
  "part-2-copy-3": { edits: sources(3), slot: campaignKey(3), copy: 3, flights: skiffs },
  "part-2-copy-4": { edits: sources(4), slot: campaignKey(4), copy: 4, flights: skiffs },
  ...Object.fromEntries(Object.keys(storm.kinds).map(kind =>
    [kind, { edits: storm.sources(kind), slot: storm.campaignKey(kind), copy: kind, flights: ["own", "clear"] }]))
};
const page = body => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Playtest</title><style>body { font: 18px/1.6 system-ui, sans-serif; max-width: 34em; margin: 3em auto; padding: 0 1em; }</style>${body}</html>`;

function menu() {
  const links = name => games[name].flights.map(flight => `<a href="/${name}/${flight}">${flight}</a>`).join(" · ");
  return page(`<h1>Playtest flights</h1><p>Open a flight before you hand over the screen. It replaces the last one.</p>
<p>Part 1, reading a check: ${links("part-1")}</p>
<p>Part 2, 3-point copy: ${links("part-2-copy-3")}</p>
<p>Part 2, 4-point copy: ${links("part-2-copy-4")}</p>
<h2>The storm</h2><p>Play a whole expedition. Each copy keeps its own save.</p>
<p><a href="/storm/">Storm forecast</a></p>
<p><a href="/storm-crew/">Storm forecast with crew help</a></p>
<p>Part 3, storm forecast: ${links("storm")}</p>
<p>With crew help, not part of the test: ${links("storm-crew")}</p>`);
}

function load({ slot, copy }, flight) {
  const run = JSON.stringify(JSON.stringify(fly(flight, copy)));
  return page(`<p>Loading the flight.</p><script>localStorage.setItem("${slot}", ${run}); location.replace("./");</script>`);
}

function answer(address) {
  if (address === "/") return { type: ".html", body: menu() };
  const [, name, file] = address.match(/^\/([\w-]+)\/(.*)$/) || [];
  if (!Object.hasOwn(games, name)) return null;
  const entry = games[name];
  if (entry.flights.includes(file)) return { type: ".html", body: load(entry, file) };
  const asset = file || "index.html";
  if (!served.includes(asset)) return null;
  return { type: path.extname(asset), body: entry.edits[asset] ?? readFileSync(path.join(root, asset)) };
}

function serve(request, response) {
  const address = request.url.split("?", 1)[0];
  // Without the slash, the page would look for its files one level too high.
  if (Object.hasOwn(games, address.slice(1))) { response.writeHead(302, { Location: address + "/" }).end(); return; }
  const found = request.method === "GET" && answer(address);
  if (!found) { response.writeHead(404).end("Not found."); return; }
  const text = [".html", ".css", ".js"].includes(found.type) ? "; charset=utf-8" : "";
  response.writeHead(200, { "Content-Type": types[found.type] + text, "Cache-Control": "no-store" }).end(found.body);
}

function start(options) {
  const [, given] = options.join(" ").match(/^--port[ =](\d{1,5})$/) || [], port = Number(given ?? 4180);
  if ((options.length && !given) || port < 1 || port > 65535) throw new Error("Usage: node tools/playtest/serve.cjs --port 4180");
  if (port === 4173) throw new Error("Port 4173 is the game's own. The playtest would replace the expedition saved there.");
  http.createServer(serve)
    .on("error", error => { console.error(`Could not start the playtest on port ${port}: ${error.message}`); process.exitCode = 1; })
    .listen(port, "127.0.0.1", () => console.log(`Open the playtest at http://127.0.0.1:${port}/`));
}

if (require.main === module) {
  try { start(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { serve };
