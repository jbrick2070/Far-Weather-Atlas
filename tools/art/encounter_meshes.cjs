// Print the six encounter models as base64 Float32 triangles for encounter_plates.py.
"use strict";
const { model } = require("../../assets/encounter-geometry.js");
const station = require("../../assets/needle-station.js");

const plates = {};
for (const id of ["threads", "bowls", "tender", "iris", "ledger", "broadcast"]) {
  const data = Float32Array.from(["threads", "bowls", "tender"].includes(id) ? model(id) : station.geometry(id));
  if (!data.length || data.length % 18 || !data.every(Number.isFinite))
    throw Error("Invalid artwork geometry for " + id);
  plates[id] = Buffer.from(data.buffer).toString("base64");
}
process.stdout.write(JSON.stringify(plates));
