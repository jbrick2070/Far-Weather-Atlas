(() => {
  "use strict";

  const specialties = [
    { id: "pilot", name: "Pilot", description: "Read a moving gap and put a ship through it." },
    { id: "rigger", name: "Rigger", description: "Keep a tired hull alive with wire, clamps, and scrap." },
    { id: "listener", name: "Listener", description: "Pick a human pattern out of a sky full of noise." }
  ];
  const skillIds = specialties.map(specialty => specialty.id);
  const encounter = state => sectors[state.sector].encounters[state.node];

  function effect(text, hull = 0, supplies = 0) {
    return { text, hull, supplies };
  }

  function amounts(hull, supplies) {
    return [supplies && `${Math.abs(supplies)} ${Math.abs(supplies) === 1 ? "supply" : "supplies"}`,
      hull && `${Math.abs(hull)} hull`].filter(Boolean).join(" and ");
  }

  function describe(pattern, gain, cost) {
    return pattern.replace("{gain}", gain).replace("{cost}", cost);
  }

  function approach(skill, label, target, pattern, hit, miss) {
    return { id: skill, skill, label, target, pattern, hit, miss };
  }

  const sectors = [
    {
      name: "Salt Verge",
      description: "A belt of pale mineral dust at the edge of the Cinder Reach. The last weather buoy is still calling.",
      encounters: [
        {
          id: "wake",
          name: "The Silent Buoy",
          description: "A weather buoy blinks through a cloud of salt. Its lamp should be green. Somebody has taped a red filter over the glass.",
          choices: [
            approach("pilot", "Catch its orbit", 8, "Lift the pouch ({gain}). A bad pass costs {cost}.",
              effect("You match its tumble and lift a pouch from the hook. Inside is a paper bearing, written with a carpenter's pencil.", 0, 1),
              effect("The antenna scores your bow. A pencilled bearing flashes past the window just slowly enough to copy.", -1)),
            approach("rigger", "Net the buoy", 10, "Salvage parts ({gain}). A torn net costs {cost}.",
              effect("The buoy settles into your net. Its spare fittings are good, and its drum has saved a week's worth of pressure warnings.", 0, 2),
              effect("A loose spar tears the net. You bring the recorder aboard on the last good strand.", 0, -1)),
            approach("listener", "Tune the carrier", 7, "Trace the call. A long scan costs {cost}.",
              effect("Behind the weather tone, a woman's voice repeats a set of coordinates. It breaks off each time on the same breath."),
              effect("The receiver spends a whole cell peeling back the static. One set of coordinates survives.", 0, -1))
          ]
        },
        {
          id: "threads",
          name: "Spindle Field",
          description: "Strands of abandoned tow cable cross your bearing. Sun-warmed sections pull taut. The dark lengths drift slack.",
          choices: [
            approach("rigger", "Wind in the slack", 10, "Recover clean coils ({gain}). A seized drum costs {cost}.",
              effect("The winch gathers two clean coils. Your hold smells of warm machine oil for the first time in months.", 0, 2),
              effect("A cable knot locks the drum and wrenches its foot free. You cut loose and seal the bolt holes.", -1)),
            approach("listener", "Hear the tension", 8, "Find a quiet lane. A false echo costs {cost}.",
              effect("You tap the outside plate and listen. The still cables answer low. Their shadows mark a clean lane."),
              effect("A second echo masks the quiet lane. You spend a flare mapping the cables one shadow at a time.", 0, -1)),
            approach("pilot", "Ride the shadow", 9, "Use the cool cables for cover. A snag costs {cost}.",
              effect("With the light at your stern, you slip past coils so wide they take a minute to cross the glass."),
              effect("A warming cable snags the bow. You shed two outer plates before it breaks free.", -2))
          ]
        },
        {
          id: "lock",
          name: "A Door in the Dark",
          description: "An empty ferry drifts across the lane. Frost on its galley window spells OUTSIDE. Three suit lamps are clipped to its outer rail.",
          choices: [
            approach("listener", "Answer the lamps", 9, "Guide the ferry crew aboard. A delay costs {cost}.",
              effect("The lamps answer in shifts. Three tired people come aboard with one request. Get a storm warning to the shelters."),
              effect("The ice scatters your lamp signals. By the time all three people are aboard, the cabin heater has drained a cell.", 0, -1)),
            approach("pilot", "Match the rail", 11, "Transfer a sealed crate ({gain}). A hard dock costs {cost}.",
              effect("All three step across the narrow gap. The last one brings a sealed crate and a drawing of the weather station.", 0, 1),
              effect("You strike the rail hard enough to crack the docking collar. The three ferry hands pull one another across.", -2)),
            approach("rigger", "Bridge the gap", 9, "Bring a mechanic aboard ({gain}). A lost bridge costs {cost}.",
              effect("Your wire bridge holds. One of the ferry hands spots a dent in your bow on the way in and stays outside to hammer it straight.", 1),
              effect("The bridge bends away as the last person climbs aboard. Two lengths of good stock go with it.", 0, -2))
          ]
        }
      ]
    },
    {
      name: "Choir Belt",
      description: "Retired weather instruments crowd the middle orbit. Their metal bowls turn a single broadcast into a thousand echoes.",
      encounters: [
        {
          id: "bowls",
          name: "The Listening Bowls",
          description: "Every dish in the belt repeats the same old forecast. Beneath it runs a fresh knock, once every seventeen seconds.",
          choices: [
            approach("listener", "Separate the echo", 11, "Find a stocked service dish ({gain}). A late fix costs {cost}.",
              effect("You erase the forecast from the recording. The bare knock leads to a dish whose service locker still holds fresh cells.", 0, 2),
              effect("One dish after another reflects the knock. A cell runs dry before you find the dish that made it.", 0, -1)),
            approach("rigger", "Ground the dishes", 9, "Quiet the interference. A fused lead costs {cost}.",
              effect("One copper lead silences an entire bank. Through the quiet comes the station's bearing, clear as a tuning fork."),
              effect("A lead fuses to the skin. The whole hull rings with the station's bearing while you pry it free.", -1)),
            approach("pilot", "Fly below the rims", 10, "Find a quiet approach. A tipped dish costs {cost}.",
              effect("You dip below the dishes. In their shadow the old forecast falls away, leaving a single source ahead."),
              effect("A loose dish tips against your flank. Beyond its rim, the source finally stands out.", -1))
          ]
        },
        {
          id: "tender",
          name: "The Open Workshop",
          description: "A maintenance tender has split along its spine. Its workshop is exposed to space. A jar of screws hangs in the air, each screw still inside.",
          choices: [
            approach("rigger", "Fit a spare plate", 11, "Patch the hull ({gain}). A buckled plate costs {cost}.",
              effect("Your clamp fits the tender's plate exactly. When you tap the repaired seam, it answers with a single clear note.", 2),
              effect("The plate has warped in the cold. A box of fasteners disappears into the gap before you abandon it.", 0, -1)),
            approach("pilot", "Scoop the stores", 10, "Recover sealed stores ({gain}). Contact with the tender costs {cost}.",
              effect("You turn the cargo mouth into the slow drift. Sealed stores bump gently against the webbing.", 0, 2),
              effect("A long cabinet tips out after the stores and drives its corner into your flank.", -2)),
            approach("listener", "Trace a live circuit", 9, "Recover a cell ({gain}). A short costs {cost}.",
              effect("You follow a faint hum to a cell strapped under the bench. Someone has written FULL on both ends.", 0, 1),
              effect("The loudest hum comes from a ground fault. It takes a fresh fuse to bring your receiver back.", 0, -1))
          ]
        },
        {
          id: "front",
          name: "The Pressure Line",
          description: "A line of white dust goes black from end to end. The storm has overtaken its own forecast. On the radio, someone in a shelter is counting children.",
          choices: [
            approach("pilot", "Skim the front", 12, "Catch a supply pod ({gain}). A late turn costs {cost}.",
              effect("The front lifts the skiff and carries it clear. You catch a loose supply pod before it spins away.", 0, 1),
              effect("The front rolls you once and bruises the outer ribs. The radio keeps counting through the whole turn.", -2)),
            approach("listener", "Time the lull", 10, "Slip through a measured gap. Waiting too long costs {cost}.",
              effect("The children's numbers vanish in bursts of static. You count the gaps instead and take the next one."),
              effect("The first lull is too short. By the second, the heat exchangers have used two cells.", 0, -2)),
            approach("rigger", "Brace the keel", 11, "Strengthen the frame ({gain}). A failed brace costs {cost}.",
              effect("The brace carries the impact through the keel. It seats so well that you leave it in place.", 1),
              effect("The keel holds, but the brace punches out both side panels. You close the inner shutters.", -2))
          ]
        }
      ]
    },
    {
      name: "Needle's Eye",
      description: "At the high station, a broken mast swings over a storm that has almost reached the inhabited shelters.",
      encounters: [
        {
          id: "iris",
          name: "The Broken Iris",
          description: "The station's docking iris hangs open by the width of your cabin. Its dead motor turns a few degrees each time the station faces the sun.",
          choices: [
            approach("pilot", "Thread the iris", 13, "Reach a dock locker ({gain}). A scrape costs {cost}.",
              effect("You cross the sill as sunlight touches the motor. A locker on the inner face holds a fresh bottle.", 0, 1),
              effect("The petal closes on your aft quarter and peels away a strip of skin. The cabin makes it inside.", -2)),
            approach("rigger", "Jack the petals", 12, "Open the dock and fix the bow ({gain}). Broken jacks cost {cost}.",
              effect("The petals spread. Once inside, you use the jacks a second time to press a crease out of your hull.", 1),
              effect("The second jack snaps as the cabin crosses. You leave both jacks in the iris.", 0, -2)),
            approach("listener", "Read the motor hum", 10, "Map an open interval. A missed interval costs {cost}.",
              effect("A click precedes each movement. You count three clicks and the ferry hands push the skiff cleanly through."),
              effect("The hum stalls in the cold. Two heater cells expire before the opening comes round again.", 0, -2))
          ]
        },
        {
          id: "ledger",
          name: "The Paper Forecast",
          description: "Behind the station glass sits a roll of waxed paper, covered in pressure marks. The last mark is fresh. The broadcast mast has been silent for six days.",
          choices: [
            approach("listener", "Read the pressure marks", 12, "Recover the forecast and a cell ({gain}). A long reading costs {cost}.",
              effect("The marks give you the arrival time for each shelter. A spare recorder cell is tied inside the spool.", 0, 1),
              effect("You read the marks by cabin light until a cell dies. The ferry hands copy the times onto their sleeves.", 0, -1)),
            approach("rigger", "Couple the recorder", 12, "Patch with the casing ({gain}). A failed coupling costs {cost}.",
              effect("The recorder feeds the timing strip straight into your desk. Its empty shell makes a sound patch for the hull.", 2),
              effect("The adapter burns out. You salvage the times by hand using two spare rolls from the hold.", 0, -2)),
            approach("pilot", "Survey the storm edge", 11, "Confirm the timing by sight. A close pass costs {cost}.",
              effect("Above the station roof you can see the storm and the shelters together. You mark each arrival by hand."),
              effect("The storm touches the glass sooner than you expect. You bring back the timings and a pair of cracked plates.", -2))
          ]
        },
        {
          id: "broadcast",
          name: "The Last Window",
          description: "The shelters rise into view for one final pass. You have the forecast, a silent mast, and enough time for one attempt to get the warning through.",
          choices: [
            approach("pilot", "Carry the warning", 14, "Fly a direct relay over the shelters. A miss ends the expedition.",
              effect("You fly the length of the shelter chain, your running lights flashing the warning. Far below, roof lamps wink out as families go underground."),
              effect("The skiff clears the station after the last shelter has set. Your running lights mark empty ground.")),
            approach("rigger", "Raise the broken mast", 14, "Send the forecast over the old network. A miss ends the expedition.",
              effect("You winch the mast upright from your skiff. A line of green lamps climbs its spine as every shelter acknowledges the warning."),
              effect("The mast turns half a degree too late. Your warning goes out over a horizon dark with weather.")),
            approach("listener", "Borrow the storm's voice", 14, "Carry the warning on the storm carrier. A miss ends the expedition.",
              effect("You ride the forecast on the static itself. One by one, the voices from the shelters answer with their names."),
              effect("The forecast rides the carrier for three clear seconds. Then the front folds over it, and no shelter answers."))
          ]
        }
      ]
    }
  ];

  // A successful ferry transfer helps a different specialty at the final relay.
  const ferryApproaches = {
    pilot: {
      stakes: "Take the iris and mast sketch ({gain}). A hard dock cracks the collar (−{cost}).",
      callback: "The sketch marks the docking gap and the hinge under the broadcast mast.",
      finalSkill: "rigger", finalReason: "The ferry's sketch locates the mast hinge."
    },
    rigger: {
      stakes: "Free a hand for the iris and receiver ({gain}). A lost bridge costs {cost}.",
      callback: "Back inside, the mechanic offers to watch the station door and take the receiver at the relay.",
      finalSkill: "listener", finalReason: "The ferry mechanic takes the receiver."
    },
    listener: {
      stakes: "Teach lamp signals for docking and the final flyover. A delay costs {cost}.",
      callback: "They practice a lamp signal for an open door, then one for a storm warning.",
      finalSkill: "pilot", finalReason: "The ferry crew repeats your lamp signals."
    }
  };

  function create(specialty, version = 1) {
    if (!skillIds.includes(specialty)) throw new RangeError("Choose a crew specialty.");
    if (version !== 1 && version !== 2) throw new RangeError("Unknown expedition rules.");
    const skills = { pilot: 2, rigger: 2, listener: 2 };
    skills[specialty]++;
    const state = {
      version, specialty, sector: 0, node: 0, phase: "encounter",
      hull: 6, maxHull: 6, supplies: 3, maxSupplies: 6, focus: 2, maxFocus: 2,
      skills, log: [], upgrades: [], last: null
    };
    if (version === 2) state.pending = null;
    return state;
  }

  function pool(state, skill, focus = false) {
    if (!skillIds.includes(skill)) throw new RangeError("Unknown skill.");
    return state.skills[skill] + (state.version === 1 && focus && state.focus > 0 ? 1 : 0);
  }

  function face(rng) {
    const n = rng();
    if (!(n >= 0 && n < 1)) throw new RangeError("Random value must be in [0, 1).");
    return Math.floor(n * 6) + 1;
  }

  function clamp(value, max) {
    return Math.max(0, Math.min(value, max));
  }

  // The same capped changes drive the displayed stakes and the settled roll.
  function projectOutcome(state, outcome) {
    const stock = state.supplies + outcome.supplies;
    const shortfall = Math.max(0, -stock);
    const hull = clamp(state.hull + outcome.hull - shortfall, state.maxHull);
    const supplies = clamp(stock, state.maxSupplies);
    return { hull, supplies, hullDelta: hull - state.hull, suppliesDelta: supplies - state.supplies,
      shortfall, wrecked: hull === 0 };
  }

  function stakesFor(state, choice, pattern = choice.pattern) {
    const hit = projectOutcome(state, choice.hit);
    const miss = projectOutcome(state, choice.miss);
    const final = encounter(state).id === "broadcast";
    const gain = amounts(hit.hullDelta, hit.suppliesDelta);
    const reward = gain ? "+" + gain : choice.hit.hull ? "hull full" : "hold full";
    const cost = amounts(miss.hullDelta, miss.suppliesDelta);
    let stakes = describe(pattern, reward, cost);
    if (miss.wrecked) stakes += " A miss wrecks the skiff.";
    const acceptDetail = final ? "Accepting ends the expedition."
      : miss.wrecked ? "Accepting this miss wrecks the skiff." +
        (!miss.shortfall ? "" : state.supplies ? " Your supplies cannot cover the cost." : " No supplies remain.")
      : `Lose ${cost}. Keep your Focus.`;
    return { hit, miss, stakes, endsOnMiss: final || miss.wrecked, acceptDetail };
  }

  function choiceFor(state, choiceId) {
    const choice = encounter(state).choices.find(entry => entry.id === choiceId);
    if (!choice) throw new RangeError("Choose an available approach.");
    return choice;
  }

  function pastCheck(state, sceneId) {
    return state.log.find(entry => encounter(entry).id === sceneId);
  }

  function preview(state, choiceId) {
    if (state.version !== 2) throw new Error("This preview uses the new expedition rules.");
    const scene = encounter(state);
    const choice = choiceFor(state, choiceId);
    const baseTarget = scene.id === "broadcast" ? 17 : choice.target;
    const ferry = pastCheck(state, "lock");
    const cracked = ferry && !ferry.success && ferry.choiceId === "pilot";
    let pattern = scene.id === "lock" ? ferryApproaches[choiceId].stakes : choice.pattern;
    if (scene.id === "tender" && choiceId === "rigger" && cracked) {
      pattern = "Repair the docking collar ({gain}). A buckled plate costs {cost}.";
    }
    const check = { pool: pool(state, choice.skill), baseTarget, target: baseTarget,
      reason: "", ...stakesFor(state, choice, pattern) };
    if (!ferry) return check;
    if (scene.id === "iris" && choiceId === "pilot" && ferry.choiceId === "pilot") {
      if (ferry.success) {
        check.target -= 3;
        check.reason = "The station sketch marks the gap.";
      } else {
        const workshop = pastCheck(state, "tender");
        if (workshop?.choiceId === "rigger" && workshop.success) {
          check.reason = "Collar repaired at the workshop.";
        } else {
          check.target += 2;
          check.reason = "The cracked collar catches on the iris.";
        }
      }
    }
    if (scene.id === "iris" && choiceId === "listener" && ferry.success && ferry.choiceId !== "pilot") {
      check.target -= 2;
      check.reason = "The ferry hands time the opening.";
    }
    const help = ferryApproaches[ferry.choiceId];
    if (scene.id === "broadcast" && ferry.success && choiceId === help.finalSkill) {
      check.target -= 1;
      check.reason = help.finalReason;
    }
    return check;
  }

  function surgesFor(signal, rng) {
    const surges = [];
    while (signal === 6 && surges.length < 2) {
      signal = face(rng);
      surges.push(signal);
    }
    return surges;
  }

  // Exact odds from the same surge rules. Nothing here draws a die.
  // One signal or Focus die reaches a shortfall, counting its extra faces.
  function rescueChance(shortfall, extraFaces = 2) {
    let ways = 0;
    for (let n = 1; n <= 6; n++) {
      if (n === 6 && extraFaces > 0) ways += rescueChance(shortfall - 6, extraFaces - 1);
      else if (n >= shortfall) ways++;
    }
    return ways / 6;
  }

  // A pool of one signal die and count - 1 ordinary dice meets the target.
  function passChance(count, target) {
    let sums = [1];
    for (let die = 1; die < count; die++) {
      const next = [];
      sums.forEach((ways, total) => {
        for (let n = 1; n <= 6; n++) next[total + n] = (next[total + n] || 0) + ways;
      });
      sums = next;
    }
    return sums.reduce((passes, ways, total) => passes + ways * rescueChance(target - total), 0) / 6 ** (count - 1);
  }

  function rollPool(choiceId, count, rng) {
    const dice = Array.from({ length: count }, () => face(rng));
    return { choiceId, dice, surges: surgesFor(dice[0], rng) };
  }

  function sum(faces) {
    return faces.reduce((total, value) => total + value, 0);
  }

  // What the crew uses in place of the two spare rolls, by how many are missing.
  const improvisedCopies = {
    1: "The adapter burns out. You copy half the times onto the last roll in the hold, " +
      "then scratch the others into a strip of hull lining.",
    2: "The adapter burns out. With no paper in the hold, you unbolt two strips of hull " +
      "lining and scratch the times into the metal."
  };

  function resultText(state, choice, success, outcome, reason) {
    if (state.version === 1) return outcome.text;
    const scene = encounter(state);
    const { shortfall } = projectOutcome(state, outcome);
    if (shortfall) {
      if (scene.id === "ledger" && choice.id === "rigger") return improvisedCopies[shortfall];
      return outcome.text + (state.supplies
        ? " That empties the hold, and the hull takes the rest."
        : " The hold is empty, so the hull takes the strain.");
    }
    if (scene.id === "lock" && success) {
      return outcome.text + " " + ferryApproaches[choice.id].callback;
    }
    if (scene.id === "tender" && choice.id === "rigger" && success) {
      const ferry = pastCheck(state, "lock");
      if (ferry && !ferry.success && ferry.choiceId === "pilot") {
        return outcome.text + " The patch pulls the cracked docking collar back into line.";
      }
    }
    if (scene.id === "iris" && choice.id === "listener" && success && !reason) {
      return "You hear three clicks before the motor turns. On the next third click, you slip the skiff inside.";
    }
    return outcome.text;
  }

  function settle(state, choice, rolled, target, focusSpent, extra = {}) {
    const {choiceId, dice, surges} = rolled;
    const total = sum(dice) + sum(surges) + sum(extra.bonus || []);
    const success = total >= target;
    const outcome = success ? choice.hit : choice.miss;
    const { hull, supplies, hullDelta, suppliesDelta } = projectOutcome(state, outcome);
    const last = {
      sector: state.sector, node: state.node, encounterName: encounter(state).name,
      choiceId, label: choice.label, skill: choice.skill, target,
      dice, surges, total, success, text: resultText(state, choice, success, outcome, extra.reason),
      focusSpent, hullDelta, suppliesDelta,
      ...extra
    };
    const next = {
      ...state, phase: "result", hull, supplies, focus: state.focus - last.focusSpent,
      log: [...state.log, last], last
    };
    if (state.version === 2) next.pending = null;
    return next;
  }

  function resolve(state, choiceId, focus = false, rng = Math.random) {
    if (state.version !== 1 || state.phase !== "encounter") throw new Error("This expedition cannot roll a legacy check now.");
    if (focus && state.focus < 1) throw new Error("No focus remains.");
    const choice = choiceFor(state, choiceId);
    const rolled = rollPool(choiceId, pool(state, choice.skill, focus), rng);
    return settle(state, choice, rolled, choice.target, focus ? 1 : 0);
  }

  function settleCheck(state, rolled, check, decision, bonus) {
    return settle(state, choiceFor(state, rolled.choiceId), rolled, check.target, decision === "spend" ? 1 : 0,
      { baseTarget: check.baseTarget, reason: check.reason, decision, bonus });
  }

  function roll(state, choiceId, rng = Math.random) {
    if (state.version !== 2 || state.phase !== "encounter") throw new Error("Choose an approach during an encounter.");
    const check = preview(state, choiceId);
    const rolled = rollPool(choiceId, check.pool, rng);
    if (sum(rolled.dice) + sum(rolled.surges) < check.target && state.focus > 0) {
      return { ...state, phase: "rescue", pending: rolled, last: null };
    }
    return settleCheck(state, rolled, check, "none", []);
  }

  function rescue(state, spend, rng = Math.random) {
    if (state.version !== 2 || state.phase !== "rescue" || state.focus < 1) throw new Error("There is no check to rescue.");
    if (typeof spend !== "boolean") throw new TypeError("Choose whether to spend Focus.");
    const check = preview(state, state.pending.choiceId);
    const bonus = [];
    if (spend) {
      const first = face(rng);
      bonus.push(first, ...surgesFor(first, rng));
    }
    return settleCheck(state, state.pending, check, spend ? "spend" : "accept", bonus);
  }

  function advance(state) {
    if (state.phase !== "result") throw new Error("Roll an approach first.");
    if (state.hull === 0) return { ...state, phase: "lost" };
    const sectorFinished = state.node === sectors[state.sector].encounters.length - 1;
    if (sectorFinished && state.sector === sectors.length - 1) {
      return { ...state, phase: state.last.success ? "won" : "lost" };
    }
    if (sectorFinished) return { ...state, phase: "upgrade" };
    return { ...state, phase: "encounter", node: state.node + 1, last: null };
  }

  function upgrade(state, skill) {
    if (state.phase !== "upgrade") throw new Error("Training is available between sectors.");
    if (!skillIds.includes(skill)) throw new RangeError("Choose an available skill.");
    return {
      ...state, phase: "encounter", sector: state.sector + 1, node: 0, last: null,
      focus: Math.min(state.maxFocus, state.focus + 1),
      skills: { ...state.skills, [skill]: state.skills[skill] + 1 },
      upgrades: [...state.upgrades, skill]
    };
  }

  function replayFaces(faces, transition) {
    if (!faces.every(n => Number.isInteger(n) && n >= 1 && n <= 6)) throw new Error("Invalid die face.");
    let index = 0;
    const next = transition(() => (faces[index++] - 0.5) / 6);
    if (index !== faces.length) throw new Error("Unexpected dice after the roll.");
    return next;
  }

  function replayBase(state, entry) {
    const legacy = state.version === 1;
    if (legacy && entry.focusSpent !== 0 && entry.focusSpent !== 1) throw new Error("Invalid Focus spend.");
    const focused = legacy && entry.focusSpent === 1;
    const choice = choiceFor(state, entry.choiceId);
    if (!Array.isArray(entry.dice) || entry.dice.length !== pool(state, choice.skill, focused) ||
        !Array.isArray(entry.surges) || entry.surges.length > 2) throw new Error("Invalid dice pool.");
    return replayFaces([...entry.dice, ...entry.surges], rng => legacy
      ? resolve(state, choice.id, focused, rng)
      : roll(state, choice.id, rng));
  }

  function replayEntry(state, entry) {
    const next = replayBase(state, entry);
    if (state.version === 1) return next;
    if (!Array.isArray(entry.bonus) || entry.bonus.length > 3) throw new Error("Invalid Focus dice.");
    if (next.phase === "result") {
      if (entry.decision !== "none" || entry.bonus.length) throw new Error("Unexpected rescue decision.");
      return next;
    }
    if (entry.decision !== "accept" && entry.decision !== "spend") throw new Error("Missing rescue decision.");
    return replayFaces(entry.bonus, rng => rescue(next, entry.decision === "spend", rng));
  }

  // Rebuild from raw dice and decisions. Resource changes, ferry effects and
  // display text all come from the rules in force when the expedition began.
  function restore(saved) {
    if (!saved || ![1, 2].includes(saved.version) || !skillIds.includes(saved.specialty)) return null;
    if (!Array.isArray(saved.log) || saved.log.length > 9) return null;
    if (!Array.isArray(saved.upgrades) || saved.upgrades.length > 2) return null;
    if (saved.version === 2 && saved.phase !== "rescue" && saved.pending !== null) return null;
    let state = create(saved.specialty, saved.version);
    try {
      for (const entry of saved.log) {
        state = replayEntry(state, entry);
        if (state.log.length === saved.log.length && saved.phase === "result") break;
        state = advance(state);
        if (state.phase === "upgrade" && state.upgrades.length < saved.upgrades.length) {
          state = upgrade(state, saved.upgrades[state.upgrades.length]);
        }
      }
      if (saved.version === 2 && saved.phase === "rescue") {
        if (!saved.pending || "decision" in saved.pending || "bonus" in saved.pending) return null;
        state = replayBase(state, saved.pending);
      }
    } catch {
      return null;
    }
    if (state.upgrades.length !== saved.upgrades.length || state.phase !== saved.phase ||
        state.sector !== saved.sector || state.node !== saved.node) return null;
    return state;
  }

  const game = { specialties, sectors, create, encounter, pool, projectOutcome, stakesFor, preview,
    rescueChance, passChance, resolve, roll, rescue, advance, upgrade, restore };
  if (typeof window !== "undefined") window.FallowGame = game;
  if (typeof module !== "undefined" && module.exports) module.exports = game;
})();
