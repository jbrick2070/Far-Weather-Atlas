/* The rules and the flight record as plain facts. The page and the headset
   console lay out the same text. Reading them never rolls, saves or changes a run. */
(() => {
  "use strict";

  const game = typeof module !== "undefined" && module.exports ? require("./game.js") : window.FallowGame;
  const stops = game.sectors.flatMap((sector, i) => sector.encounters.map((encounter, node) => ({ sector: i, node, encounter })));
  const station = game.sectors.length - 1;
  const sum = faces => faces.reduce((total, face) => total + face, 0);
  const pad = n => String(n).padStart(2, "0");
  const roleName = skill => game.specialties.find(role => role.id === skill).name;

  // Whole percentages. Only a certainty may read as 0% or 100%.
  function percent(chance) {
    if (chance <= 0) return "0%";
    if (chance >= 1) return "100%";
    const whole = Math.round(chance * 100);
    return whole < 1 ? "under 1%" : whole > 99 ? "over 99%" : whole + "%";
  }

  function targetRange(check) {
    return check.target === check.baseTarget ? String(check.target) : `${check.baseTarget} → ${check.target}`;
  }
  function cause(check) {
    return check.reason ? `${check.reason} Target ${targetRange(check)}.` : "";
  }

  function resourceChanges(entry) {
    return [[entry.hullDelta, "hull"], [entry.suppliesDelta, "supplies"], [-entry.focusSpent, "focus"]].filter(([value]) => value);
  }
  function changeText(entry) {
    return resourceChanges(entry).map(([value, key]) => `${key} ${value > 0 ? "up" : "down"} ${Math.abs(value)}`).join(", ") || "Resources steady";
  }

  function lastStop(run) {
    return run.node === game.sectors[run.sector].encounters.length - 1;
  }

  // The missed roll that waits for a Focus decision.
  function pending(run) {
    const check = game.preview(run, run.pending.choiceId);
    const choice = game.encounter(run).choices.find(entry => entry.id === run.pending.choiceId);
    const total = sum(run.pending.dice) + sum(run.pending.surges);
    const shortfall = check.target - total;
    const chance = game.rescueChance(shortfall);
    const refilled = run.focus === run.maxFocus && lastStop(run) && run.sector < station;
    return {
      ...run.pending, ...check, label: choice.label, total, shortfall, chance,
      odds: chance === 1 ? "1 Focus passes this check" : `${percent(chance)} chance with 1 Focus`,
      refill: !refilled ? "" : check.endsOnMiss
        ? `If it passes, the crossing ahead returns 1 Focus and you still start the next sector with ${run.maxFocus}.`
        : `The crossing ahead returns 1 Focus. Spend now and you still start the next sector with ${run.maxFocus}.`
    };
  }

  // What the ferry check means at the station after the flight so far, asked of
  // the rules themselves. A workshop repair can still change it.
  function carried(run, turn) {
    if (run.version === 1 || stops[turn].encounter.id !== "lock") return "";
    const changes = [];
    game.sectors[station].encounters.forEach((encounter, node) => {
      const visit = { ...run, sector: station, node };
      for (const choice of encounter.choices) {
        const check = game.preview(visit, choice.id);
        if (check.target !== check.baseTarget)
          changes.push(`${roleName(choice.skill)} target ${targetRange(check)} at ${encounter.name}.`);
        else if (check.reason) changes.push(check.reason);
      }
    });
    return changes.length ? "Carried to the station. " + changes.join(" ") : "This earned no help at the station.";
  }

  function decision(run, entry) {
    if (run.version === 1) return entry.focusSpent ? "You used 1 Focus before the roll." : "";
    const short = entry.target - sum(entry.dice) - sum(entry.surges);
    if (entry.decision === "spend") return `The roll was ${short} short. 1 Focus added ${sum(entry.bonus)}.`;
    if (entry.decision === "accept") return `The roll was ${short} short. You accepted the miss and kept your Focus.`;
    return entry.success ? "" : `The roll was ${short} short with no Focus left.`;
  }

  // Any pending roll first, then the newest settled check.
  function entries(run) {
    if (!run) return [];
    const at = turn => ({
      turn, name: stops[turn].encounter.name, stop: `S${pad(stops[turn].sector + 1)} / ${pad(stops[turn].node + 1)}`
    });
    const list = run.log.map((entry, turn) => ({
      ...at(turn), label: entry.label, outcome: entry.success ? "passed" : "failed",
      status: entry.success ? "Passed" : "Failed", story: entry.text, roll: entry, cause: cause(entry),
      facts: [decision(run, entry), carried(run, turn)].filter(Boolean), changes: changeText(entry)
    })).reverse();
    if (run.phase !== "rescue") return list;
    const check = pending(run);
    return [{
      ...at(run.log.length), label: check.label, outcome: "pending", status: "Focus decision pending", story: "",
      roll: check, cause: cause(check), facts: [`${check.shortfall} short. ${check.odds}.`, check.refill].filter(Boolean),
      changes: check.endsOnMiss ? check.acceptDetail : "If you accept the miss. " + check.acceptDetail
    }, ...list];
  }

  function guide(version = 2) {
    const legacy = version === 1;
    return [
      { icon: "ship", title: "Follow the transmission",
        body: "Cross three sectors with three encounters in each. Choose one approach per encounter. Reach the weather station with your hull intact and pass the final transmission check." },
      { icon: "dice", title: "Read a skill check",
        body: "Your specialty starts with three six-sided dice. The other skills start with two. Add the faces together and meet or beat the target. If the first die shows six, roll a bonus die. A second six adds one more." },
      legacy ? { icon: "focus", title: "Spend Focus before a roll",
        body: "Switch on Focus to add one die to your next action. The charge is spent whether you pass or miss." }
      : { icon: "focus", title: "Use Focus after a miss",
        body: "The console shows how far short you rolled and the chance that one more die covers it. Spend one Focus to add that die, or accept the miss and keep the charge. The charge is spent whether you pass or miss. You can spend once per check. A six adds another face, up to two extra rolls." },
      { icon: "diagonal", title: "Train at each crossing",
        body: "You cross between sectors twice. Each crossing adds a permanent die to one skill and returns one Focus charge. You start with two charges and never hold more than two." },
      ...(legacy ? [] : [{ icon: "route", title: "Bring a little help forward",
        body: "At the ferry, each approach can earn help with docking at the station and with one way to send the final warning. The approach cards show what you can bring along. The flight log records what you earned." }]),
      { icon: "hull", title: "Keep the skiff running",
        body: "An approach shows its risks before you commit. When a cost exceeds your supplies, the shortfall damages the hull. At zero hull, your expedition ends. Your flight log records every roll." }
    ];
  }

  const record = { entries, pending, guide, percent, cause, targetRange, resourceChanges, changeText, lastStop };
  if (typeof window !== "undefined") window.FlightRecord = record;
  if (typeof module !== "undefined" && module.exports) module.exports = record;
})();
