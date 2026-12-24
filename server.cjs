"use strict";

const http = require("node:http");
const { readFile } = require("node:fs/promises");
const path = require("node:path");

const host = "127.0.0.1";
const defaultPort = 4173;
const releaseFiles = new Set([
  "index.html",
  "styles.css",
  "app.js",
  "game.js",
  "flight-record.js",
  "save-slots.js",
  "music.js",
  "vr.js",
  "victory-atlas.js",
  "assets/cinder-reach.webp",
  "assets/ferry-mesh.js",
  "assets/ferry-rail.webp",
  "assets/buoy-mesh.js",
  "assets/recorder.js",
  "assets/encounter-geometry.js",
  "assets/needle-station.js",
  "assets/cockpit-finish.js",
  "assets/cockpit-fittings.js",
  "assets/roll-gauge.js",
  "assets/silent-buoy.webp",
  "assets/silent-buoy-phone.webp",
  "assets/pressure-line.webp",
  "assets/pressure-line-phone.webp",
  "assets/pressure-line-approach.webp",
  "assets/pressure-line-approach-phone.webp",
  "assets/threads.webp",
  "assets/threads-phone.webp",
  "assets/bowls.webp",
  "assets/bowls-phone.webp",
  "assets/tender.webp",
  "assets/tender-phone.webp",
  "assets/iris.webp",
  "assets/iris-phone.webp",
  "assets/ledger.webp",
  "assets/ledger-phone.webp",
  "assets/broadcast.webp",
  "assets/broadcast-phone.webp",
  "assets/three-note-phrase.mp3",
  "assets/the-relay-answers.mp3",
  "assets/a-familiar-voice.mp3",
  "assets/drift-wreck.webp",
  "assets/weather-array.webp",
  "assets/storm-horizon.webp",
]);
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
};

function readPort(args) {
  let value = process.env.PORT ?? String(defaultPort);
  if (args.length === 1) {
    value = args[0].replace(/^--port=/, "");
  } else if (args.length === 2 && args[0] === "--port") {
    value = args[1];
  } else if (args.length > 0) {
    throw new Error("Usage: npm start -- --port 4173");
  }
  if (!/^\d{1,5}$/.test(value) || Number(value) < 1 || Number(value) > 65535) {
    throw new Error("Choose a port between 1 and 65535.");
  }
  return Number(value);
}

async function serve(request, response) {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Cache-Control", "no-cache");
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" }).end("Method not allowed.");
    return;
  }

  const pathname = request.url.split("?", 1)[0];
  const file = pathname === "/" ? "index.html" : pathname.slice(1);
  if (!pathname.startsWith("/") || !releaseFiles.has(file)) {
    response.writeHead(404).end("File not found.");
    return;
  }

  try {
    const bytes = await readFile(path.join(__dirname, file));
    response.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(file)],
      "Content-Length": bytes.length,
    });
    response.end(request.method === "HEAD" ? undefined : bytes);
  } catch (error) {
    if (error.code === "ENOENT") {
      response.writeHead(404).end("File not found.");
      return;
    }
    console.error("Could not read %s: %s", file, error.message);
    response.writeHead(500).end("Could not read the game file.");
  }
}

function start() {
  const port = readPort(process.argv.slice(2));
  const server = http.createServer(serve);
  server.on("error", (error) => {
    if (error.code === "EADDRINUSE") {
      console.error("Port %d is in use. Try npm start -- --port %d", port, port === 65535 ? defaultPort : port + 1);
    } else {
      console.error("Could not start Far Weather Atlas: %s", error.message);
    }
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    console.log("Play Far Weather Atlas at http://%s:%d/", host, port);
  });
}

try {
  start();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
