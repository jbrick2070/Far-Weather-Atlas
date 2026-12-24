"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const game = require("../../game.js");
const record = require("../../flight-record.js");
const { fly } = require("./flights.cjs");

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

test("the printed line loads the flight and nothing else", () => {
  const line = execFileSync(process.execPath, [require.resolve("./flights.cjs"), "worn"], { encoding: "utf8" });
  const stored = {};
  new Function("localStorage", "location", line)({ setItem(key, value) { stored[key] = value; } }, { reload() {} });
  assert.deepEqual(Object.keys(stored), ["fallow-signal.campaign.v2"]);
  assert.deepEqual(JSON.parse(stored["fallow-signal.campaign.v2"]), fly("worn"));
});
