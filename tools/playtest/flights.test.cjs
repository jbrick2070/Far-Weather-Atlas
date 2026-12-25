"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { readFileSync } = require("node:fs");
const { execFileSync } = require("node:child_process");
const game = require("../../game.js");
const record = require("../../flight-record.js");
const { fly, copyRules } = require("./flights.cjs");
const { serve } = require("./serve.cjs");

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

test("the printed line loads the flight and nothing else", () => {
  for (const [options, slot, run] of [
    [["worn"], "fallow-signal.campaign.v2", fly("worn")],
    [["full", "4"], "far-weather-atlas.prototype.forecast-4.campaign", fly("full", 4)]
  ]) {
    const line = execFileSync(process.execPath, [require.resolve("./flights.cjs"), ...options], { encoding: "utf8" });
    const stored = {};
    new Function("localStorage", "location", line)({ setItem(key, value) { stored[key] = value; } }, { reload() {} });
    assert.deepEqual(Object.keys(stored), [slot]);
    assert.deepEqual(JSON.parse(stored[slot]), run);
  }
});

test("the playtest server opens every flight and serves the game unchanged", async t => {
  const server = http.createServer(serve);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const get = async path => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`);
    return { status: response.status, text: await response.text() };
  };

  const links = [...(await get("/")).text.matchAll(/href="([^"]+)"/g)].map(match => match[1]);
  assert.equal(links.length, 6);
  for (const link of links) {
    const [, part, name] = link.split("/"), benefit = Number(part.match(/copy-(\d)/)?.[1]) || undefined;
    const script = (await get(link)).text.match(/<script>(.*)<\/script>/)[1], stored = {}, visited = [];
    new Function("localStorage", "location", script)({ setItem(key, value) { stored[key] = value; } }, { replace(to) { visited.push(to); } });
    assert.deepEqual(visited, ["./"]);
    assert.deepEqual(Object.keys(stored), [benefit ? `far-weather-atlas.prototype.forecast-${benefit}.campaign` : "fallow-signal.campaign.v2"]);
    assert.deepEqual(JSON.parse(Object.values(stored)[0]), fly(name, benefit), link);
  }

  const shipped = file => readFileSync(require.resolve("../../" + file), "utf8");
  assert.equal((await get("/part-1/?v=1")).text, shipped("index.html"));
  assert.equal((await get("/part-1/game.js")).text, shipped("game.js"));
  assert.match((await get("/part-2-copy-3/")).text, /Playtest copy\. The Paper Forecast is worth 3\./);
  for (const path of ["/part-1/server.cjs", "/part-1/../package.json", "/part-3/", "/part-1/full/x", "/constructor/"]) {
    assert.equal((await get(path)).status, 404, path);
  }
});
