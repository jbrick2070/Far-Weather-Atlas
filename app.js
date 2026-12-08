(() => {
  "use strict";

  const game = window.FallowGame;
  const screen = document.querySelector("#screen");
  const dialog = document.querySelector("#panel");
  const dialogContent = document.querySelector("#panel-content");
  const notice = document.querySelector("#notice");
  // These keys keep progress and sound preferences from the original release.
  const saveKey = "fallow-signal.campaign.v1";
  const soundKey = "fallow-signal.sound.v1";
  if (!game) {
    screen.textContent = "The campaign could not load. Reload the game or extract the complete download and open index.html again.";
    return;
  }
  const images = ["assets/drift-wreck.webp", "assets/weather-array.webp", "assets/storm-horizon.webp"];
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
    dice: '<rect x="3" y="3" width="18" height="18" rx="3"/><path stroke-width="3" d="M8 8h.1m4 4h.1m4 4h.1"/>',
    save: '<path d="M4 3h13l3 3v15H4zM8 3v6h8V3m-9 18v-7h10v7"/>'
  };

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

  let state = null;
  let saveStatus = "";
  let sound = false;
  try {
    const stored = localStorage.getItem(saveKey);
    if (stored) {
      try { state = game.restore(JSON.parse(stored)); } catch { state = null; }
      if (!state) saveStatus = "Previous save could not be loaded.";
    }
    sound = localStorage.getItem(soundKey) === "on";
  } catch { saveStatus = "Saving is unavailable in this browser."; }
  let place = "deck";
  let panel = null;
  let spendFocus = false;
  let audioContext;
  let vrError = "";
  let vrBusy = false;
  let vrOpen = false;
  let announcementTimer;

  function persist(newState) {
    state = newState;
    try { localStorage.setItem(saveKey, JSON.stringify(state)); saveStatus = ""; }
    catch { saveStatus = "Saving is unavailable in this browser."; }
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

  const guide = [
    ["ship","Follow the transmission","Cross three sectors with three encounters in each. Choose one approach per encounter. Reach the weather station with your hull intact and pass the final transmission check."],
    ["dice","Read a skill check","Your specialty starts with three six-sided dice. The other skills start with two. Add the faces together and meet or beat the target. If the first die shows six, roll a bonus die. A second six adds one more."],
    ["focus","Spend focus before a roll","Switch on focus to add one die to your next action. You start with two charges. At each sector crossing, recover one charge and train a skill to add a permanent die."],
    ["hull","Keep the skiff running","An approach shows its risks before you commit. When a cost exceeds your supplies, the shortfall damages the hull. At zero hull, your expedition ends. Your flight log records every roll."]
  ];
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
    const status = saveStatus || (state ? "Expedition saved on this device" : "Solo campaign · Progress saves on this device");
    return `<footer class="console-footer"><span>${icon("save")}${esc(status)}</span>${state && !ended() ? '<button data-act="restart">Restart expedition</button>' : ""}</footer>`;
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
  function scene(eyebrow,title,body,{sector = state.sector, progress = ""} = {}) {
    return `<section class="scene"><div class="scene-art"><img src="${images[sector]}" alt=""></div>
      <div class="scene-copy"><p class="eyebrow"><span>${esc(eyebrow)}</span>${progress ? `<span class="sr-only">. </span><span class="scene-progress">${esc(progress)}</span>` : ""}</p>
      <h1>${esc(title)}</h1><p class="prose">${esc(body)}</p></div></section>`;
  }
  function crossingBrief() {
    const sector = state.sector + 1;
    return { sector, body: `Ahead lies ${sectors[sector].name}. Train one skill to gain a permanent die. Crossing restores one focus, up to two.` };
  }
  function actionPhase() {
    const item = game.encounter(state);
    const focusLabel = spendFocus ? "Focus on · +1 die" : "Use focus · +1 die";
    const focusButton = `<button class="focus-btn" data-act="focus" aria-pressed="${spendFocus}" ${!state.focus ? "disabled" : ""}><span class="switch"></span>${state.focus ? focusLabel : "Focus depleted"}</button>`;
    const hint = state.log.length === 0 ? '<p class="first-roll-hint">Choose an action to roll its dice. Meet or beat the target to succeed.</p>' : "";
    return `<div class="section-head"><h2>Choose an approach</h2>${focusButton}</div>${hint}<div class="action-list">${item.choices.map(c =>
      `<button class="action-card" data-act="roll-${c.id}"><span class="action-icon">${icon(c.skill)}</span><span><strong>${esc(c.label)}</strong><small>${esc(c.description)}</small></span><span class="action-info">${game.pool(state,c.skill,spendFocus)} dice <em>${labelSkill(c.skill)} · Target ${c.target}</em></span></button>`
    ).join("")}</div>`;
  }
  function resourceChanges(last) {
    return [[last.hullDelta,"hull"],[last.suppliesDelta,"supplies"],[-last.focusSpent,"focus"]].filter(([value]) => value);
  }
  function changeText(last) {
    return resourceChanges(last).map(([value,key]) => `${key} ${value > 0 ? "up" : "down"} ${Math.abs(value)}`).join(", ") || "Resources steady";
  }
  function changes(last) {
    return resourceChanges(last).map(([value,key]) => `<span class="${value > 0 ? "gain" : "loss"}">${value > 0 ? "+" : ""}${value} ${key}</span>`).join(" &nbsp;·&nbsp; ") || "Resources steady";
  }
  function rolls(last) {
    const dice = [...last.dice,...last.surges].map((value,i) => `<span class="die ${i === 0 || i >= last.dice.length ? "signal" : ""}" role="img" aria-label="${i === 0 ? "Signal die" : i >= last.dice.length ? "Bonus die" : "Die"} ${value}">${value}</span>`).join("");
    return `<div class="roll-line"><span class="dice">${dice}</span><span class="roll-total"><b>${last.total}</b> / target ${last.target}</span></div>`;
  }
  function continueLabel() {
    if (state.hull === 0 || (state.sector === 2 && state.node === 2)) return "View debrief";
    return state.node === 2 ? "Enter sector crossing" : "Next encounter";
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
    return scene("Expedition debrief · " + (victory ? "Mission complete" : "Mission lost"),heading,body) +
      `<div class="scene-layout"><div class="page-panel"><h2 class="section-title">Expedition summary</h2><p class="prose" style="margin-top:10px">${state.log.length} of ${encounterCount} encounters flown · ${state.log.filter(l=>l.success).length} checks passed · ${labelSkill(state.specialty)} specialty</p>
      <div class="ending-actions">${button("log","Read flight log","secondary","log")}${button("launch","Fly again","primary","arrow")}</div></div>${telemetry()}</div>`;
  }
  function deck() {
    if (!state) return hero() + '<div class="deck-grid">' + chart() + telemetry() + '</div>';
    if (ended()) return ending();
    const crossing = state.phase === "upgrade";
    const item = game.encounter(state);
    const action = crossing ? `<div class="section-head"><h2>Choose a skill</h2></div><div class="action-list">${game.specialties.map(s => option("train-"+s.id,s.name,`${state.skills[s.id]} dice → ${state.skills[s.id]+1} dice`,s.id)).join("")}</div>` : state.phase === "result" ? resultPhase() : actionPhase();
    const currentSector = sectors[state.sector];
    let brief;
    if (crossing) {
      const {sector,body} = crossingBrief();
      brief = scene("Sector crossing","Train for the next sector",body,{sector});
    } else {
      const progress = `Encounter ${state.node+1} of ${currentSector.encounters.length}`;
      brief = scene(`Sector ${number(state.sector+1)} · ${currentSector.name}`,item.name,item.description,{progress});
    }
    return brief + `<div class="scene-layout"><section>${action}</section><div class="side-stack">${telemetry()}${trace()}</div></div>`;
  }
  function guidePage() {
    return `<div class="page-head"><p class="eyebrow">Crew reference</p><h1>Field guide</h1><p class="prose">Everything you need for a run through the Cinder Reach.</p></div>
      <div class="guide-grid">${guide.map(([symbol,title,body]) => `<article class="page-panel">${icon(symbol)}<h2>${title}</h2><p class="prose">${body}</p></article>`).join("")}</div>
      <div class="ending-actions">${button("deck","Return to command deck","secondary","arrow")}</div>`;
  }
  function logPage() {
    let list = `<div class="page-panel empty-log">${icon("log")}<h2 class="section-title">Awaiting first roll</h2><p class="prose">Each approach, dice roll, and outcome will appear here as you fly.</p>${button("deck","Return to command deck","secondary","arrow")}</div>`;
    if (state && state.log.length) {
      list = '<div class="log-list">' + [...state.log].reverse().map((e,i) => `<details class="log-item page-panel" ${i===0 ? "open" : ""}><summary><span class="micro">S${number(e.sector+1)} / ${number(e.node+1)}</span><strong>${esc(e.encounterName)}</strong><span class="${e.success ? "gain" : "loss"}">${e.success ? "Passed" : "Failed"}</span></summary><p class="prose"><strong>${esc(e.label)}</strong> · ${esc(e.text)}</p>${rolls(e)}<p class="subtle">${changes(e)}</p></details>`).join("") + '</div><div class="ending-actions">' + button("deck","Return to command deck","secondary","arrow") + '</div>';
    }
    return `<div class="page-head"><p class="eyebrow">Expedition record</p><h1>Flight log</h1></div>${list}`;
  }
  function soundControl() {
    const control = document.querySelector("#sound-button");
    control.innerHTML = icon(sound ? "audio" : "mute");
    control.setAttribute("aria-label","Sound effects");
    control.setAttribute("aria-pressed",String(sound));
    control.title = "Sound effects " + (sound ? "on" : "off");
  }
  function render() {
    screen.innerHTML = (place === "deck" ? deck() : place === "guide" ? guidePage() : logPage()) + footer();
    document.querySelectorAll(".main-nav button").forEach(b => {
      if (b.dataset.act === place) b.setAttribute("aria-current","page"); else b.removeAttribute("aria-current");
    });
    const title = place === "deck" && state?.phase === "result" ? (state.last.success ? "Check passed" : "Check failed") : screen.querySelector("h1")?.innerText.replace(/\s+/g," ").trim();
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
    dialog.querySelector(".icon-btn").focus();
  }
  function closeDialog() { if (dialog.open) dialog.close(); panel = null; }
  function announce(text) {
    clearTimeout(announcementTimer);
    notice.textContent = "";
    announcementTimer = setTimeout(() => { notice.textContent = text; }, 40);
  }
  function announceTurn() {
    if (state.phase === "result") {
      const l = state.last;
      announce(`${l.label}. Check ${l.success ? "passed" : "failed"}. Rolled ${l.total}, target ${l.target}. ${changeText(l)}.`);
    } else {
      announce(screen.querySelector("h1").textContent);
    }
  }
  function goTop() {
    screen.focus({preventScroll:true});
    window.scrollTo({top:0,behavior:"auto"});
  }

  function cockpitView() {
    const s = state || standby;
    const stats = [`Hull ${s.hull}/${s.maxHull}`,`Supplies ${s.supplies}/${s.maxSupplies}`,`Focus ${s.focus}/${s.maxFocus}`];
    const view = {eyebrow:"Expedition brief", title:"The Cinder Reach",body:"Trace a silent weather station's final transmission across three sectors. Choose an approach and roll its dice to meet the target.",stats,actions:[],scene:state ? state.sector : 0};
    const act = (id,label,detail="") => ({id,label,detail});
    if (panel === "crew") {
      return {...view,eyebrow:"Prepare for launch",title:"Choose your specialty",body:"Your specialty starts with three dice. Your other skills start with two.",actions:[...game.specialties.map(r=>act("crew-"+r.id,r.name,r.description)),act("close","Back")]};
    }
    if (!state) return {...view,actions:[act("launch","Launch expedition")]};
    if (ended()) return {...view,eyebrow:"Expedition debrief",title:state.phase === "won" ? "Warning delivered" : "Mission lost",body:state.hull === 0 ? "Your skiff lost its last hull plate." : state.last.text,actions:[act("launch","Fly again")]};
    if (state.phase === "upgrade") {
      const {sector,body} = crossingBrief();
      return {...view,scene:sector,eyebrow:"Sector crossing",title:"Train one skill",body,actions:game.specialties.map(r=>act("train-"+r.id,r.name,`${state.skills[r.id]} dice → ${state.skills[r.id]+1} dice`))};
    }
    const e = game.encounter(state);
    const sector = sectors[state.sector];
    const heading = `Sector ${state.sector+1} · ${sector.name} · Encounter ${state.node+1}/${sector.encounters.length}`;
    if (state.phase === "result") {
      const l = state.last;
      return {...view,eyebrow:heading,title:l.success ? "Check passed" : "Check failed",body:`${l.label}. Rolled ${[...l.dice,...l.surges].join(" + ")} = ${l.total}, target ${l.target}. ${l.text} ${changeText(l)}.`,actions:[act("advance",continueLabel())]};
    }
    const actions = e.choices.map(c=>act("roll-"+c.id,c.label,`${labelSkill(c.skill)} · ${game.pool(state,c.skill,spendFocus)}d6 vs ${c.target}. ${c.description}`));
    if (state.focus) actions.push(act("focus",spendFocus ? "Focus on · turn off" : "Use focus · add one die"));
    return {...view,eyebrow:heading,title:e.name,body:e.description,actions};
  }
  async function enterVR() {
    if (vrBusy || vrOpen) return;
    vrBusy = true;
    try {
      if (!window.isSecureContext || !window.FallowVR || !navigator.xr) { vrError = ""; showDialog("vr"); return; }
      closeDialog();
      await window.FallowVR.enter({view:cockpitView,activate:dispatch,onExit:() => { vrOpen = false; closeDialog(); render(); }});
      vrOpen = true; place = "deck"; render();
    } catch (err) {
      if (err.name === "NotSupportedError") vrError = "";
      else if (err.name === "AbortError") vrError = "The headset session ended before the cockpit was ready. Select Enter VR to try again.";
      else vrError = "The headset session could not start. Check that the headset is connected and allow immersive mode in your browser, then try again.";
      showDialog("vr");
    } finally { vrBusy = false; }
  }
  function dispatch(id) {
    if (id === "sound") {
      sound = !sound; try { localStorage.setItem(soundKey,sound ? "on" : "off"); } catch {}
      soundControl(); chirp(365); return;
    }
    if (id === "vr") { enterVR(); return; }
    chirp();
    if (id === "close") { closeDialog(); return; }
    if (["deck","log","guide"].includes(id)) {
      closeDialog(); place = id; render(); goTop(); return;
    }
    if (id === "launch" || id === "restart" || /^sector-[0-2]$/.test(id)) {
      showDialog(id === "launch" ? "crew" : id); return;
    }
    if (id === "focus" && state?.phase === "encounter" && state.focus) {
      spendFocus = !spendFocus; render(); screen.querySelector("[data-act=focus]")?.focus({preventScroll:true});
      announce(spendFocus ? "Focus on. One extra die for this encounter." : "Focus off."); return;
    }
    if (id.startsWith("crew-") && panel === "crew") {
      persist(game.create(id.slice(5))); closeDialog(); place = "deck";
    } else if (id.startsWith("roll-") && state?.phase === "encounter") {
      persist(game.resolve(state,id.slice(5),spendFocus));
    } else if (id === "advance" && state?.phase === "result") {
      persist(game.advance(state));
    } else if (id.startsWith("train-") && state?.phase === "upgrade") {
      persist(game.upgrade(state,id.slice(6)));
    } else return;
    spendFocus = false; render(); goTop();
    announceTurn();
  }

  document.addEventListener("click",event => {
    const control = event.target.closest("[data-act]");
    if (!control || control.disabled) return;
    event.preventDefault(); dispatch(control.dataset.act);
  });
  dialog.addEventListener("close",() => { if (!dialog.open) panel = null; });
  dialog.addEventListener("click",event => { if (event.target === dialog) closeDialog(); });
  window.addEventListener("storage",event => {
    if (event.key !== saveKey && event.key !== null) return;
    try {
      const stored = localStorage.getItem(saveKey);
      const latest = stored ? game.restore(JSON.parse(stored)) : null;
      if (stored && !latest) return;
      state = latest; spendFocus = false; saveStatus = "";
      closeDialog(); render();
      announce("Expedition updated in another tab.");
    } catch { /* Keep the playable in-memory run if browser storage fails. */ }
  });
  document.querySelectorAll("[data-icon]").forEach(el=>{el.innerHTML = icon(el.dataset.icon);});
  async function describeVR() {
    const ready = await window.FallowVR?.supported();
    const button = document.querySelector("[data-act=vr]");
    button.title = ready ? "Open the seated cockpit" : "Headset setup and availability";
  }
  navigator.xr?.addEventListener?.("devicechange",describeVR);
  describeVR();
  render();
})();
