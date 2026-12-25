"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");
const game = require("../../game.js");
const record = require("../../flight-record.js");
const { fly, copyRules } = require("./flights.cjs");
const { serve } = require("./serve.cjs");
const { sources, releaseFiles } = require("../../prototypes/forecast.cjs");
const storm = require("../../prototypes/storm.cjs");
const { solve, rules: measured } = require("../balance/training.cjs");

test("the comprehension flights share one missed roll and differ only in what a miss costs", () => {
  const full = fly("full"), worn = fly("worn");
  for (const run of [full, worn]) {
    assert.deepEqual(game.restore(JSON.parse(JSON.stringify(run))), run);
    const check = record.pending(run);
    assert.equal(game.encounter(run).id, "ledger");
    assert.equal(`${check.shortfall} short. ${check.odds}.`, "5 short. 33% chance with 1 Focus.");
    assert.equal(run.focus, 2);
    // Both later finals ask why the target changed, for the same reason.
    const final = game.preview(game.advance(game.rescue(run, true, () => .9)), "rigger");
    assert.deepEqual([final.target, final.reason], [16, "The ferry's sketch locates the mast hinge."]);
  }
  assert.deepEqual([full.hull, full.supplies, worn.hull, worn.supplies], [6, 6, 1, 0]);
  assert.equal(record.pending(full).acceptDetail, "Lose 1 supply. Keep your Focus.");
  assert.match(record.pending(worn).acceptDetail, /^Accepting this miss wrecks the skiff\./);
});

test("the playtest copies offer one training choice to two skiffs in different shape", () => {
  for (const benefit of [3, 4]) {
    const rules = copyRules(benefit), [full, worn] = ["full", "worn"].map(name => fly(name, benefit));
    for (const run of [full, worn]) {
      assert.deepEqual(rules.restore(JSON.parse(JSON.stringify(run))), run);
      assert.deepEqual([run.phase, run.sector, run.upgrades], ["upgrade", 1, ["rigger"]]);
      assert.deepEqual(run.skills, full.skills);
      assert.equal(run.log[2].choiceId, "pilot");
      assert.equal(run.log[2].success, true, "The ferry gives both flights the same help");
    }
    assert.ok(full.hull - worn.hull >= 3 && full.supplies - worn.supplies >= 3, [full, worn].map(run => [run.hull, run.supplies]).join(" and "));
  }
});

test("the storm flights differ only in the storm, and the storm changes the best lesson", () => {
  const best = {};
  for (const [kind, name] of [["storm", "Storm forecast 60 / 40 / clear"], ["storm-crew", "50 / 30 / 20 with crew help, final target 18"]]) {
    const rules = copyRules(kind), [own, clear] = ["own", "clear"].map(flight => fly(flight, kind));
    for (const run of [own, clear]) {
      assert.deepEqual(rules.restore(JSON.parse(JSON.stringify(run))), run);
      assert.deepEqual([run.phase, run.sector, run.upgrades], ["upgrade", 0, []]);
    }
    assert.deepEqual({ ...own, storm: null }, { ...clear, storm: null });
    assert.deepEqual([own, clear].map(run => rules.stormForecast(run).map(entry => entry.skill)), [["pilot", "rigger", "listener"], ["rigger", "listener", "pilot"]]);
    // Both flights send the Pilot to the ferry.
    const crossings = solve(0, measured.find(rule => rule[0] === name)[1], { force: [2, 0] }).crossings();
    // Good play reaches this crossing in other shape too. The best lesson is the same for every skiff.
    best[kind] = [own, clear].map(({ storm: { order } }) => {
      const here = crossings.filter(({ run }) => run.turn === 3 && run.aid === 1 && run.x % 16 === order);
      const lessons = here.map(item => [...item.lessons].sort((a, b) => b.value - a.value));
      assert.ok(here.length && lessons.every(([first, second]) => first.value - second.value > .01), `${kind} ${order}`);
      return [...new Set(lessons.map(([first]) => first.skill))].join();
    });
  }
  assert.deepEqual(best, { storm: ["1", "0"], "storm-crew": ["2", "0"] });
});

