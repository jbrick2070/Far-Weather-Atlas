/* Campaign records on this device. Each rules version has its own slot, and
   damage to one slot never blocks or rewrites the other. */
(() => {
  "use strict";

  const names = { 1: "fallow-signal.campaign.v1", 2: "fallow-signal.campaign.v2" };
  const patience = 4000;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const rolled = entry => [entry.choiceId, entry.dice, entry.surges];
  const settled = entry => [...rolled(entry), entry.focusSpent, entry.decision, entry.bonus];

  // Two records fork when they share a check and then disagree about it.
  // A cooperating tab can only extend a run or replace it with a new one.
  function forked(a, b) {
    if (!a || !b || a.version !== b.version || a.specialty !== b.specialty) return false;
    let shared = 0;
    while (shared < a.log.length && shared < b.log.length &&
        same(settled(a.log[shared]), settled(b.log[shared]))) shared++;
    const [x, y] = [a, b].map(run => run.log[shared] || run.pending);
    const training = Math.min(a.upgrades.length, b.upgrades.length);
    const trainedApart = !same(a.upgrades.slice(0, training), b.upgrades.slice(0, training));
    if (trainedApart) return shared > 0;
    if (!x || !y) return false;
    if (!same(rolled(x), rolled(y))) return shared > 0;
    return Boolean(a.log[shared] && b.log[shared]);
  }

  // Decisions from every tab take turns in one IndexedDB transaction, which also
  // hands each tab the previous commit. A Web Lock is not enough: Chrome keeps a
  // copy of localStorage per process, so the next lock holder can still read the
  // record from before the last write.
  // The returned visit(work) calls work(commit, record) once, without a commit
  // where IndexedDB is missing or broken. work must finish synchronously.
  function journal(factory, name = "far-weather-atlas") {
    const store = "commits", latest = "latest";
    let connection = null;

    function connect() {
      return connection ||= new Promise((resolve, reject) => {
        const request = factory().open(name, 1);
        const timer = setTimeout(() => reject(Error("IndexedDB did not open.")), patience);
        request.onupgradeneeded = () => request.result.createObjectStore(store);
        request.onerror = () => { clearTimeout(timer); reject(request.error); };
        request.onsuccess = () => {
          clearTimeout(timer);
          const db = request.result;
          db.onclose = () => { connection = null; };
          db.onversionchange = () => { db.close(); connection = null; };
          resolve(db);
        };
      });
    }

    return async function visit(work) {
      let transaction;
      try { transaction = (await connect()).transaction(store, "readwrite"); }
      catch { connection = null; return work(null, () => {}); }
      return new Promise((resolve, reject) => {
        let started = false, late = false, outcome, failure;
        const timer = setTimeout(() => { late = true; transaction.abort(); }, patience);
        const commits = transaction.objectStore(store);
        const request = commits.get(latest);
        request.onsuccess = () => {
          clearTimeout(timer);
          started = true;
          try { outcome = work(request.result, commit => { commits.put(commit, latest); }); }
          catch (error) { failure = error; transaction.abort(); }
        };
        transaction.oncomplete = () => resolve(outcome);
        transaction.onabort = () => {
          clearTimeout(timer);
          if (failure) reject(failure);
          else if (started) resolve(outcome); // localStorage already holds the decision
          else {
            connection = null;
            if (late) resolve({ status: "busy" });
            else try { resolve(work(null, () => {})); } catch (error) { reject(error); }
          }
        };
      });
    };
  }

  // storage is a function because reading window.localStorage can itself throw.
  function open({ storage, restore, visit, keys = names }) {
    const versions = Object.keys(keys).map(Number).sort((a, b) => b - a);
    let slots = Object.fromEntries(versions.map(version => [version, { raw: null, run: null }]));
    let run = null;
    let hold = null;       // "damaged", "conflict" or "missing" while this run waits for the player
    let unsaved = false;   // The last write failed, so storage is behind this run
    let denied = false;    // The browser refused even to read
    let views = [];        // Recent storage contents this tab has already taken into account
    let overtaken = null;  // Contents that a commit replaced before localStorage caught up
    const opened = Date.now();
    const view = raws => JSON.stringify(raws);
    const contents = () => versions.map(version => slots[version].raw);
    function note(raws) { views = [...views, view(raws)].slice(-8); }

    function parse(raw, version) {
      if (raw === null) return null;
      try {
        const saved = JSON.parse(raw);
        return saved?.version === version ? restore(saved) : null;
      } catch { return null; }
    }
    const damaged = slot => slot.raw !== null && !slot.run;

    // What a fresh visit would load. An unreadable newer record parks older ones.
    function stored() {
      for (const version of versions) if (slots[version].raw !== null) return slots[version].run;
      return null;
    }
    function parked() {
      const first = versions.find(version => slots[version].raw !== null);
      if (first === undefined || slots[first].run) return null;
      return versions.map(version => slots[version].run).find(Boolean) || null;
    }

    function reconcile() {
      if (!run) { run = stored(); return; }
      const own = slots[run.version];
      const newer = versions.filter(version => version > run.version).map(version => slots[version].run).find(Boolean);
      if (!newer && damaged(own)) { hold = "damaged"; return; }
      const incoming = newer || own.run || stored();
      if (same(incoming, run)) { hold = null; unsaved = false; return; }
      if (hold || unsaved || forked(incoming, run)) { hold = incoming ? "conflict" : "missing"; return; }
      run = incoming;
    }

    function adopt(raws) {
      if (view(raws) === view(contents())) return;
      slots = Object.fromEntries(versions.map((version, i) =>
        [version, raws[i] === slots[version].raw ? slots[version] : { raw: raws[i], run: parse(raws[i], version) }]));
      note(raws);
      reconcile();
    }

    // Read storage, then check it against the last commit. A commit this tab has
    // never seen means its view of localStorage is behind. One it has seen means
    // something outside the journal wrote later, and storage is right.
    function catchUp(commit) {
      refresh();
      if (commit?.raws?.length !== versions.length || views.includes(view(commit.raws))) return;
      const behind = view(contents());
      adopt(commit.raws);
      if (behind !== view(contents())) overtaken = behind;
    }

    function refresh() {
      const before = [run, hold, status().kind];
      try {
        const raws = versions.map(version => storage().getItem(keys[version]));
        denied = false;
        if (view(raws) !== overtaken) {
          overtaken = null;
          adopt(raws);
        }
      } catch { denied = true; }
      return before[0] !== run || before[1] !== hold || before[2] !== status().kind;
    }

    function write(record) {
      const raw = JSON.stringify(run);
      try {
        storage().setItem(keys[run.version], raw);
        slots = { ...slots, [run.version]: { raw, run } };
        unsaved = denied = false;
        overtaken = null;
        note(contents());
        record({ raws: contents(), at: Date.now() });
      } catch { unsaved = true; }
    }

    // Apply a decision to the run the player saw, or reject it before any roll.
    function change(seen, transition, { launch = false } = {}) {
      return visit((commit, record) => {
        const held = hold;
        catchUp(commit);
        if (run !== seen || (hold && hold !== held)) return { status: "stale" };
        run = transition(seen);
        if (launch) hold = null;
        if (hold) unsaved = true;
        else write(record);
        return { status: "done", run };
      });
    }

    // The player decides which copy survives. A record that changed while the
    // question was open is shown again before anything is replaced.
    function settle(keep) {
      return visit((commit, record) => {
        const seen = slots;
        catchUp(commit);
        if (!hold || slots !== seen) return { status: "stale" };
        hold = null;
        if (keep) write(record);
        else { unsaved = false; run = stored(); }
        return { status: "done", run };
      });
    }

    function resume() {
      return visit(commit => {
        catchUp(commit);
        if (run || !parked()) return { status: "stale" };
        run = parked();
        return { status: "done", run };
      });
    }

    function status() {
      if (hold) return { kind: hold, stored: stored() };
      if (unsaved || denied) return { kind: "unavailable" };
      const unreadable = versions.some(version => damaged(slots[version]));
      if (unreadable) return { kind: run ? "parked" : "unreadable", parked: run ? null : parked() };
      return { kind: "saved" };
    }

    refresh();
    // A commit from before this visit is history. If storage disagrees with it,
    // storage was cleared or written by an older build since then.
    visit(commit => { if (commit?.raws && Math.abs(opened-commit.at) > 1000) note(commit.raws); });
    return {
      get run() { return run; }, status, refresh, change, settle, resume,
      owns: key => key === null || Object.values(keys).includes(key)
    };
  }

  const saves = { open, journal, forked, names };
  if (typeof window !== "undefined") window.SaveSlots = saves;
  if (typeof module !== "undefined" && module.exports) module.exports = saves;
})();
