"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");
const game = require("./game.js");
const window = {};
runInNewContext(readFileSync(join(__dirname,"victory-atlas.js"),"utf8"),{window});
const atlas = window.VictoryAtlas;

test("the atlas preserves every logged stop, approach and missed check across a reload", () => {
  const log = game.sectors.flatMap((sector,i) => sector.encounters.map((scene,j) => ({
    sector:i, skill:scene.choices[j].skill, success:j !== 1
  })));
  const chart = atlas.create(log);
  assert.deepEqual(chart,atlas.create(JSON.parse(JSON.stringify(log))));
  assert.equal(chart.route.length,log.length+1);
  for (const [i,entry] of log.entries()) {
    const stop = chart.route[i+1];
    assert.equal(stop.passed,entry.success);
    assert.equal(stop.sector,entry.sector);
    assert.ok(stop.x > chart.route[i].x);
  }
  const changed = atlas.create(log.map((entry,i) => i === 2 ? {...entry,skill:"pilot",success:!entry.success} : entry));
  assert.notEqual(changed.route[3].y,chart.route[3].y);
  assert.notDeepEqual(changed.links,chart.links);
});

test("each relay receives the warning before passing it on and the final echo fits the cue", () => {
  const chart = atlas.create([{skill:"rigger",success:true,sector:2}]);
  const arrived = new Map([[chart.route.at(-1),0]]);
  for (const link of chart.links) {
    assert.ok(link.start > arrived.get(link.from));
    assert.ok(link.end > link.start);
    assert.ok(link.end + 530 <= atlas.duration);
    arrived.set(link.to,link.end);
  }
  for (const p of arrived.keys()) {
    const children = chart.links.filter(link => link.from === p);
    assert.ok(children.length === 0 || children.length === 2);
  }
  assert.equal(chart.links.length,30);
});
