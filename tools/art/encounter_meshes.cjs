// Build-time bridge. Read the exact game vertices without exposing a test API.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname,"../..");
const load = file => fs.readFileSync(path.join(root,file),"utf8");
const context = vm.createContext({window:{}});
const vr = load("vr.js");
const hook = "window.FallowVR =";
if (!vr.includes(hook)) throw Error("Cannot locate the cockpit geometry.");
vm.runInContext(vr.replace(hook,`
  window.plates = { threads:spindleGeometry(), bowls:bowlsGeometry(), tender:workshopGeometry() };
  ${hook}`),context);
vm.runInContext(load("assets/needle-station.js"),context);
const {plates,NeedleStation} = context.window;
for (const id of ["iris","ledger","broadcast"]) plates[id] = NeedleStation.geometry(id);
for (const [id,data] of Object.entries(plates)) {
  if (!data.length || data.length%18 || !data.every(Number.isFinite))
    throw Error("Invalid artwork geometry for "+id);
  plates[id] = Buffer.from(Float32Array.from(data).buffer).toString("base64");
}
process.stdout.write(JSON.stringify(plates));
