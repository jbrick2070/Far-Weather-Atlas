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

  function approach(skill, label, target, description, hit, miss) {
    return { id: skill, skill, label, target, description, hit, miss };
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
            approach("pilot", "Catch its orbit", 8, "Draw close for a supply pouch. A bad pass costs 1 hull.",
              effect("You match its tumble and lift a pouch from the hook. Inside is a paper bearing, written with a carpenter's pencil.", 0, 1),
              effect("The antenna scores your bow. A pencilled bearing flashes past the window just slowly enough to copy.", -1)),
            approach("rigger", "Net the buoy", 10, "Salvage 2 supplies. A torn net costs 1 supply.",
              effect("The buoy settles into your net. Its spare fittings are good, and its drum has saved a week's worth of pressure warnings.", 0, 2),
              effect("A loose spar tears the net. You bring the recorder aboard on the last good strand.", 0, -1)),
            approach("listener", "Tune the carrier", 7, "Trace the call from safety. A long sweep costs 1 supply.",
              effect("Behind the weather tone, a woman's voice repeats a set of coordinates. It breaks off each time on the same breath."),
              effect("The receiver spends a whole cell peeling back the static. One set of coordinates survives.", 0, -1))
          ]
        },
        {
          id: "threads",
          name: "Spindle Field",
          description: "Strands of abandoned tow cable cross your bearing. Sun-warmed sections pull taut. The dark lengths drift slack.",
          choices: [
            approach("rigger", "Wind in the slack", 10, "Recover 2 supplies. A seized drum costs 1 hull.",
              effect("The winch gathers two clean coils. Your hold smells of warm machine oil for the first time in months.", 0, 2),
              effect("A cable knot locks the drum and wrenches its foot free. You cut loose and seal the bolt holes.", -1)),
            approach("listener", "Hear the tension", 8, "Find a quiet lane. A false echo costs 1 supply.",
              effect("You tap the outside plate and listen. The still cables answer low. Their shadows mark a clean lane."),
              effect("A second echo masks the quiet lane. You spend a flare mapping the cables one shadow at a time.", 0, -1)),
            approach("pilot", "Ride the shadow", 9, "Use the cool cables for cover. A snag costs 2 hull.",
              effect("With the light at your stern, you slip past coils so wide they take a minute to cross the glass."),
              effect("A warming cable snags the bow. You shed two outer plates before it breaks free.", -2))
          ]
        },
        {
          id: "lock",
          name: "A Door in the Dark",
          description: "An empty ferry drifts across the lane. Frost on its galley window spells OUTSIDE. Three suit lamps are clipped to its outer rail.",
          choices: [
            approach("listener", "Answer the lamps", 9, "Guide the ferry crew aboard. A delay costs 1 supply.",
              effect("The lamps answer in shifts. Three tired people come aboard with one request. Get a storm warning to the shelters."),
              effect("The ice scatters your lamp signals. By the time all three people are aboard, the cabin heater has drained a cell.", 0, -1)),
            approach("pilot", "Match the rail", 11, "A close transfer recovers 1 supply. A hard dock costs 2 hull.",
              effect("All three step across the narrow gap. The last one brings a sealed crate and a drawing of the weather station.", 0, 1),
              effect("You strike the rail hard enough to crack the docking collar. The three ferry hands pull one another across.", -2)),
            approach("rigger", "Bridge the gap", 9, "Transfer the crew and patch 1 hull. A lost bridge costs 2 supplies.",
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
            approach("listener", "Separate the echo", 11, "Locate a stocked service dish for 2 supplies. A late fix costs 1 supply.",
              effect("You erase the forecast from the recording. The bare knock leads to a dish whose service locker still holds fresh cells.", 0, 2),
              effect("One dish after another reflects the knock. A cell runs dry before you find the dish that made it.", 0, -1)),
            approach("rigger", "Ground the dishes", 9, "Quiet the interference. A fused lead costs 1 hull.",
              effect("One copper lead silences an entire bank. Through the quiet comes the station's bearing, clear as a tuning fork."),
              effect("A lead fuses to the skin. The whole hull rings with the station's bearing while you pry it free.", -1)),
            approach("pilot", "Fly below the rims", 10, "Find a quiet approach. A tipped dish costs 1 hull.",
              effect("You dip below the dishes. In their shadow the old forecast falls away, leaving a single source ahead."),
              effect("A loose dish tips against your flank. Beyond its rim, the source finally stands out.", -1))
          ]
        },
        {
          id: "tender",
          name: "The Open Workshop",
          description: "A maintenance tender has split along its spine. Its workshop is exposed to space. A jar of screws hangs in the air, each screw still inside.",
          choices: [
            approach("rigger", "Fit a spare plate", 11, "Restore 2 hull. A buckled plate costs 1 supply.",
              effect("Your clamp fits the tender's plate exactly. When you tap the repaired seam, it answers with a single clear note.", 2),
              effect("The plate has warped in the cold. A box of fasteners disappears into the gap before you abandon it.", 0, -1)),
            approach("pilot", "Scoop the stores", 10, "Recover 2 supplies. Contact with the tender costs 2 hull.",
              effect("You turn the cargo mouth into the slow drift. Sealed stores bump gently against the webbing.", 0, 2),
              effect("A long cabinet tips out after the stores and drives its corner into your flank.", -2)),
            approach("listener", "Trace a live circuit", 9, "Recover a cell for 1 supply. A short costs 1 supply.",
              effect("You follow a faint hum to a cell strapped under the bench. Someone has written FULL on both ends.", 0, 1),
              effect("The loudest hum comes from a ground fault. It takes a fresh fuse to bring your receiver back.", 0, -1))
          ]
        },
        {
          id: "front",
          name: "The Pressure Line",
          description: "A line of white dust goes black from end to end. The storm has overtaken its own forecast. On the radio, someone in a shelter is counting children.",
          choices: [
            approach("pilot", "Skim the front", 12, "Catch a supply pod in the wake. A late turn costs 2 hull.",
              effect("The front lifts the skiff and carries it clear. You catch a loose supply pod before it spins away.", 0, 1),
              effect("The front rolls you once and bruises the outer ribs. The radio keeps counting through the whole turn.", -2)),
            approach("listener", "Time the lull", 10, "Slip through a measured gap. Waiting too long costs 2 supplies.",
              effect("The children's numbers vanish in bursts of static. You count the gaps instead and take the next one."),
              effect("The first lull is too short. By the second, the heat exchangers have used two cells.", 0, -2)),
            approach("rigger", "Brace the keel", 11, "Strengthen the frame for 1 hull. A failed brace costs 2 hull.",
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
            approach("pilot", "Thread the iris", 13, "Recover 1 supply from the dock. A scrape costs 2 hull.",
              effect("You cross the sill as sunlight touches the motor. A locker on the inner face holds a fresh bottle.", 0, 1),
              effect("The petal closes on your aft quarter and peels away a strip of skin. The cabin makes it inside.", -2)),
            approach("rigger", "Jack the petals", 12, "Open the dock and restore 1 hull. Broken jacks cost 2 supplies.",
              effect("The petals spread. Once inside, you use the jacks a second time to press a crease out of your hull.", 1),
              effect("The second jack snaps as the cabin crosses. You leave both jacks in the iris.", 0, -2)),
            approach("listener", "Read the motor hum", 10, "Map an open interval. A missed interval costs 2 supplies.",
              effect("A click precedes each movement. You count three clicks and the ferry hands push the skiff cleanly through."),
              effect("The hum stalls in the cold. Two heater cells expire before the opening comes round again.", 0, -2))
          ]
        },
        {
          id: "ledger",
          name: "The Paper Forecast",
          description: "Behind the station glass sits a roll of waxed paper, covered in pressure marks. The last mark is fresh. The broadcast mast has been silent for six days.",
          choices: [
            approach("listener", "Read the pressure marks", 12, "Recover the forecast and 1 supply. A long reading costs 1 supply.",
              effect("The marks give you the arrival time for each shelter. A spare recorder cell is tied inside the spool.", 0, 1),
              effect("You read the marks by cabin light until a cell dies. The ferry hands copy the times onto their sleeves.", 0, -1)),
            approach("rigger", "Couple the recorder", 12, "Reuse its casing to patch 2 hull. A failed coupling costs 2 supplies.",
              effect("The recorder feeds the timing strip straight into your desk. Its empty shell makes a sound patch for the hull.", 2),
              effect("The adapter burns out. You salvage the times by hand using two spare rolls from the hold.", 0, -2)),
            approach("pilot", "Survey the storm edge", 11, "Confirm the timing by sight. A close pass costs 2 hull.",
              effect("Above the station roof you can see the storm and the shelters together. You mark each arrival by hand."),
              effect("The storm touches the glass sooner than you expect. You bring back the timings and a pair of cracked plates.", -2))
          ]
        },
        {
          id: "broadcast",
          name: "The Last Window",
          description: "The shelters rise into view for one final pass. You have the forecast, a silent mast, and enough time for one attempt to get the warning through.",
          choices: [
            approach("pilot", "Carry the warning", 14, "Fly a direct relay over the shelters. This roll decides the mission.",
              effect("You fly the length of the shelter chain, your running lights flashing the warning. Far below, roof lamps wink out as families go underground."),
              effect("The skiff clears the station after the last shelter has set. Your running lights mark empty ground.")),
            approach("rigger", "Raise the broken mast", 14, "Send the forecast over the old network. This roll decides the mission.",
              effect("You winch the mast upright from your skiff. A line of green lamps climbs its spine as every shelter acknowledges the warning."),
              effect("The mast turns half a degree too late. Your warning goes out over a horizon dark with weather.")),
            approach("listener", "Borrow the storm's voice", 14, "Carry the warning on the storm carrier. This roll decides the mission.",
              effect("You ride the forecast on the static itself. One by one, the voices from the shelters answer with their names."),
              effect("The forecast rides the carrier for three clear seconds. Then the front folds over it, and no shelter answers."))
          ]
        }
      ]
    }
  ];

  function create(specialty) {
    if (!skillIds.includes(specialty)) throw new RangeError("Choose a crew specialty.");
    const skills = { pilot: 2, rigger: 2, listener: 2 };
    skills[specialty]++;
    return {
      version: 1, specialty, sector: 0, node: 0, phase: "encounter",
      hull: 6, maxHull: 6, supplies: 3, maxSupplies: 6, focus: 2, maxFocus: 2,
      skills, log: [], upgrades: [], last: null
    };
  }

  function pool(state, skill, focus = false) {
    if (!skillIds.includes(skill)) throw new RangeError("Unknown skill.");
    return state.skills[skill] + (focus && state.focus > 0 ? 1 : 0);
  }

  function face(rng) {
    const n = rng();
    if (!(n >= 0 && n < 1)) throw new RangeError("Random value must be in [0, 1).");
    return Math.floor(n * 6) + 1;
  }

  function clamp(value, max) {
    return Math.max(0, Math.min(value, max));
  }

  function resolve(state, choiceId, focus = false, rng = Math.random) {
    if (state.phase !== "encounter") throw new Error("Finish the current step before rolling.");
    if (focus && state.focus < 1) throw new Error("No focus remains.");
    const scene = encounter(state);
    const choice = scene.choices.find(entry => entry.id === choiceId);
    if (!choice) throw new RangeError("Choose an available approach.");

    const dice = Array.from({ length: pool(state, choice.skill, focus) }, () => face(rng));
    const surges = [];
    let signal = dice[0];
    while (signal === 6 && surges.length < 2) {
      signal = face(rng);
      surges.push(signal);
    }
    const total = [...dice, ...surges].reduce((sum, n) => sum + n, 0);
    const success = total >= choice.target;
    const outcome = success ? choice.hit : choice.miss;
    const stock = state.supplies + outcome.supplies;
    const hull = clamp(state.hull + outcome.hull + Math.min(0, stock), state.maxHull);
    const supplies = clamp(stock, state.maxSupplies);
    const last = {
      sector: state.sector, node: state.node, encounterName: scene.name,
      choiceId, label: choice.label, skill: choice.skill, target: choice.target,
      dice, surges, total, success, text: outcome.text, focusSpent: focus ? 1 : 0,
      hullDelta: hull - state.hull, suppliesDelta: supplies - state.supplies
    };
    return {
      ...state, phase: "result", hull, supplies, focus: state.focus - last.focusSpent,
      log: [...state.log, last], last
    };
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

  // Rebuild from the dice and decisions. A saved game cannot introduce prose,
  // impossible rolls, forged resources, or a partially applied transition.
  function restore(saved) {
    if (!saved || saved.version !== 1 || !skillIds.includes(saved.specialty)) return null;
    if (!Array.isArray(saved.log) || saved.log.length > 9) return null;
    if (!Array.isArray(saved.upgrades) || saved.upgrades.length > 2) return null;
    let state = create(saved.specialty);
    try {
      for (const entry of saved.log) {
        if (!entry || !Array.isArray(entry.dice) || !Array.isArray(entry.surges)) return null;
        if (entry.focusSpent !== 0 && entry.focusSpent !== 1) return null;
        const choice = encounter(state).choices.find(c => c.id === entry.choiceId);
        if (!choice || entry.dice.length !== pool(state, choice.skill, entry.focusSpent)) return null;
        if (entry.surges.length > 2) return null;
        const faces = [...entry.dice, ...entry.surges];
        if (!faces.every(n => Number.isInteger(n) && n >= 1 && n <= 6)) return null;
        let index = 0;
        state = resolve(state, entry.choiceId, Boolean(entry.focusSpent), () => (faces[index++] - 0.5) / 6);
        if (index !== faces.length) return null;
        if (state.log.length === saved.log.length && saved.phase === "result") break;
        state = advance(state);
        if (state.phase === "upgrade" && state.upgrades.length < saved.upgrades.length) {
          state = upgrade(state, saved.upgrades[state.upgrades.length]);
        }
      }
    } catch {
      return null;
    }
    if (state.upgrades.length !== saved.upgrades.length || state.phase !== saved.phase ||
        state.sector !== saved.sector || state.node !== saved.node) return null;
    return state;
  }

  const game = { specialties, sectors, create, encounter, pool, resolve, advance, upgrade, restore };
  if (typeof window !== "undefined") window.FallowGame = game;
  if (typeof module !== "undefined" && module.exports) module.exports = game;
})();
