(() => {
  "use strict";

  const tracks = new Map([
    [0, "assets/three-note-phrase.mp3"],
    [1, "assets/the-relay-answers.mp3"],
    ["victory", "assets/a-familiar-voice.mp3"]
  ]);
  const players = new Map();
  let current = null, enabled = false, interacted = false;
  let victoryResult = null;
  let problem = false, notify = null;

  function update(player) {
    if (!player || !player.media.src || player.loading || player.attempt || player.failed || player.finished ||
        player !== current || !enabled || !interacted || document.hidden || !player.media.paused) return;
    const attempt = player.media.play();
    player.attempt = attempt;
    attempt.catch(() => {
      // A restored tab can require a fresh user gesture to resume audio.
    }).finally(() => { if (player.attempt === attempt) player.attempt = null; });
  }

  // The current track cannot play. The game stays silent and says so.
  function report() {
    const failed = enabled && Boolean(current?.failed);
    if (failed === problem) return;
    problem = failed;
    notify?.(problem);
  }

  function load(player) {
    const usable = Boolean(player.media.src) && !player.failed;
    function setSource(url) {
      const position = player.finished ? 0 : player.media.currentTime;
      player.loading = false;
      player.attempt = null; // A new source ends any play() that was still starting
      player.media.src = url;
      if (position) player.media.currentTime = position; // Resume where the last source was
      update(player);
    }
    player.failed = false;
    if (player.copy) URL.revokeObjectURL(player.copy);
    player.copy = null;
    if (location.protocol === "file:") { setSource(player.path); return; }
    // Keep the compressed recording available after disconnection.
    // The media element decodes it incrementally during playback.
    player.loading = true;
    player.kept = fetch(player.path).then(response => {
      if (!response.ok) throw Error("Score download failed.");
      return response.blob();
    }).then(blob => {
      player.copy = URL.createObjectURL(blob);
      setSource(player.copy);
      return true;
    }).catch(() => {
      // Without a server, a track that already plays has nothing better to change to.
      if (usable) { player.loading = false; update(player); }
      else setSource(player.path);
      return false;
    });
  }

  for (const [cue, path] of tracks) {
    const media = new Audio();
    const player = { path, media, copy:null, loading:false, finished:false, attempt:null, failed:false, fade:0 };
    players.set(cue,player);
    media.preload = "auto";
    media.addEventListener("ended",() => { player.finished = true; });
    media.addEventListener("error",() => { player.failed = true; report(); });
    load(player);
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
    markVictory(result) {
      // A local roll and its debrief share this object. Reloaded and remote saves get new objects.
      victoryResult = result;
    },
    select(state, restart = false) {
      if (restart || state?.last !== victoryResult) victoryResult = null;
      const active = state && ["encounter","rescue","result"].includes(state.phase);
      const cue = victoryResult ? "victory" : active ? state.sector : null;
      const next = players.get(cue) || null;
      if (restart || current !== next) {
        if (current && current !== next) stop(current,!restart);
        current = next;
        if (current) stop(current,false);
      }
      update(current);
      report();
    },
    enable(value) {
      // Turning music on is the player's request to try a failed track again.
      if (value && !enabled) for (const player of players.values()) if (player.failed) load(player);
      enabled = value;
      if (!enabled) pauseAll();
      update(current);
      report();
    },
    // Counts the tracks that a served page has no copy of, after trying those again.
    async missing(again) {
      const all = [...players.values()];
      if (again) for (const player of all) if (!player.copy && !player.loading) load(player);
      return (await Promise.all(all.map(player => player.kept))).filter(kept => kept === false).length;
    },
    // Calls listener(true) when the current track fails and listener(false) when that ends.
    watch(listener) { notify = listener; },
    gesture() { interacted = true; update(current); }
  };
  document.addEventListener("visibilitychange",() => {
    if (document.hidden) pauseAll();
    else update(current);
  });
})();
