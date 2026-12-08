"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");

test("a local victory plays once across the result and debrief while restored wins stay quiet", async () => {
  const played = [];
  class Audio extends EventTarget {
    paused = true;
    readyState = 4;
    play() {
      played.push(this);
      this.paused = false;
      return Promise.resolve();
    }
    pause() { this.paused = true; }
  }
  const window = {};
  runInNewContext(readFileSync(join(__dirname, "music.js"), "utf8"), {
    window, Audio, document: new EventTarget(), location: {protocol: "file:"},
    performance, setInterval, clearInterval
  });
  const score = window.ExpeditionMusic;
  const result = {sector: 2, phase: "result", last: {success: true}};
  const debrief = {...result, phase: "won"};
  score.enable(true);
  score.gesture();
  score.select(result);
  score.select(debrief);
  assert.equal(played.length, 0);

  score.markVictory(result.last);
  score.select(result);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(played.length, 1);
  const song = played[0];
  assert.equal(song.src, "assets/a-familiar-voice.mp3");
  song.currentTime = 10;
  score.select(debrief);
  assert.equal(song.currentTime, 10);
  song.pause();
  song.dispatchEvent(new Event("ended"));
  score.select(debrief);
  score.gesture();
  score.select(structuredClone(result));
  score.select(structuredClone(debrief));
  assert.equal(played.length, 1);
});
