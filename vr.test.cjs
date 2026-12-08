"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");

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
