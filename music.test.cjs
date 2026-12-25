"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");

const song = "assets/a-familiar-voice.mp3";
const settle = () => new Promise(resolve => setImmediate(resolve));

// The player with a scripted media element and network.
function player({ protocol = "file:", fetch, broken = () => false, clock = { performance, setInterval, clearInterval } } = {}) {
  const world = { played: [], media: [], requests: [], revoked: [], problems: [], document: new EventTarget() };
  class Audio extends EventTarget {
    paused = true;
    readyState = 4;
    #src = "";
    constructor() { super(); world.media.push(this); }
    get src() { return this.#src; }
    set src(url) {
      this.#src = url;
      this.paused = true;
      this.currentTime = 0;
      if (broken(url)) queueMicrotask(() => this.dispatchEvent(new Event("error")));
    }
    play() {
      if (broken(this.src)) return Promise.reject(new DOMException("No source", "NotSupportedError"));
      world.played.push(this);
      this.paused = false;
      return Promise.resolve();
    }
    pause() { this.paused = true; }
  }
  let blobs = 0;
  const window = {};
  runInNewContext(readFileSync(join(__dirname, "music.js"), "utf8"), {
    window, Audio, document: world.document, location: { protocol }, ...clock,
    fetch(path) { world.requests.push(path); return fetch(path); },
    URL: { createObjectURL: () => "blob:" + ++blobs, revokeObjectURL: url => world.revoked.push(url) }
  });
  world.score = window.ExpeditionMusic;
  world.score.watch(failed => world.problems.push(failed));
  return world;
}

test("a served page counts the tracks it could not keep and fetches only those again", async () => {
  let online = false;
  const { score, requests } = player({ protocol: "http:", fetch: path => Promise.resolve(
    { ok: online || path !== song, blob: async () => ({}) }) });
  assert.equal(await score.missing(), 1);
  assert.equal(requests.length, 3);
  assert.equal(await score.missing(true), 1);
  online = true;
  assert.equal(await score.missing(true), 0);
  assert.equal(await score.missing(true), 0);
  assert.deepEqual(requests.slice(3), [song, song]);
  assert.equal(await player().score.missing(), 0);
});

test("fetching missing tracks again never interrupts the one that is playing", async () => {
  const opening = "assets/three-note-phrase.mp3";
  let online = false;
  const { score, media, played } = player({ protocol: "http:", fetch: path => online || path !== opening
    ? Promise.resolve({ ok: true, blob: async () => ({}) }) : Promise.reject(new TypeError("Failed to fetch")) });
  await score.missing();
  score.enable(true);
  score.gesture();
  score.select({ sector: 0, phase: "encounter" });
  await settle();
  const track = media[0];
  assert.equal(track.src, opening);
  track.currentTime = 42;

  // Still offline: the browser may hold the only copy, so the track keeps its source.
  assert.equal(await score.missing(true), 1);
  await settle();
  assert.deepEqual([track.src, track.paused, track.currentTime, played.length], [opening, false, 42, 1]);

  online = true;
  assert.equal(await score.missing(true), 0);
  await settle();
  assert.match(track.src, /^blob:/);
  assert.deepEqual([track.paused, track.currentTime], [false, 42]);
});

test("a new source plays even if the old one was still starting", async () => {
  const opening = "assets/three-note-phrase.mp3";
  let online = false;
  const { score, media } = player({ protocol: "http:", fetch: path => online || path !== opening
    ? Promise.resolve({ ok: true, blob: async () => ({}) }) : Promise.reject(new TypeError("Failed to fetch")) });
  await score.missing();
  const track = media[0], play = track.play;
  let interrupt;
  track.play = () => { track.paused = false; return new Promise((_, reject) => { interrupt = reject; }); };
  score.enable(true);
  score.gesture();
  score.select({ sector: 0, phase: "encounter" });
  track.play = play;
  online = true;
  assert.equal(await score.missing(true), 0);
  interrupt(new DOMException("A new load interrupted play()", "AbortError"));
  await settle();
  assert.match(track.src, /^blob:/);
  assert.equal(track.paused, false);
});

test("a local victory plays once across the result and debrief while restored wins stay quiet", async () => {
  const { score, played } = player();
  const result = {sector: 2, phase: "result", last: {success: true}};
  const debrief = {...result, phase: "won"};
  score.enable(true);
  score.gesture();
  score.select(result);
  score.select(debrief);
  assert.equal(played.length, 0);

  score.markVictory(result.last);
  score.select(result);
  await settle();
  assert.equal(played.length, 1);
  assert.equal(played[0].src, song);
  played[0].currentTime = 10;
  score.select(debrief);
  assert.equal(played[0].currentTime, 10);
  played[0].pause();
  played[0].dispatchEvent(new Event("ended"));
  score.select(debrief);
  score.gesture();
  score.select(structuredClone(result));
  score.select(structuredClone(debrief));
  assert.equal(played.length, 1);
});

test("a track plays only after a gesture, with music on, during its sector and in view", async () => {
  let now = 5000, tick = null;
  const clock = { performance: { now: () => now }, setInterval: work => (tick = work), clearInterval: () => { tick = null; } };
  const { score, media, played, document } = player({ clock });
  const [first, second] = media;
  const view = hidden => { document.hidden = hidden; document.dispatchEvent(new Event("visibilitychange")); };
  const flying = sector => ({ sector, phase: "encounter" });
  const steps = [
    ["no gesture yet", () => { score.enable(true); score.select(flying(0)); }, []],
    ["a gesture", () => score.gesture(), [first]],
    ["another gesture while it plays", () => score.gesture(), []],
    ["a hidden page", () => view(true), []],
    ["a new sector while hidden", () => score.select(flying(1)), []],
    ["back in view", () => view(false), [second]],
    ["music off", () => score.enable(false), []],
    ["a gesture with music off", () => score.gesture(), []],
    ["music on again", () => score.enable(true), [second]],
    ["a crossing", () => score.select({ sector: 1, phase: "upgrade" }), []],
    ["a debrief", () => score.select({ sector: 1, phase: "lost" }), []]
  ];
  for (const [step, act, started] of steps) {
    const before = played.length;
    act();
    await settle();
    assert.deepEqual(played.slice(before), started, step);
  }
  // Leaving a sector fades its track, then readies it for another visit.
  assert.equal(second.paused, false);
  now += 200;
  tick();
  assert.equal(second.volume, .75);
  assert.equal(second.paused, false);
  now += 600;
  tick();
  assert.equal(tick, null);
  assert.deepEqual([second.paused, second.volume, second.currentTime], [true, 1, 0]);
});

test("a failed track retries once for each time music is turned back on", async () => {
  for (const protocol of ["file:", "http:"]) {
    let online = false;
    const world = player({
      protocol, broken: url => !online && !url.startsWith("blob:"),
      fetch: async () => { if (!online) throw new TypeError("Offline"); return { ok: true, blob: async () => ({}) }; }
    });
    const { score, played, requests, problems } = world;
    const attempts = () => protocol === "file:" ? null : requests.length;
    const run = { sector: 0, phase: "encounter" };
    await settle();
    score.gesture();
    score.select(run);
    assert.deepEqual(problems, [], "Silence is no problem while music is off");
    const loaded = attempts();
    score.enable(true);
    await settle();
    assert.deepEqual(problems, [true], protocol);
    if (loaded !== null) assert.equal(attempts(), loaded + 3, "Turning music on retries what failed");
    const retried = attempts();
    // Play goes on without another request.
    for (let i = 0; i < 5; i++) { score.gesture(); score.select(run); }
    score.enable(true);
    await settle();
    assert.equal(attempts(), retried);
    assert.deepEqual(problems, [true]);

    online = true;
    score.enable(false);
    assert.deepEqual(problems, [true, false]);
    score.enable(true);
    await settle();
    assert.deepEqual(problems, [true, false]);
    assert.equal(played.length, 1, protocol);
    assert.equal(played[0].src, protocol === "file:" ? "assets/three-note-phrase.mp3" : played[0].src);
    if (protocol === "http:") assert.match(played[0].src, /^blob:/);
    assert.equal(played[0].paused, false);
  }
});

test("a retry replaces a broken download and keeps restored wins and finished tracks silent", async () => {
  let corrupt = true;
  const world = player({ protocol: "http:", broken: url => corrupt && url.startsWith("blob:"),
    fetch: async () => ({ ok: true, blob: async () => ({}) }) });
  const { score, played, revoked } = world;
  await settle();
  await settle();
  corrupt = false;
  const won = { sector: 2, phase: "won", last: { success: true } };
  score.gesture();
  score.select(won);
  score.enable(true);
  await settle();
  assert.deepEqual(revoked.sort(), ["blob:1", "blob:2", "blob:3"], "A broken copy must not stay in memory");
  assert.equal(played.length, 0, "A restored win stays quiet after a retry");

  score.markVictory(won.last);
  score.select(won);
  await settle();
  assert.equal(played.length, 1);
  played[0].pause();
  played[0].dispatchEvent(new Event("ended"));
  score.enable(false);
  score.enable(true);
  await settle();
  assert.equal(played.length, 1, "Turning music back on cannot replay a finished track");
  assert.equal(revoked.length, 3, "A healthy copy stays available offline");
});
