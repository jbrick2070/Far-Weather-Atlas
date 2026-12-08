(() => {
  "use strict";

  // Each recording belongs to one sector and plays once per visit.
  const tracks = new Map([
    [0, "assets/three-note-phrase.mp3"],
    [1, "assets/the-relay-answers.mp3"]
  ]);
  const players = new Map();
  let current = null, enabled = false, interacted = false;

  function update(player) {
    if (!player || !player.media.src || player.attempt || player.failed || player.finished ||
        player !== current || !enabled || !interacted || document.hidden || !player.media.paused) return;
    const attempt = player.media.play();
    player.attempt = attempt;
    attempt.catch(() => {
      // A restored tab can require a fresh user gesture to resume audio.
    }).finally(() => { if (player.attempt === attempt) player.attempt = null; });
  }

  for (const [sector, path] of tracks) {
    const media = new Audio();
    const player = { media, finished:false, attempt:null, failed:false, fade:0 };
    players.set(sector,player);
    media.preload = "auto";
    media.addEventListener("ended",() => { player.finished = true; });
    media.addEventListener("error",() => { player.failed = true; });
    function setSource(url) {
      media.src = url;
      update(player);
    }
    if (location.protocol === "file:") setSource(path);
    else {
      // Keep the compressed recording available after disconnection.
      // The media element decodes it incrementally during playback.
      fetch(path).then(response => {
        if (!response.ok) throw Error("Score download failed.");
        return response.blob();
      }).then(blob => setSource(URL.createObjectURL(blob))).catch(() => setSource(path));
    }
  }

  function pause(player) {
    player.attempt = null;
    player.media.pause();
  }

  function stop(player, fade) {
    clearInterval(player.fade);
    const reset = () => {
      clearInterval(player.fade);
      pause(player);
      if (player.media.readyState) player.media.currentTime = 0;
      player.media.volume = 1;
      player.finished = false;
    };
    if (!fade || player.media.paused || document.hidden) { reset(); return; }
    const start = performance.now();
    player.fade = setInterval(() => {
      const remaining = 1 - (performance.now() - start)/800;
      if (remaining <= 0) reset();
      else player.media.volume = remaining;
    },50);
  }

  function pauseAll() {
    for (const p of players.values()) {
      if (p === current) pause(p);
      else stop(p,false);
    }
  }

  window.ExpeditionMusic = {
    select(state, restart = false) {
      const active = state && ["encounter","rescue","result"].includes(state.phase);
      const next = active ? players.get(state.sector) || null : null;
      if (restart || current !== next) {
        if (current && current !== next) stop(current,!restart);
        current = next;
        if (current) stop(current,false);
      }
      update(current);
    },
    enable(value) {
      enabled = value;
      if (!enabled) pauseAll();
      update(current);
    },
    gesture() { interacted = true; update(current); }
  };
  document.addEventListener("visibilitychange",() => {
    if (document.hidden) pauseAll();
    else update(current);
  });
})();
