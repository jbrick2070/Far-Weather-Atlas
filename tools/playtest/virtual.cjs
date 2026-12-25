"use strict";

// Virtual players for the storm copies in prototypes/storm.cjs. They fly the copy's
// own engine, dice and all, and know only what its screens show. They can find a
// broken rule or a lopsided choice. They cannot say whether a choice is any fun.
//
//   node tools/playtest/virtual.cjs                     both copies, every start
//   node tools/playtest/virtual.cjs storm pilot 20000   one start and its flights
//
// Perfect play is exact. The balance solver steps the same engine.
//
//   others 1st, 2nd   trained another skill than the starting one at that crossing
//   stormed lesson    the storm landed on the skill trained at the first crossing

const { execFile } = require("node:child_process");
const { solver } = require("../balance/experiments.cjs");
const { kinds, sources } = require("../../prototypes/storm.cjs");
const skills = ["pilot", "rigger", "listener"];

function load(kind) {
  const window = {}, text = sources(kind);
  for (const file of ["game.js", "flight-record.js"]) new Function("window", "module", text[file])(window, undefined);
  return { game: window.FallowGame, record: window.FlightRecord, version: kinds[kind].version, text };
}

// Perfect play on the copy's engine. training "specialize" keeps to the starting skill.
function exact({ game, version }, role, training = "any") {
  const orders = [1, 2, 3, 4, 5, 6], rolls = Array.from({ length: 10 }, (_, i) => i + 1);
  return solver(role, { version, training,
    // The crossing's own draw is replaced by every draw that it could have made.
    engine: { ...game, advance: run => game.advance(run, () => 0) },
    arrivals: run => (run.storm.roll ? rolls.map(roll => ({ ...run.storm, roll })) : orders.map(order => ({ order, roll: null })))
      .map((storm, _, all) => [1 / all.length, { ...run, storm }]),
    detail: run => {
      const front = run.log.find(entry => game.encounter(entry).id === "front");
      return [run.phase !== "upgrade" && game.stormOver(run) || run.storm?.order, front && front.choiceId + front.success].join();
    } }).value();
}

// The same flights every time (mulberry32)
function dice(seed) {
  return () => {
    seed = seed + 0x6d2b79f5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const top = (list, score) => list.reduce((best, item) => score(item) > score(best) + 1e-12 ? item : best);

// A skill's chance at the final check with this many dice, before Focus. While the
// storm is on its way, the screen gives a clear and a stormed chance and the odds of
// each. This weighs them, or leaves the storm out.
function finalChance(game, run, skill, count, storm = true) {
  const { target } = game.preview({ ...run, sector: 2, node: 2 }, skill);
  const risk = storm && game.stormForecast(run)?.find(entry => entry.skill === skill).chance || 0;
  return (1 - risk) * game.passChance(count, target) + risk * game.passChance(count, target + game.stormRise);
}

// How each player trains. shown gives a skill's chance after the lesson. On equal
// chances everyone keeps to the starting skill.
const startFirst = start => [start, ...skills.filter(skill => skill !== start)];
const lessons = {
  "always trains the starting skill": ({ start }) => start,
  "ignores the forecast until the storm lands": ({ start, shown }) => top(startFirst(start), skill => shown(skill, false)),
  "weighs both chances by the forecast": ({ start, shown }) => top(startFirst(start), shown),
  // The sentence from docs/review/TRAINING.md
  "trains the safer of start and helped skill": ({ game, run, start, shown }) => {
    const forecast = game.stormForecast(run);
    if (!forecast) return top(startFirst(start), shown);
    const risk = skill => forecast.find(entry => entry.skill === skill).chance;
    const target = skill => game.preview({ ...run, sector: 2, node: 2 }, skill).target, low = Math.min(...skills.map(target));
    const equal = skills.every(skill => target(skill) === low);
    return top([start, ...skills.filter(skill => skill !== start && (equal || target(skill) === low))], skill => -risk(skill));
  },
  "trains at random": ({ rng }) => skills[Math.floor(rng() * 3)]
};

// Everyone takes the approach with the best chance on its card. Focus goes to an
// even chance or better, or to a miss that would end the flight.
function fly({ game, version }, role, lesson, rng) {
  const chances = fly.chances ||= new Map();
  const pass = ({ pool, target }) => {
    const key = pool * 100 + target;
    if (!chances.has(key)) chances.set(key, game.passChance(pool, target));
    return chances.get(key);
  };
  const seen = { trained: [], forecast: null };
  let run = game.create(role, version);
  while (run.phase !== "won" && run.phase !== "lost") {
    if (run.phase === "upgrade") {
      const now = run, shown = (skill, storm) => finalChance(game, now, skill, now.skills[skill] + 1, storm);
      seen.forecast ||= game.stormForecast(run);
      seen.trained.push(lesson({ game, run, start: role, shown, rng }));
      run = game.upgrade(run, seen.trained.at(-1));
      continue;
    }
    run = game.roll(run, top(skills, skill => pass(game.preview(run, skill))), rng);
    if (run.phase === "rescue") {
      const check = game.preview(run, run.pending.choiceId);
      const total = [...run.pending.dice, ...run.pending.surges].reduce((a, b) => a + b);
      run = game.rescue(run, check.endsOnMiss || game.rescueChance(check.target - total) >= .5, rng);
    }
    run = game.advance(run, rng);
  }
  return { ...seen, won: run.phase === "won", run, over: game.stormOver(run) };
}

function report(kind, role, flights) {
  const copy = load(kind), share = (count, all = flights) => (100 * count / all).toFixed(1).padStart(6);
  const lines = ["  In percent of flights                         wins  others 1st  others 2nd  stormed lesson"];
  for (const [name, lesson] of Object.entries(lessons)) {
    const rng = dice(1), count = { won: 0, first: 0, second: 0, hit: 0 };
    for (let i = 0; i < flights; i++) {
      const { won, trained, over } = fly(copy, role, lesson, rng);
      count.won += won;
      count.first += trained[0] !== undefined && trained[0] !== role;
      count.second += trained[1] !== undefined && trained[1] !== role;
      count.hit += over !== null && trained[0] === over;
    }
    lines.push(`  ${name.padEnd(43)}${share(count.won)}${share(count.first).padStart(12)}${share(count.second).padStart(12)}${share(count.hit).padStart(16)}`);
  }
  return lines.join("\n");
}

if (require.main === module) {
  const [kind, role, flights = "20000"] = process.argv.slice(2);
  if (kind) {
    if (!Object.hasOwn(kinds, kind) || !skills.includes(role) || !(flights === "exact" || flights > 0))
      throw new Error("Usage: node tools/playtest/virtual.cjs [storm|storm-crew pilot|rigger|listener [flights]]");
    console.log(flights === "exact" ? `${kind}, ${role}. Perfect play wins ${(100 * exact(load(kind), role)).toFixed(1)}%.` : report(kind, role, Number(flights)));
  } else {
    // The exact answer and the flights of each start are separate jobs.
    const jobs = Object.keys(kinds).flatMap(name => skills.flatMap(start => [[name, start, "exact"], [name, start]]));
    Promise.all(jobs.map(job => new Promise((resolve, reject) =>
      execFile(process.execPath, [__filename, ...job], (error, text) => error ? reject(error) : resolve(text)))))
      .then(texts => console.log(texts.map((text, i) => i % 2 ? text : text.trimEnd() + "\n").join("")))
      .catch(error => { console.error(error.message); process.exitCode = 1; });
  }
}
module.exports = { load, exact, fly, finalChance, lessons, dice };
