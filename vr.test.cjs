"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");

function readPlate(file) {
  const plate = readFileSync(join(__dirname, "assets", file));
  assert.equal(plate.toString("ascii", 0, 4), "RIFF");
  assert.equal(plate.toString("ascii", 8, 12), "WEBP");
  assert.equal(plate.readUInt32LE(4), plate.length - 8);
  return plate;
}

function checkLandmark(plates, meshFile, name) {
  plates.forEach(readPlate);
  const window = {};
  runInNewContext(readFileSync(join(__dirname, "assets", meshFile), "utf8"), { window });
  const points = Buffer.from(window[name].vertices, "base64");
  const faces = Buffer.from(window[name].triangles, "base64");
  assert.ok(points.length > 0 && faces.length > 0);
  assert.equal(points.length % 6, 0);
  assert.equal(faces.length % 9, 0);
  const vertexCount = points.length / 6;
  for (let i = 0; i < faces.length; i += 9) {
    const indices = [0, 2, 4].map(offset => faces.readUInt16LE(i + offset));
    assert.equal(new Set(indices).size, 3, `Collapsed triangle at byte ${i}`);
    assert.ok(indices.every(index => index < vertexCount), `Invalid vertex at byte ${i}`);
  }
  return {asset:window[name],triangles:faces.length/9};
}

test("the offline ferry artwork includes a WebP plate and complete indexed triangles", () => {
  checkLandmark(["ferry-rail.webp"], "ferry-mesh.js", "FerryMesh");
});

test("the offline weather buoy has desktop and phone plates and complete indexed triangles", () => {
  const {asset,triangles} = checkLandmark(["silent-buoy.webp", "silent-buoy-phone.webp"],"buoy-mesh.js","BuoyMesh");
  const {first,count} = asset.pouch;
  assert.ok(Number.isInteger(first) && first > 0);
  assert.ok(Number.isInteger(count) && count > 0 && first+count < triangles);
});

test("the six formerly shared encounters have distinct desktop and phone plates", () => {
  const encounterIds = ["threads","bowls","tender","iris","ledger","broadcast"];
  const files = encounterIds.flatMap(id => [`${id}.webp`,`${id}-phone.webp`]);
  const plates = files.map(readPlate);
  assert.equal(new Set(plates.map(plate => plate.toString("base64"))).size,files.length);
});

test("the station keeps a distinct settled exterior for each warning route", () => {
  const window = {};
  runInNewContext(readFileSync(join(__dirname,"assets","needle-station.js"),"utf8"),{window});
  const station = window.NeedleStation;
  for (const expanded of [false,true]) {
    const samples = [null,"pilot","rigger","listener"].map(skill => {
      const values = station.geometry("broadcast",expanded,skill);
      assert.ok(values.length % 18 === 0 && values.length > 0);
      assert.ok(values.every(Number.isFinite));
      return Buffer.from(values.buffer).toString("base64");
    });
    assert.equal(new Set(samples).size,4);
  }
  assert.deepEqual(station.geometry("iris"),station.geometry("iris",false,"rigger"));
});

test("the Pressure Line ships distinct approach and settled frames at both sizes", () => {
  for (const suffix of ["","-phone"]) {
    const approach = readPlate(`pressure-line-approach${suffix}.webp`);
    const settled = readPlate(`pressure-line${suffix}.webp`);
    assert.ok(!approach.equals(settled), "The dust front must change between its two plates.");
  }
});

test("the roll gauge has a seat-scale display and uses the supplied roll", () => {
  const window = {};
  runInNewContext(readFileSync(join(__dirname,"assets","roll-gauge.js"),"utf8"),{window});
  const gauge = window.RollGauge;
  const face = gauge.surface();
  const displayXs = face.filter((_,i) => i%5 === 0);
  const displayYs = face.filter((_,i) => i%5 === 1);
  assert.ok(Math.max(...displayXs)-Math.min(...displayXs) >= .4);
  assert.ok(Math.max(...displayYs)-Math.min(...displayYs) >= .33);
  assert.ok(displayXs.every(x => x > .95));

  const labels = [];
  const ctx = {
    fillRect() {}, beginPath() {}, arc() {}, stroke() {}, moveTo() {}, lineTo() {},
    fillText(text) { labels.push(text); }
  };
  gauge.paint(ctx,null);
  gauge.paint(ctx,{total:10,target:7,success:true});
  assert.ok(labels.includes("READY"));
  assert.ok(labels.includes("TARGET"));
  assert.ok(labels.includes("10 / 7"));
  const [left,center,right] = [0,.5,1].map(t => gauge.needle(t));
  assert.ok([left,center,right].every(vertices => vertices.every(Number.isFinite)));
  assert.ok(left[0] < center[0] && center[0] < right[0]);
  assert.ok(center[1] > left[1] && center[1] > right[1]);
});

test("headset exit during setup reports cancellation and permits another request", async () => {
  let requests = 0;
  let exits = 0;
  let layers = 0;
  let setup = "interrupt and reject";
  const setupFailure = new DOMException("Could not bind WebGL.", "InvalidStateError");
  const window = { isSecureContext: true };
  const session = new EventTarget();
  session.end = async () => {
    if (setup === "already ended") throw new DOMException("Session ended.", "InvalidStateError");
    session.dispatchEvent(new Event("end"));
  };
  const gl = {
    makeXRCompatible: async () => {
      if (setup.startsWith("interrupt")) await session.end();
      if (setup !== "interrupt and resolve") throw setupFailure;
    },
    getExtension: () => null
  };
  const navigator = { xr: { requestSession: async () => { requests++; return session; } } };
  const document = { createElement: () => ({ getContext: () => gl, addEventListener() {} }) };
  const XRWebGLLayer = class { constructor() { layers++; } };
  runInNewContext(readFileSync(join(__dirname, "vr.js"), "utf8"), { window, navigator, document, DOMException, XRWebGLLayer });

  const adapter = { onExit: () => { exits++; } };
  await assert.rejects(window.FallowVR.enter(adapter), { name: "AbortError" });
  assert.equal(exits, 1);

  setup = "interrupt and resolve";
  await assert.rejects(window.FallowVR.enter(adapter), { name: "AbortError" });
  assert.equal(layers, 0);

  setup = "already ended";
  await assert.rejects(window.FallowVR.enter(adapter), { name: "AbortError" });
  session.dispatchEvent(new Event("end"));
  assert.equal(exits, 3);

  setup = "reject";
  await assert.rejects(window.FallowVR.enter(adapter), error => error === setupFailure);
  assert.equal(requests, 4);
  assert.equal(exits, 4);
});
