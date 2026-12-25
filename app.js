(() => {
  "use strict";

  const game = window.FallowGame;
  const record = window.FlightRecord;
  const screen = document.querySelector("#screen");
  const dialog = document.querySelector("#panel");
  const dialogContent = document.querySelector("#panel-content");
  const notice = document.querySelector("#notice");
  // These keys keep sound preferences from the original release.
  const soundKey = "fallow-signal.sound.v1";
  const musicKey = "far-weather-atlas.music.v1";
  const score = window.ExpeditionMusic;
  const atlasArt = window.VictoryAtlas;
  let atlas = null;
  let atlasLog = null;
  let releaseAtlasCanvas;
  if (typeof game?.roll !== "function" || !window.SaveSlots || !record) {
    screen.textContent = "The campaign could not load. Reload the game or extract the complete download and open index.html again.";
    return;
  }
  const images = ["assets/drift-wreck.webp", "assets/weather-array.webp", "assets/storm-horizon.webp"];
  const responsiveArt = name => ({wide:`assets/${name}.webp`,phone:`assets/${name}-phone.webp`});
  const encounterArt = {
    wake: responsiveArt("silent-buoy"),
    threads: responsiveArt("threads"),
    lock: { wide: "assets/ferry-rail.webp" },
    bowls: responsiveArt("bowls"),
    tender: responsiveArt("tender"),
    front: { ...responsiveArt("pressure-line"), approach:responsiveArt("pressure-line-approach") },
    iris: responsiveArt("iris"),
    ledger: responsiveArt("ledger"),
    broadcast: responsiveArt("broadcast")
  };
  const frontDuration = 12000;
  let frontStartedAt = null;
  const sectors = game.sectors;
  const encounterCount = sectors.reduce((count, sector) => count + sector.encounters.length, 0);
  const standby = game.create("pilot");
  const glyphs = {
    arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
    diagonal: '<path d="M6 18 18 6M7 6h11v11"/>',
    route: '<circle cx="5" cy="17" r="2.5"/><circle cx="19" cy="7" r="2.5"/><path d="M7.5 17h5a4 4 0 0 0 0-8h-1a2 2 0 0 1 0-4h4"/>',
    book: '<path d="M3 4.5c4-1.4 6-.5 9 1.3 3-1.8 5-2.7 9-1.3V19c-3.8-.8-6-.6-9 1.5C9 18.4 6.8 18.2 3 19zM12 6v14"/>',
    log: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8M8 12h8m-8 4h5"/>',
    vr: '<path d="M5 6h14c1.5 0 2 .8 2.3 2.4l.6 6.2c.1 1.9-.6 3-2.6 3h-2.7c-1.4 0-2.2-3-4.6-3s-3.2 3-4.6 3H4.7c-2 0-2.7-1.1-2.6-3l.6-6.2C3 6.8 3.5 6 5 6Z"/><path d="M6 11h3m6 0h3"/>',
    mute: '<path d="m3 9 4 0 5-4v14l-5-4H3zm13 0 5 6m0-6-5 6"/>',
    audio: '<path d="m3 9 4 0 5-4v14l-5-4H3zm13 0q3 3 0 6m2-9q6 6 0 12"/>',
    hull: '<path d="m12 2 8 4v6c0 4-4 7-8 10-4-3-8-6-8-10V6z"/><path d="m8 12 3 3 5-6"/>',
    supplies: '<path d="m3 8 9-5 9 5v9l-9 5-9-5zM3 8l9 5 9-5m-9 5v9M8 5l9 5"/>',
    focus: '<path d="m13 2-8 11h6l-1 9 9-13h-7z"/>',
    pulse: '<path d="M2 12h4l2-5 4 12 3-15 3 8h4"/>',
    cross: '<circle cx="12" cy="12" r="6.5"/><path d="M12 1v6m0 10v6M1 12h6m10 0h6"/>',
    ship: '<path d="m2 16 19-12-5 16-5-6-9 2Zm9-2L21 4"/>',
    pilot: '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
    rigger: '<path d="M14.5 4a5 5 0 0 0-6 6l-5.2 5.2a2.8 2.8 0 1 0 4 4l5.2-5.2a5.1 5.1 0 0 0 6.1-6.6l-3.3 3.3-2.8-2.8L16 4.5z"/>',
    listener: '<path d="M3 10v4m4-7v10m5-14v18m5-14v10m4-7v4"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
    close: '<path d="m5 5 14 14M5 19 19 5"/>',
    dot: '<circle cx="12" cy="12" r="4"/>',
    music: '<path d="M9 18V5l11-2v13M9 9l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="16" rx="3" ry="2"/>',
    dice: '<rect x="3" y="3" width="18" height="18" rx="3"/><path stroke-width="3" d="M8 8h.1m4 4h.1m4 4h.1"/>',
    save: '<path d="M4 3h13l3 3v15H4zM8 3v6h8V3m-9 18v-7h10v7"/>'
  };

  // The headset strokes the same icons from path data, so its basic shapes become
  // lines and arcs. Each shape starts from the corner, as it does in the markup.
  function outline(markup) {
    return Array.from(markup.matchAll(/<(\w+) ([^>]*)\/>/g),([,shape,list]) => {
      const attributes = Object.fromEntries(Array.from(list.matchAll(/([\w-]+)="([^"]*)"/g),([,name,value]) => [name,value]));
      // A dot on the page is a very short thick line. The console has one line width, so it gets a ring.
      if (shape === "path") return "M0 0" + attributes.d.replaceAll("h.1","m-.67 0a.72 .72 0 1 0 1.44 0a.72 .72 0 1 0-1.44 0m.77 0");
      const {x,y,width:w,height:h,cx,cy,r,rx = r || 0,ry = r} = Object.fromEntries(
        Object.entries(attributes).map(([name,value]) => [name,Number(value)]));
      if (shape === "rect") {
        const corner = (dx,dy) => `a${rx} ${rx} 0 0 1 ${dx*rx} ${dy*rx}`;
        return `M${x+rx} ${y}h${w-2*rx}${corner(1,1)}v${h-2*rx}${corner(-1,1)}h${2*rx-w}${corner(-1,-1)}v${2*rx-h}${corner(1,-1)}z`;
      }
      return `M${cx-rx} ${cy}a${rx} ${ry} 0 1 0 ${2*rx} 0a${rx} ${ry} 0 1 0 ${-2*rx} 0z`;
    }).join("");
  }
  const outlines = Object.fromEntries(Object.entries(glyphs).map(([id,markup]) => [id,outline(markup)]));

  function icon(id) {
    return '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">' + glyphs[id] + '</svg>';
  }
  function esc(value) {
    return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  }
  function button(id, label, cls = "primary", symbol = "") {
    return `<button type="button" class="${cls}" data-act="${esc(id)}">${esc(label)}${symbol ? icon(symbol) : ""}</button>`;
  }
  function labelSkill(id) { return game.specialties.find(role => role.id === id).name; }
  function number(n) { return String(n).padStart(2, "0"); }
  function ended() { return state && ["lost","won"].includes(state.phase); }

  const saves = window.SaveSlots.open({
    storage: () => window.localStorage, restore: game.restore,
    visit: window.SaveSlots.journal(() => window.indexedDB)
  });
  let state = saves.run;
  let deciding = false;
  let screenChanged = 0; // When the commands under the pointer were last replaced
  let sound = false;
  let music = false;
  let musicFailed = false;
  readPreferences();
  score?.watch(failed => { musicFailed = failed; soundControl(); });
  score?.enable(music);
  let place = "deck";
  let reading = null; // The guide section or log entry open in the headset
  let panel = null;
  let spendFocus = false;
  let audioContext;
  let vrError = "";
  let vrBusy = false;
  let vrOpen = false;
  let vrRoll = null;
  let announcementTimer;

  // Pictures and music stay in memory once they load, so a served page can say when
  // this tab no longer needs the server. A game opened from its folder is already local.
  const pageParts = ["ExpeditionMusic", "VictoryAtlas"];
  const headsetParts = ["FallowVR", "EncounterGeometry", "FerryMesh", "BuoyMesh", "PressureRecorder",
    "NeedleStation", "CockpitFinish", "CockpitFittings", "RollGauge"];
  const pictures = new Map(Array.from(document.querySelectorAll("link[rel=preload][as=image]"),link => [link.href,null]));
  let download = "";
  function keepPicture(path) {
    return new Promise(resolve => {
      const image = new Image();
      image.onload = () => { pictures.set(path,image); resolve(); };
      image.onerror = resolve;
      image.src = path;
    });
  }
  function showDownload(text) {
    download = text;
    const line = screen.querySelector("#download-status");
    if (line) line.innerHTML = download;
  }
  async function downloadMedia(again) {
    showDownload("Loading pictures and music");
    const [tracks] = await Promise.all([score?.missing(again),
      ...Array.from(pictures.keys()).filter(path => !pictures.get(path)).map(keepPicture)]);
    const files = (tracks || 0) + Array.from(pictures.values()).filter(image => !image).length;
    const lost = parts => parts.some(name => !window[name]);
    const broken = lost([...pageParts, ...headsetParts]);
    const result = broken ? `Part of the ${lost(pageParts) ? "game" : "headset view"} did not load. Reload to try again.`
      : files ? `${files} ${files === 1 ? "file" : "files"} did not load`
      : "Everything is loaded. This tab also plays offline.";
    showDownload(files && !broken ? result + ' <button data-act="download">Try again</button>' : result);
    if (again) announce(result); // The player asked for this one
  }

  function readPreferences() {
    try {
      sound = localStorage.getItem(soundKey) === "on";
      music = localStorage.getItem(musicKey) === "on";
    } catch { /* Use the session preferences. The save status reports denied storage. */ }
  }

  const heldSaves = {
    damaged: "The saved copy can no longer be read.",
    conflict: "Another tab saved a different version of events.",
    missing: "The saved copy was removed."
  };
  function saveMessage() {
    const { kind, parked } = saves.status();
    if (heldSaves[kind]) return `${heldSaves[kind]} Your progress is only in this tab.`;
    if (kind === "unavailable") return "Saving is unavailable in this browser.";
    if (kind === "parked") return "A newer save could not be read. This expedition still saves normally.";
    if (kind === "unreadable") return parked
      ? "The newest save could not be loaded. An earlier expedition is still saved."
      : "This save could not be loaded. Start a new expedition to replace it.";
    return "";
  }
  function runLabel(run) {
    return `${labelSkill(run.specialty)} · ${run.log.length} of ${encounterCount} checks flown`;
  }
  // Both displays offer the same decision when storage disagrees with this tab.
  function heldSave() {
    const { kind, stored } = saves.status();
    if (!heldSaves[kind]) return null;
    const copies = [`This tab holds ${runLabel(state)}.`, stored && `The save holds ${runLabel(stored)}.`];
    return {
      title: "Choose which expedition to keep", body: [saveMessage(), ...copies].filter(Boolean).join(" "),
      keep: "Save this expedition", discard: stored ? "Load the saved one" : "Discard this expedition"
    };
  }

  function delivered(s) {
    return s?.phase === "won" || (s?.phase === "result" && s.hull > 0 && s.last.success && game.encounter(s).id === "broadcast");
  }
  function setAtlas(log,start) {
    atlasLog = log;
    atlas = log && atlasArt ? {map:atlasArt.create(log),start} : null;
  }
  // Effects of a decision this tab made. Restored and remote runs skip them.
  function celebrate(launched) {
    vrRoll = vrOpen && (state.phase === "rescue" || state.phase === "result")
      ? { state, start: performance.now() } : null;
    if (state.phase === "result" && delivered(state)) {
      setAtlas(state.log,performance.now());
      score?.markVictory(state.last);
    }
    if (launched) score?.select(state,true);
  }
  function chirp(freq = 300) {
    if (!sound) return;
    try {
      audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
      if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
      const oscillator = audioContext.createOscillator(), gain = audioContext.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(freq, audioContext.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(freq * 1.35, audioContext.currentTime + .07);
      gain.gain.setValueAtTime(.035, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + .12);
      oscillator.connect(gain).connect(audioContext.destination);
      oscillator.start(); oscillator.stop(audioContext.currentTime + .13);
    } catch { /* Audio feedback is optional. */ }
  }

  function telemetry() {
    const s = state || standby;
    const metric = (label, key, max) => {
      const val = s[key];
      return `<div class="metric"><span class="metric-title">${icon(key)}${label}</span><span class="segments" aria-hidden="true">${Array.from({length:s[max]}, (_,i) => '<i class="' + (i < val ? "on" : "") + '"></i>').join("")}</span><span class="metric-num">${val} / ${s[max]}</span></div>`;
    };
    const status = !state ? "Standby" : state.hull === 0 ? "Hull lost" : ended() ? "Run ended" : "On mission";
    return `<aside><div class="section-head"><h2>${icon("pulse")}Skiff telemetry</h2><span class="micro indicated">${status}</span></div>
      <div class="telemetry">${metric("Hull","hull","maxHull")}${metric("Supplies","supplies","maxSupplies")}${metric("Focus","focus","maxFocus")}
      <div class="telemetry-note">${icon("ship")}${state ? labelSkill(state.specialty) + " aboard" : "Salvage skiff · starting loadout"}</div></div></aside>`;
  }
  function footer() {
    const status = saveMessage() || (state ? "Expedition saved on this device" : "Solo campaign · Progress saves on this device");
    return `<footer class="console-footer"><span>${icon("save")}${esc(status)}</span><span id="download-status">${download}</span>${state && !ended() ? '<button data-act="restart">Restart expedition</button>' : ""}</footer>`;
  }
  function saveAlert() {
    const held = heldSave();
    if (held) return `<section class="save-alert page-panel" aria-labelledby="save-alert-title"><h2 class="section-title" id="save-alert-title">${esc(held.title)}</h2><p class="prose">${esc(held.body)}</p>
      <div class="ending-actions">${button("save-keep",held.keep,"primary","save")}${button("save-discard",held.discard,"secondary")}</div></section>`;
    if (!saves.status().parked) return "";
    return `<section class="save-alert page-panel"><p class="prose">${esc(saveMessage())} ${esc(runLabel(saves.status().parked))}.</p>
      <div class="ending-actions">${button("save-resume","Resume the earlier expedition","secondary","arrow")}</div></section>`;
  }
  function hero() {
    const corners = ["tl","tr","bl","br"].map(corner => '<i aria-hidden="true" class="frame-corner ' + corner + '"></i>').join("");
    return `<section class="hero" aria-labelledby="brief-title">${corners}
      <div class="scope">${icon("cross")}ORBITAL SURVEY</div>
      <div class="hero-copy"><p class="eyebrow">Expedition brief</p><h1 id="brief-title">The Cinder<br>Reach</h1>
      <p class="hero-desc">A weather station has gone silent. Take your salvage skiff across three sectors and trace its final transmission.</p>
      <div class="hero-actions">${button("launch","Launch expedition","primary","arrow")}${button("guide","How to play","secondary","book")}</div></div>
      <div class="planet-caption" aria-hidden="true"><i></i>Cinder Reach &nbsp;/&nbsp; Outer orbit</div></section>`;
  }
  function chart() {
    return `<section><div class="section-head"><h2>${icon("route")}Sector chart</h2><span class="micro">Flight path · 3 sectors</span></div><div class="route-cards">${sectors.map((sector,i) =>
      `<button class="route-card" data-act="sector-${i}" aria-label="Inspect sector ${i+1}, ${esc(sector.name)}"><span class="card-image"><img src="${images[i]}" alt=""><span class="sector-tag">Sector ${number(i+1)}</span></span><span class="card-info"><strong>${esc(sector.name)}</strong><span class="card-meta">${sector.encounters.length} encounters${icon("diagonal")}</span></span></button>`
    ).join("")}</div></section>`;
  }
  function trace() {
    return `<div class="route-trace" aria-label="Flight path">${sectors.map((sector,i) => `<div class="${state.sector === i ? "current" : ""}">${icon(i < state.sector ? "check" : i === state.sector ? "ship" : "dot")}${number(i+1)} &nbsp; ${esc(sector.name)}${i === state.sector ? " · here" : ""}</div>`).join("")}</div>`;
  }
  function artPicture(art,attributes = "") {
    const phone = art.phone ? `<source media="(max-width: 600px)" srcset="${art.phone}">` : "";
    return `<picture${attributes}>${phone}<img src="${art.wide}" alt=""></picture>`;
  }
  function scene(eyebrow,title,body,{sector = state.sector, encounterId, progress = "", compact = false, showAtlas = false} = {}) {
    const art = encounterArt[encounterId];
    const plate = art ? artPicture(art,` data-fallback="${images[sector]}"`) : artPicture({wide:images[sector]});
    let approach = "";
    if (art?.approach && frontStartedAt !== null) {
      const age = performance.now()-frontStartedAt;
      if (age < frontDuration) approach = artPicture(art.approach,
        ` class="front-approach" style="animation-duration:${frontDuration}ms;animation-delay:-${age}ms"`);
    }
    const chart = showAtlas ? '<canvas class="victory-atlas" role="img" aria-label="Your flight log traces the skiff’s route to the Last Window. The warning spreads outward and the shelters answer."></canvas>' : "";
    return `<section class="scene${compact ? " rescue-brief" : ""}${showAtlas ? " victory-scene" : ""}"><div class="scene-art">${plate}${approach}${chart}</div>
      <div class="scene-copy"><p class="eyebrow"><span>${esc(eyebrow)}</span>${progress ? `<span class="sr-only">. </span><span class="scene-progress">${esc(progress)}</span>` : ""}</p>
      <h1>${esc(title)}</h1><p class="prose">${esc(body)}</p></div></section>`;
  }
  function crossingBrief() {
    const sector = state.sector + 1;
    const station = sectors.length - 1;
    const timing = sector === station ? "This is your last chance to train." : "You can train again at the next crossing.";
    const refill = state.focus < state.maxFocus ? " and regain one Focus" : ". Your Focus is already full";
    const body = `Ahead lies ${sectors[sector].name}. Add a permanent die to one skill${refill}. ${timing}`;
    // Preview one training choice against the current log. Never simulate future rolls or spend Focus.
    function forecast(trained, id, sceneId) {
      const node = sectors[station].encounters.findIndex(scene => scene.id === sceneId);
      const future = { ...trained, sector: station, node };
      const choice = game.encounter(future).choices.find(c => c.id === id);
      return approachView(choice, future, false);
    }
    const options = game.specialties.map(({id, name}) => {
      const trained = game.upgrade(state, id);
      const iris = forecast(trained, id, "iris");
      const relay = forecast(trained, id, "broadcast");
      const chance = pool => record.percent(game.passChance(pool, relay.target));
      const detail = [`${state.skills[id]} dice → ${relay.pool} dice.`,
        `Iris target ${record.targetRange(iris)}.`, iris.reason,
        sector < station && iris.target > iris.baseTarget && "You can repair it at the workshop.",
        `Final target ${record.targetRange(relay)}.`, relay.reason,
        `Chance ${chance(state.skills[id])} → ${chance(relay.pool)} before Focus.`].filter(Boolean).join(" ");
      return { id, name, detail };
    });
    return { sector, body, options };
  }
  function approachView(choice, run = state, focused = spendFocus) {
    if (run.version === 2) return game.preview(run, choice.id);
    return { pool: game.pool(run, choice.skill, focused), target: choice.target,
      baseTarget: choice.target, reason: "", ...game.stakesFor(run, choice) };
  }

  function actionPhase() {
    const item = game.encounter(state);
    const focusLabel = spendFocus ? "Focus on · +1 die" : "Use focus · +1 die";
    const focusButton = state.version === 1 ? `<button class="focus-btn" data-act="focus" aria-pressed="${spendFocus}" ${!state.focus ? "disabled" : ""}><span class="switch"></span>${state.focus ? focusLabel : "Focus depleted"}</button>` : "";
    const hint = state.log.length === 0 ? '<p class="first-roll-hint">Choose an action to roll its dice. Meet or beat the target to succeed.</p>' : "";
    const status = state.version === 2 ? `<div class="mobile-stats"><span>Hull <b>${state.hull}/${state.maxHull}</b></span><span>Supplies <b>${state.supplies}/${state.maxSupplies}</b></span><span>Focus <b>${state.focus}/${state.maxFocus}</b></span></div>` : "";
    const cards = item.choices.map(choice => {
      const check = approachView(choice);
      const reason = record.cause(check);
      return `<button class="action-card" data-act="roll-${choice.id}"><span class="action-icon">${icon(choice.skill)}</span><span><strong>${esc(choice.label)}</strong><small>${esc(check.stakes)}</small>${reason ? `<small class="cause">${esc(reason)}</small>` : ""}</span><span class="action-info">${check.pool} dice <em>${labelSkill(choice.skill)} · Target ${check.target}</em></span></button>`;
    });
    return `<div class="section-head"><h2>Choose an approach</h2>${focusButton}</div>${hint}${status}<div class="action-list">${cards.join("")}</div>`;
  }

  function rescueSummary(check) {
    return `${check.label}. Rolled ${check.total} against ${check.target}. ${check.shortfall} short. ${check.odds}. ${state.focus} Focus left.`;
  }

  function rescuePhase() {
    const check = record.pending(state);
    const consequence = check.endsOnMiss
      ? `<strong class="loss">${esc(check.acceptDetail)}</strong>`
      : esc(check.stakes);
    const choice = check.endsOnMiss ? "Spend one to add a die to this roll." : "Spend one to add a die to this roll, or accept the miss and keep it.";
    return `<div class="page-panel result-panel"><p class="eyebrow">${esc(check.label)}</p><h2 class="section-title" id="rescue-heading" tabindex="-1">${check.shortfall} short · ${check.odds}</h2>
      ${rolls(check)}<p class="prose">${consequence}</p><p class="prose">You have ${state.focus} Focus left. ${choice} ${check.refill}</p>
      <div class="ending-actions">${button("rescue-spend","Spend 1 Focus","primary","focus")}${button("rescue-accept","Accept miss","secondary")}</div></div>`;
  }
  function changes(last) {
    return record.resourceChanges(last).map(([value,key]) => `<span class="${value > 0 ? "gain" : "loss"}">${value > 0 ? "+" : ""}${value} ${key}</span>`).join(" &nbsp;·&nbsp; ") || "Resources steady";
  }
  function rolls(last) {
    function die(value, label, cls = "") {
      return `<span class="die ${cls}" role="img" aria-label="${label} ${value}">${value}</span>`;
    }
    const base = last.dice.map((value,i) => i ? die(value,"Die") : die(value,"Signal die","signal"));
    const surges = last.surges.map(value => die(value,"Surge die","signal"));
    const focus = (last.bonus || []).map(value => die(value,"Focus die","focus-die"));
    const reason = record.cause(last);
    return `<div class="roll-line"><span class="dice">${[...base,...surges].join("")}${focus.length ? `<span class="dice-source">Focus</span>${focus.join("")}` : ""}</span><span class="roll-total"><b>${last.total}</b> / target ${last.target}</span></div>${reason ? `<p class="cause">${esc(reason)}</p>` : ""}`;
  }
  function continueLabel() {
    if (state.hull === 0 || (record.lastStop(state) && state.sector === sectors.length - 1)) return "View debrief";
    return record.lastStop(state) ? "Enter sector crossing" : "Next encounter";
  }
  function resultPhase() {
    const last = state.last;
    return `<div class="page-panel result-panel"><span class="eyebrow">${last.success ? "Check passed" : "Check failed"}</span><h2 class="section-title">${esc(last.label)}</h2>
      ${rolls(last)}<p class="prose">${esc(last.text)}</p><p class="subtle">${changes(last)}</p><div class="ending-actions">${button("advance",continueLabel(),"primary","arrow")}</div></div>`;
  }
  function option(id,label,body,symbol) {
    return `<button class="select-row" data-act="${esc(id)}">${icon(symbol)}<span><strong>${esc(label)}</strong><small>${esc(body)}</small></span>${icon("arrow")}</button>`;
  }
  function ending() {
    const victory = state.phase === "won";
    const heading = victory ? "The warning got through." : state.hull === 0 ? "The skiff falls silent." : "The window closed.";
    const body = state.hull === 0 ? "The last hull plate gives way. Your route and the choices that brought you here are preserved in the flight log." : state.last.text;
    return scene("Expedition debrief · " + (victory ? "Mission complete" : "Mission lost"),heading,body,{showAtlas:Boolean(atlas)}) +
      `<div class="scene-layout"><div class="page-panel"><h2 class="section-title">Expedition summary</h2><p class="prose" style="margin-top:10px">${state.log.length} of ${encounterCount} encounters flown · ${state.log.filter(l=>l.success).length} checks passed · ${labelSkill(state.specialty)} specialty</p>
      <div class="ending-actions">${button("log","Read flight log","secondary","log")}${button("launch","Fly again","primary","arrow")}</div></div>${telemetry()}</div>`;
  }
  function deck() {
    if (!state) return hero() + '<div class="deck-grid">' + chart() + telemetry() + '</div>';
    if (ended()) return ending();
    const crossing = state.phase === "upgrade" ? crossingBrief() : null;
    const item = game.encounter(state);
    let action;
    if (crossing) action = `<div class="section-head"><h2>Choose a skill</h2></div><div class="action-list">${crossing.options.map(s => option("train-"+s.id,s.name,s.detail,s.id)).join("")}</div>`;
    else if (state.phase === "result") action = resultPhase();
    else if (state.phase === "rescue") action = rescuePhase();
    else action = actionPhase();
    const currentSector = sectors[state.sector];
    let brief;
    if (atlas) {
      brief = scene(item.name,"The warning got through.","Your warning reaches the shelter chain. Replies arrive from farther out.",{showAtlas:true});
    } else if (crossing) {
      const {sector,body} = crossing;
      brief = scene("Sector crossing","Train for the next sector",body,{sector});
    } else {
      const progress = `Encounter ${state.node+1} of ${currentSector.encounters.length}`;
      brief = scene(`Sector ${number(state.sector+1)} · ${currentSector.name}`,item.name,item.description,{encounterId:item.id,progress,compact:state.phase === "rescue"});
    }
    return brief + `<div class="scene-layout${state.version === 2 && state.phase === "encounter" ? " with-mobile-stats" : ""}"><section>${action}</section><div class="side-stack">${telemetry()}${trace()}</div></div>`;
  }
  function guidePage() {
    return `<div class="page-head"><p class="eyebrow">Crew reference</p><h1>Field guide</h1><p class="prose">Everything you need for a run through the Cinder Reach.</p></div>
      <div class="guide-grid">${record.guide(state?.version).map(({icon:symbol,title,body}) => `<article class="page-panel">${icon(symbol)}<h2>${esc(title)}</h2><p class="prose">${esc(body)}</p></article>`).join("")}</div>
      <div class="ending-actions">${button("deck","Return to command deck","secondary","arrow")}</div>`;
  }
  function returnLabel() {
    return state?.phase === "rescue" ? "Return to Focus decision" : "Return to command deck";
  }
  function logPage() {
    const rows = record.entries(state).map((e,i) => {
      const status = e.outcome === "pending" ? esc(e.status) : `<span class="${e.outcome === "passed" ? "gain" : "loss"}">${e.status}</span>`;
      const story = `<strong>${esc(e.label)}</strong>${e.story ? " · " + esc(e.story) : ""}`;
      return `<details class="log-item page-panel" ${i ? "" : "open"}><summary><span class="micro">${e.stop}</span><strong>${esc(e.name)}</strong>${status}</summary>
        <p class="prose">${story}</p>${rolls(e.roll)}${e.facts.map(fact => `<p class="prose">${esc(fact)}</p>`).join("")}
        <p class="subtle">${e.outcome === "pending" ? esc(e.changes) : changes(e.roll)}</p></details>`;
    });
    const back = button("deck",returnLabel(),"secondary","arrow");
    const list = rows.length
      ? `<div class="log-list">${rows.join("")}</div><div class="ending-actions">${back}</div>`
      : `<div class="page-panel empty-log">${icon("log")}<h2 class="section-title">Awaiting first roll</h2><p class="prose">Each approach, dice roll, and outcome will appear here as you fly.</p>${back}</div>`;
    return `<div class="page-head"><p class="eyebrow">Expedition record</p><h1>Flight log</h1></div>${list}`;
  }
  function soundControl() {
    const control = document.querySelector("#sound-button");
    control.innerHTML = icon(sound ? "audio" : "mute");
    control.setAttribute("aria-label","Sound effects");
    control.setAttribute("aria-pressed",String(sound));
    control.title = "Sound effects " + (sound ? "on" : "off");
    const musicButton = document.querySelector("#music-button");
    // "No music" states a problem. A pressed state would contradict it.
    if (musicFailed) musicButton.removeAttribute("aria-pressed");
    else musicButton.setAttribute("aria-pressed",String(music));
    musicButton.lastElementChild.textContent = musicFailed ? "No music" : "Music";
    musicButton.title = musicFailed ? "Expedition music could not load" : "Expedition music " + (music ? "on" : "off");
    document.querySelector("#music-status").textContent = musicFailed
      ? "Expedition music could not load. The flight goes on without it. Turn music off and on to try again." : "";
  }
  function mountAtlasCanvas() {
    releaseAtlasCanvas?.();
    releaseAtlasCanvas = null;
    const canvas = screen.querySelector(".victory-atlas");
    const ctx = canvas?.getContext("2d");
    if (!ctx || !atlas) return;
    const chart = atlas;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame;
    function paint() {
      cancelAnimationFrame(frame);
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const density = Math.min(window.devicePixelRatio || 1,2);
      const pw = Math.round(w*density), ph = Math.round(h*density);
      if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
      ctx.setTransform(pw/w,0,0,ph/h,0,0);
      if (motion.matches) chart.start = null;
      const elapsed = chart.start === null ? atlasArt.duration : Math.min(atlasArt.duration,performance.now()-chart.start);
      atlasArt.draw(ctx,chart.map,elapsed,0,0,w,h);
      if (elapsed < atlasArt.duration) frame = requestAnimationFrame(paint);
    }
    const observer = new ResizeObserver(paint);
    observer.observe(canvas);
    motion.addEventListener("change",paint);
    releaseAtlasCanvas = () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      motion.removeEventListener("change",paint);
    };
    paint();
  }
  function render() {
    const log = delivered(state) ? state.log : null;
    if (log !== atlasLog) setAtlas(log,null);
    const atFront = state && !ended() && state.phase !== "upgrade" && game.encounter(state).id === "front";
    if (!atFront) frontStartedAt = null;
    else if (frontStartedAt === null) {
      // A restored roll has already met the front. Live rolls keep the approach clock.
      frontStartedAt = performance.now() - (state.phase === "encounter" ? 0 : frontDuration);
    }
    score?.select(state);
    const page = place === "guide" ? guidePage() : place === "log" ? logPage() : deck();
    screen.innerHTML = saveAlert() + page + footer();
    mountAtlasCanvas();
    document.querySelectorAll(".main-nav button").forEach(b => {
      if (b.dataset.act === place) b.setAttribute("aria-current","page"); else b.removeAttribute("aria-current");
    });
    let title = screen.querySelector("h1")?.innerText.replace(/\s+/g," ").trim();
    if (place === "deck" && state?.phase === "result") title = state.last.success ? "Check passed" : "Check failed";
    if (place === "deck" && state?.phase === "rescue") title = "Spend Focus or accept the miss";
    document.title = (title || "Command deck") + " — Far Weather Atlas";
    soundControl();
  }
  function showDialog(type) {
    panel = type;
    let tag, title, html;
    if (type === "crew") {
      tag = "Prepare for launch"; title = "Choose your specialty";
      html = '<p class="prose">Your specialty rolls three dice. The other two skills roll two. Choose your role to launch.</p><div class="option-list">' + game.specialties.map(r=>option("crew-"+r.id,r.name,r.description,r.id)).join("") + '</div>';
    } else if (type.startsWith("sector-")) {
      const n = Number(type.slice(7)), sector = sectors[n]; tag = "Sector " + number(n+1); title = sector.name;
      html = `<p class="prose">${esc(sector.description)}</p><ol class="sector-list">${sector.encounters.map(e=>"<li>"+esc(e.name)+"</li>").join("")}</ol><div class="dialog-actions">${button("launch","Launch expedition","primary","arrow")}</div>`;
    } else if (type === "restart") {
      tag = "Expedition control"; title = "Start another expedition?";
      html = '<p class="prose">Launching with a new specialty replaces this expedition and its flight log. Your current run stays saved until you choose a specialty.</p><div class="dialog-actions">' + button("close","Keep flying","secondary") + button("launch","Choose specialty","primary","arrow") + '</div>';
    } else {
      tag = "Seated cockpit"; title = "Enter VR";
      html = '<p class="prose">' + esc(vrError || "Open the game in a WebXR browser with a connected headset. Use HTTPS, or localhost on a computer connected to the headset. Point at a cockpit control and select it to play.") + '</p><div class="dialog-actions">' + button("close","Return to console","primary") + '</div>';
    }
    dialogContent.innerHTML = `<div class="dialog-body"><div class="dialog-top"><p class="eyebrow">${tag}</p><button class="icon-btn" data-act="close" aria-label="Close dialog">${icon("close")}</button></div><h2 id="panel-title">${esc(title)}</h2>${html}</div>`;
    if (!dialog.open) dialog.showModal();
    screenChanged = performance.now();
    dialog.querySelector(".icon-btn").focus();
  }
  function closeDialog() {
    if (dialog.open) { dialog.close(); screenChanged = performance.now(); }
    panel = null;
  }
  function announce(text) {
    clearTimeout(announcementTimer);
    notice.textContent = "";
    announcementTimer = setTimeout(() => { notice.textContent = text; }, 40);
  }
  function announceTurn() {
    if (state.phase === "result") {
      const l = state.last;
      announce(`${l.label}. Check ${l.success ? "passed" : "failed"}. Rolled ${l.total}, target ${l.target}. ${record.changeText(l)}.`);
    } else if (state.phase === "rescue") {
      const check = record.pending(state);
      announce(`${rescueSummary(check)} Spend one Focus to add a die, or accept the miss. ${check.acceptDetail} ${check.refill}`.trim());
    } else {
      announce(screen.querySelector("h1").textContent);
    }
  }
  function goTop() {
    screenChanged = performance.now();
    screen.focus({preventScroll:true});
    window.scrollTo({top:0,behavior:"auto"});
  }

  function cockpitView() {
    const s = state || standby;
    const stats = [`Hull ${s.hull}/${s.maxHull}`,`Supplies ${s.supplies}/${s.maxSupplies}`,`Focus ${s.focus}/${s.maxFocus}`];
    const held = heldSave();
    const saveKind = saves.status().kind;
    const saveNotice = held ? "Unsaved · review" : saveKind === "unavailable" ? "Saving unavailable"
      : saveKind === "unreadable" ? "Unreadable save" : "";
    const view = {
      eyebrow: "Expedition brief", title: "The Cinder Reach",
      body: "Find the source of the weather buoy’s signal and carry the storm warning to the shelters.",
      stats, saveNotice, saveReview: Boolean(held), actions: [], music, musicFailed, sound,
      tools: {guide:outlines.book,log:outlines.log,music:outlines.music,sound:outlines.audio,mute:outlines.mute,exit:outlines.close,roll:outlines.dice},
      scene: state ? state.sector : 0
    };
    const symbols = {
      launch: "ship", close: "close", deck: "arrow", advance: "arrow", log: "log",
      "rescue-spend": "focus", "rescue-accept": "check", focus: "focus"
    };
    const act = (id,label,detail = "",symbol = symbols[id]) => ({id,label,detail,symbol: outlines[symbol]});
    const opening = !state || (state.sector === 0 && state.node === 0 && state.version === 2 && !ended());
    if (opening) Object.assign(view,{encounterId:"wake",compact:true,buoyClose:true});
    if (state && ["encounter","rescue","result"].includes(state.phase)) {
      view.compact = state.version === 2;
      view.encounterId = game.encounter(state).id;
      if (view.encounterId === "front") view.frontClock = {start:frontStartedAt,duration:frontDuration};
    } else if (state?.phase === "won" || (state?.phase === "lost" && state.hull > 0)) {
      view.encounterId = "broadcast";
    }
    view.pouchTaken = view.encounterId === "wake" && state?.phase === "result" &&
      state.last.skill === "pilot" && state.last.success;
    if (view.encounterId === "broadcast" && delivered(state)) view.relaySkill = state.last.skill;
    if (panel === "crew") {
      return {...view,compact:!state,eyebrow:"Prepare for launch",title:"Choose your specialty",body:"Your specialty starts with three dice. Your other skills start with two.",
        actions:[...game.specialties.map(r=>act("crew-"+r.id,r.name,r.description,r.id)),act("close","Back")]};
    }
    const returnAction = act("deck",state?.phase === "rescue" ? "Return to Focus decision" : ended() ? "Return to debrief" : "Return to console");
    if (place === "saves" && held) {
      return {...view,compact:false,eyebrow:"Expedition record",title:held.title,body:held.body,
        actions:[act("save-keep",held.keep),act("save-discard",held.discard),returnAction]};
    }
    // One subject at a time on the left. Its neighbours stay beside the way back.
    function reader(eyebrow,title,items,empty) {
      const open = items.find(item => item.id === reading) || items[0];
      const actions = items.map(item => ({...act(item.id,item.label,item.detail),symbol:outlines[item.symbol],selected:item === open}));
      return {...view,compact:false,eyebrow,title,roll:open?.roll,body:open?.body || empty,actions:[returnAction,...actions]};
    }
    if (place === "guide") {
      return reader("Crew reference","Field guide",record.guide(state?.version).map(({icon:symbol,title,body},i) =>
        ({id:"read-section-"+i,label:title,symbol,body:`${title}\n\n${body}`})));
    }
    if (place === "log") {
      const symbol = {pending:"focus",passed:"check",failed:"close"};
      return reader("Expedition record","Flight log",record.entries(state).map(e => ({
        id:"read-check-"+e.turn,label:e.name,detail:`${e.stop} · ${e.status} · ${e.roll.total} / ${e.roll.target}`,symbol:symbol[e.outcome],roll:e.roll,
        body:[`${e.name} · ${e.label}.`,e.story,e.cause,...e.facts,e.changes + "."].filter(Boolean).join(" ").replace(/\.\.$/,".")
      })),"Awaiting first roll.");
    }
    if (!state) {
      const actions = [act("launch","Launch expedition")];
      if (saves.status().parked) actions.push(act("save-resume","Resume the earlier expedition",runLabel(saves.status().parked)));
      return {...view,body:[view.body,saveMessage()].filter(Boolean).join(" "),actions};
    }
    if (atlas) view.atlas = atlas;
    if (ended()) {
      const victory = state.phase === "won";
      const actions = [act("log","Read flight log"),act("launch","Fly again")];
      return {...view,eyebrow:"Expedition debrief",title:victory ? "Warning delivered" : "Mission lost",body:state.hull === 0 ? "Your skiff lost its last hull plate." : state.last.text,actions};
    }
    if (state.phase === "upgrade") {
      const {sector,body,options} = crossingBrief();
      return {...view,scene:sector,eyebrow:"Sector crossing",title:"Train one skill",body,actions:options.map(r=>act("train-"+r.id,r.name,r.detail,r.id))};
    }
    const e = game.encounter(state);
    const sector = sectors[state.sector];
    const heading = `Sector ${state.sector+1} · ${sector.name} · Encounter ${state.node+1}/${sector.encounters.length}`;
    if (state.phase === "rescue") {
      const check = record.pending(state);
      return {...view,rescue:true,eyebrow:heading,title:"Spend Focus?",body:[`${check.label}. ${check.shortfall} short. ${state.focus} Focus left.`,check.refill,record.cause(check),!check.endsOnMiss && check.stakes].filter(Boolean).join(" "),
        roll:check, actions:[act("rescue-spend","Spend 1 Focus",`Add a die to this roll. ${check.chance === 1 ? "It passes this check." : check.odds + "."}`),act("rescue-accept","Accept miss",check.acceptDetail)]};
    }
    if (state.phase === "result") {
      const l = state.last;
      return {...view,eyebrow:heading,title:l.success ? "Check passed" : "Check failed",
        roll:l, body:[l.label + ".",record.cause(l),l.text,record.changeText(l) + "."].filter(Boolean).join(" "),
        recorder:e.id === "wake" ? {outcome:l.success ? "hit" : "miss",skill:l.skill,start:vrRoll?.state === state ? vrRoll.start : null} : null,
        actions:[act("advance",continueLabel())]};
    }
    const reasons = [];
    const actions = e.choices.map(c => {
      const check = approachView(c);
      if (check.reason) reasons.push(`${c.label}. ${record.cause(check)}`);
      return {...act("roll-"+c.id,c.label,`${labelSkill(c.skill)} · ${check.pool}d6 vs ${check.target}. ${check.stakes}`,c.skill),
        skill:labelSkill(c.skill),pool:check.pool,target:check.target,stakes:check.stakes};
    });
    if (state.version === 1 && state.focus) actions.push(act("focus",spendFocus ? "Focus on · turn off" : "Use focus · add one die"));
    return {...view,eyebrow:heading,title:e.name,body:[e.description,...reasons].join(" "),actions};
  }
  async function enterVR() {
    if (vrBusy || vrOpen) return;
    vrBusy = true;
    try {
      if (!window.isSecureContext || !window.FallowVR || !navigator.xr) {
        vrError = window.FallowVR ? "" : "The headset view did not load. Reload the page and try again. The expedition still plays here.";
        showDialog("vr"); return;
      }
      vrRoll = null;
      closeDialog();
      await window.FallowVR.enter({view:cockpitView,activate:dispatch,onExit:() => { vrOpen = false; vrRoll = null; closeDialog(); render(); }});
      vrOpen = true; place = "deck"; render();
    } catch (err) {
      if (err.name === "NotSupportedError") vrError = "";
      else if (err.name === "AbortError") vrError = "The headset session ended before the cockpit was ready. Select Enter VR to try again.";
      else vrError = "The headset session could not start. Check that the headset is connected and allow immersive mode in your browser, then try again.";
      showDialog("vr");
    } finally { vrBusy = false; }
  }
  function showSavedRun(message = "Expedition updated in another tab.") {
    state = saves.run;
    if (!state || place === "saves") place = "deck";
    spendFocus = false;
    const reading = dialog.open || screen.contains(document.activeElement);
    closeDialog(); render();
    screenChanged = performance.now();
    if (reading) screen.focus({preventScroll:true}); // The control that had focus is gone
    announce(saveMessage() || message);
  }
  // A decision consumes dice only after the save module confirms that the run
  // on screen is still the saved one. The headset waits for the same promise.
  async function decide(work, {launched = false, restored = false} = {}) {
    if (deciding) return;
    deciding = true;
    screen.setAttribute("aria-busy","true");
    let outcome;
    try { outcome = await work(); }
    finally {
      deciding = false;
      screen.removeAttribute("aria-busy");
    }
    if (outcome.status !== "done") {
      showSavedRun(outcome.status === "busy" ? "Another tab is saving. Nothing was rolled. Try again."
        : "Expedition updated in another tab. Your last choice was not used.");
      goTop();
      return;
    }
    state = saves.run;
    if (state !== outcome.run) { showSavedRun(); return; }
    if (restored) vrRoll = null;
    else if (state) celebrate(launched);
    if (launched || !state) { closeDialog(); place = "deck"; }
    if (place === "saves") place = "deck";
    spendFocus = false;
    render();
    if (state?.phase === "rescue") {
      const heading = screen.querySelector("#rescue-heading");
      heading?.focus();
      screenChanged = performance.now();
      if (window.matchMedia("(max-width: 740px)").matches) heading?.closest(".result-panel").scrollIntoView({block:"start"});
    } else goTop();
    if (state) announceTurn();
    else announce(screen.querySelector("h1").textContent);
  }
  function transitionFor(id) {
    if (id.startsWith("crew-") && panel === "crew") return () => game.create(id.slice(5),2);
    if (id.startsWith("roll-") && state?.phase === "encounter") {
      const choice = id.slice(5), focused = spendFocus;
      return run => run.version === 1 ? game.resolve(run,choice,focused) : game.roll(run,choice);
    }
    if ((id === "rescue-spend" || id === "rescue-accept") && state?.phase === "rescue")
      return run => game.rescue(run,id === "rescue-spend");
    if (id === "advance" && state?.phase === "result") return game.advance;
    if (id.startsWith("train-") && state?.phase === "upgrade") return run => game.upgrade(run,id.slice(6));
    return null;
  }
  // Campaign decisions return a promise. Every other command finishes at once.
  function dispatch(id) {
    if (id === "music") {
      music = !music;
      try { localStorage.setItem(musicKey,music ? "on" : "off"); } catch { /* Keep playing locally. */ }
      score?.enable(music);
      score?.gesture();
      soundControl();
      return;
    }
    score?.gesture();
    if (id === "sound") {
      sound = !sound;
      try { localStorage.setItem(soundKey,sound ? "on" : "off"); } catch { /* Keep the session preference. */ }
      soundControl(); chirp(365); return;
    }
    if (id === "vr") { enterVR(); return; }
    chirp();
    if (id === "close") { closeDialog(); return; }
    if (["deck","log","guide","saves"].includes(id)) {
      closeDialog(); place = id; reading = null; render(); goTop(); return;
    }
    if (id.startsWith("read-")) { reading = id; return; }
    if (id === "launch" || id === "restart" || /^sector-[0-2]$/.test(id)) {
      showDialog(id === "launch" ? "crew" : id); return;
    }
    if (id === "focus" && state?.version === 1 && state.phase === "encounter" && state.focus) {
      if (saves.refresh()) { showSavedRun(); goTop(); return; }
      spendFocus = !spendFocus; render(); screen.querySelector("[data-act=focus]")?.focus({preventScroll:true});
      announce(spendFocus ? "Focus on. One extra die for this encounter." : "Focus off."); return;
    }
    if (id === "download") { downloadMedia(true); screen.focus({preventScroll:true}); return; }
    if (id === "save-keep" || id === "save-discard") return decide(() => saves.settle(id === "save-keep"),{restored:true});
    if (id === "save-resume") return decide(() => saves.resume(),{restored:true});
    const transition = transitionFor(id), seen = state, launch = id.startsWith("crew-");
    if (transition) return decide(() => saves.change(seen,transition,{launch}),{launched:launch});
  }

  // The second click of a double click can land on a command that the first one
  // revealed. It belongs to the first gesture, so it activates nothing. Clicks
  // from a keyboard or assistive technology have no detail and always count.
  let lastPress = null;
  document.addEventListener("click",event => {
    if (!event.detail) return;
    const reach = event.pointerType === "mouse" ? 8 : 32;
    const patience = event.detail > 1 ? 900 : 500;
    if (lastPress && lastPress.time <= screenChanged && event.timeStamp-screenChanged < patience &&
        Math.hypot(event.clientX-lastPress.x,event.clientY-lastPress.y) < reach) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    lastPress = {time:event.timeStamp, x:event.clientX, y:event.clientY};
  },true);
  // Holding Enter or Space is one activation, even if focus moves to a new command.
  let heldKey = null;
  document.addEventListener("keydown",event => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const onCommand = event.target.closest?.("[data-act]");
    if (!event.repeat) heldKey = onCommand ? event.key : null;
    else if (onCommand || heldKey === event.key) event.preventDefault();
  });
  document.addEventListener("keyup",event => { if (event.key === heldKey) heldKey = null; });
  screen.addEventListener("error",event => {
    const image = event.target, picture = image.parentElement;
    if (image.tagName !== "IMG" || picture?.tagName !== "PICTURE") return;
    if (!picture.dataset.fallback && !picture.classList.contains("front-approach")) return;
    const phone = picture.querySelector("source");
    if (phone) {
      const triedPhone = image.currentSrc === new URL(phone.srcset,document.baseURI).href;
      phone.remove();
      if (triedPhone) return; // The browser will try the wide image next.
    }
    if (picture.dataset.fallback) {
      image.src = picture.dataset.fallback;
      delete picture.dataset.fallback;
    } else {
      picture.remove(); // The settled weather is already visible underneath.
    }
  },true);
  document.addEventListener("click",event => {
    const control = event.target.closest("[data-act]");
    if (!control || control.disabled) return;
    event.preventDefault();
    dispatch(control.dataset.act);
  });
  dialog.addEventListener("close",() => { if (!dialog.open) panel = null; });
  dialog.addEventListener("click",event => { if (event.target === dialog) closeDialog(); });
  window.addEventListener("storage",event => {
    if (event.storageArea !== localStorage) return;
    if (event.key === null || event.key === musicKey || event.key === soundKey) {
      readPreferences();
      score?.enable(music);
      soundControl();
    }
    if (saves.owns(event.key) && saves.refresh()) showSavedRun();
  });
  saves.ready.then(changed => { if (changed) showSavedRun("Your latest decision is loaded."); });
  document.querySelectorAll("[data-icon]").forEach(el=>{el.innerHTML = icon(el.dataset.icon);});
  async function describeVR() {
    const ready = await window.FallowVR?.supported();
    const button = document.querySelector("[data-act=vr]");
    button.title = ready ? "Open the seated cockpit" : "Headset setup and availability";
  }
  navigator.xr?.addEventListener?.("devicechange",describeVR);
  describeVR();
  render();
  if (location.protocol !== "file:") downloadMedia(false);
})();
