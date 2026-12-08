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
}

test("the offline ferry artwork includes a WebP plate and complete indexed triangles", () => {
  checkLandmark(["ferry-rail.webp"], "ferry-mesh.js", "FerryMesh");
});

test("the offline weather buoy has desktop and phone plates and complete indexed triangles", () => {
  checkLandmark(["silent-buoy.webp", "silent-buoy-phone.webp"], "buoy-mesh.js", "BuoyMesh");
});

test("the Pressure Line ships distinct approach and settled frames at both sizes", () => {
  for (const suffix of ["","-phone"]) {
    const approach = readPlate(`pressure-line-approach${suffix}.webp`);
    const settled = readPlate(`pressure-line${suffix}.webp`);
    assert.ok(!approach.equals(settled), "The dust front must change between its two plates.");
  }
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
