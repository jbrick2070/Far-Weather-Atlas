"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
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

test("the art tools receive the exact triangles of the released encounter models", () => {
  // Recorded from the renderer at 4980e98. A deliberate model change needs new
  // plates and new hashes together.
  const released = {
    threads: "0cb82750cf855f743ff78c16ffceda161463ea722cc9c956355de77dc9539036",
    bowls: "561f0b23cedf8ba0cd0f643a260154e40359144044bd8ab302c58b9209bd6760",
    tender: "01664a97cd55aaf44bac125a59b5d8d0aacda0cb5a081b61396ee569b9f0d726",
    iris: "9d42e59b8b66305fb4aa4d4d5e9e120ab40cff7126a0ed0ed728b92daa23811c",
    ledger: "771ad75ab0614c8396d2c57751baab988281109f8efbe6f6c9ed3273187312da",
    broadcast: "26336ea61fd4a6bd603e2fee19fe779a01e7ac610a3b7a02c5a544735463f5f5",
  };
  const exported = JSON.parse(execFileSync(process.execPath, [join(__dirname, "tools", "art", "encounter_meshes.cjs")],
    { encoding: "utf8", maxBuffer: 1 << 25 }));
  assert.deepEqual(Object.keys(exported), Object.keys(released));
  for (const [id, encoded] of Object.entries(exported)) {
    const bytes = Buffer.from(encoded, "base64");
    assert.equal(createHash("sha256").update(bytes).digest("hex"), released[id], id);
    const values = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
    assert.ok(values.length % 18 === 0 && values.every(Number.isFinite), id);
    for (let i = 0; i < values.length; i += 18) {
      const [a, b, c] = [0, 6, 12].map(offset => values.slice(i + offset, i + offset + 3));
      const [u, v] = [b, c].map(point => point.map((n, axis) => n - a[axis]));
      const area = Math.hypot(u[1]*v[2] - u[2]*v[1], u[2]*v[0] - u[0]*v[2], u[0]*v[1] - u[1]*v[0]);
      assert.ok(area > 1e-9, id + " has a flat triangle at " + i / 18);
    }
  }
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
  window.EncounterGeometry = require("./assets/encounter-geometry.js");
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