test("the printed line loads the flight and nothing else", () => {
  for (const [options, slot, run] of [
    [["worn"], "fallow-signal.campaign.v2", fly("worn")],
    [["full", "4"], "far-weather-atlas.prototype.forecast-4.campaign", fly("full", 4)],
    [["own", "storm"], "far-weather-atlas.prototype.storm.campaign", fly("own", "storm")]
  ]) {
    const line = execFileSync(process.execPath, [require.resolve("./flights.cjs"), ...options], { encoding: "utf8" });
    const stored = {};
    new Function("localStorage", "location", line)({ setItem(key, value) { stored[key] = value; } }, { reload() {} });
    assert.deepEqual(Object.keys(stored), [slot]);
    assert.deepEqual(JSON.parse(stored[slot]), run);
  }
});

test("a mistyped copy never loads into the real game's save", () => {
  for (const options of [["full", "strom"], ["worn", "storm-crw"], ["full", "0"], ["full", ""], ["own", "3"], ["full", "storm"], ["own"]]) {
    const { status, stdout, stderr } = spawnSync(process.execPath, [require.resolve("./flights.cjs"), ...options], { encoding: "utf8" });
    assert.deepEqual([status, stdout], [1, ""], options.join(" "));
    assert.match(stderr, /Usage: /);
  }
});

test("the playtest server opens every flight and serves the game unchanged", async t => {
  const server = http.createServer(serve);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  // A failed check can leave a request open, and the run would wait for it.
  t.after(() => { server.close(); server.closeAllConnections(); });
  const get = async path => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`);
    return { status: response.status, text: await response.text() };
  };

  const links = [...(await get("/")).text.matchAll(/href="([^"]+)"/g)].map(match => match[1]);
  assert.equal(links.length, 12);
  for (const link of links) {
    const [, part, name] = link.split("/"), copy = Object.hasOwn(storm.kinds, part) ? part : Number(part.match(/copy-(\d)/)?.[1]) || undefined;
    if (!name) { assert.match((await get(link)).text, /class="playtest"/); continue; }
    const script = (await get(link)).text.match(/<script>(.*)<\/script>/)[1], stored = {}, visited = [];
    new Function("localStorage", "location", script)({ setItem(key, value) { stored[key] = value; } }, { replace(to) { visited.push(to); } });
    assert.deepEqual(visited, ["./"]);
    assert.deepEqual(Object.keys(stored), [!copy ? "fallow-signal.campaign.v2" : `far-weather-atlas.prototype.${copy === part ? copy : "forecast-" + copy}.campaign`]);
    assert.deepEqual(JSON.parse(Object.values(stored)[0]), fly(name, copy), link);
  }

  // Unlike fetch, this sends the path exactly as written.
  const raw = path => new Promise((resolve, reject) => http.get({ port: server.address().port, host: "127.0.0.1", path }, response => {
    const parts = [];
    response.on("data", part => parts.push(part)).on("end", () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(parts) }));
  }).on("error", reject));
  for (const file of releaseFiles()) {
    const { status, body } = await raw(`/part-1/${file}?v=1`);
    assert.ok(status === 200 && body.equals(readFileSync(path.join(__dirname, "../..", file))), file);
  }
  for (const benefit of [3, 4]) for (const [file, text] of Object.entries(sources(benefit))) {
    assert.equal((await get(`/part-2-copy-${benefit}/${file}`)).text, text, file);
  }
  for (const kind of Object.keys(storm.kinds)) for (const [file, text] of Object.entries(storm.sources(kind)))
    assert.equal((await get(`/${kind}/${file}`)).text, text, file);
  assert.deepEqual([(await raw("/part-1")).status, (await raw("/part-1")).headers.location], [302, "/part-1/"]);
  for (const path of ["/part-1/server.cjs", "/part-1/../package.json", "/part-1/%2e%2e/package.json", "/part-3/", "/part-1/full/x", "/part-1/own", "/storm/full", "/constructor/", "/.git/config"]) {
    assert.equal((await raw(path)).status, 404, path);
  }
  const usage = "Usage: node tools/playtest/serve.cjs --port 4180";
  const taken = "Port 4173 is the game's own. The playtest would replace the expedition saved there.";
  for (const [message, ...options] of [[usage, "4190"], [usage, "--port", "x"], [usage, "--port", "70000"], [taken, "--port", "4173"]]) {
    const { status, stderr } = spawnSync(process.execPath, [require.resolve("./serve.cjs"), ...options], { encoding: "utf8", timeout: 10000 });
    assert.deepEqual([status, stderr.trim()], [1, message]);
  }
});
