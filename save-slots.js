/* Campaign records on this device. Each rules version has its own slot, and
   damage to one slot never blocks or rewrites the other. */
(() => {
  "use strict";

  const names = { 1: "fallow-signal.campaign.v1", 2: "fallow-signal.campaign.v2" };
  const patience = 4000;
  const overlap = 5000; // Writes from two tabs can only change places within a moment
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
  // A database that never answers delays one decision, not all of them.
  function journal(factory, name = "far-weather-atlas") {
    const store = "commits", latest = "latest";
    let connection = null, silent = false;

    function connect() {
      return connection ||= new Promise((resolve, reject) => {
        const request = factory().open(name, 1);
        const timer = setTimeout(() => { silent = true; reject(Error("IndexedDB did not open.")); }, patience);
        request.onupgradeneeded = () => request.result.createObjectStore(store);
        request.onerror = () => { clearTimeout(timer); silent = false; connection = null; reject(request.error); };
        request.onsuccess = () => {
          clearTimeout(timer);
          const db = request.result;
          if (silent) connection = Promise.resolve(db);
          silent = false;
          db.onclose = () => { connection = null; };
          db.onversionchange = () => { db.close(); connection = null; };
          resolve(db);
        };
      });
    }

    return async function visit(work) {
      let transaction;
      try { transaction = (await connect()).transaction(store, "readwrite"); }
      catch { if (!silent) connection = null; return work(null, () => {}); }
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
  // counter is the key that numbers the commits.
  function open({ storage, restore, visit, keys = names, counter = "far-weather-atlas.commit" }) {
    const versions = Object.keys(keys).map(Number).sort((a, b) => b - a);
    let slots = Object.fromEntries(versions.map(version => [version, { raw: null, run: null }]));
    let run = null;
    let hold = null;       // "damaged", "conflict" or "missing" while this run waits for the player
    let unsaved = false;   // The last write failed, so storage is behind this run
    let denied = false;    // The browser refused even to read
    // Every commit gets a higher number, written after its record. One tab's writes
    // arrive in order, so the number shows how far localStorage has come. Writes
    // from two tabs can still change places and leave an older record beside the
    // newest number. The journal therefore keeps the records that each commit
    // has just replaced. For a moment, a record found there is old. Any other
    // record, or the same one later, is an outside write.
    let shown = 0;         // The number that localStorage held at the last look
    let known = 0;         // The newest commit that this run already includes
    let floor = 0;         // Storage with a lower number is out of date
    let mine = 0;          // The last commit that this tab wrote
    let replaced = [];     // What that commit replaced, if this tab read it in the journal
    let since = -Infinity; // When that commit was made. Setting the date later cannot move it
    const recent = () => performance.now() - since < overlap;
    function learn(at) {
      if (at !== known) since = performance.now() - Math.max(0, Date.now() - at);
      known = at;
    }
    // Does storage hold this state, apart from records that it has just replaced?
    const isBehind = (raws, latest) => recent() && raws.every((raw, i) =>
      raw === latest[i] || replaced.some(commit => commit.raws[i] === raw));
    const opened = Date.now(), began = performance.now();
    // Each turn gets the last commit, or null if the journal has none that makes sense.
    const isCommit = commit => Number.isSafeInteger(commit?.at) && commit.raws?.length === versions.length;
    const history = commit => Array.isArray(commit.replaced) ? commit.replaced.filter(isCommit) : [];
    const turn = work => visit((commit, record) =>
      work(isCommit(commit) ? { ...commit, replaced: history(commit) } : null, record));
    const contents = () => versions.map(version => slots[version].raw);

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
      if (same(raws, contents())) return;
      slots = Object.fromEntries(versions.map((version, i) =>
        [version, raws[i] === slots[version].raw ? slots[version] : { raw: raws[i], run: parse(raws[i], version) }]));
      reconcile();
    }

    const view = () => [run, hold, status().kind, stored()]; // What the page shows

    // Read storage, then check it against the last commit. This tab is behind if it
    // has not seen that commit or holds a record that the commit replaced. Any other
    // difference was written later outside the journal, and storage is right.
    function catchUp(commit) {
      refresh();
      if (!commit) return;
      // Storage and the journal agree on a lower number. Both were cleared, and the clock was set back.
      if (commit.at < known && commit.at === shown) known = 0;
      if (commit.at < known) return;
      replaced = commit.replaced;
      if (commit.at === known && !isBehind(contents(), commit.raws)) return;
      floor = commit.at;
      learn(commit.at);
      adopt(commit.raws);
    }

    function refresh() {
      const before = view();
      try {
        const number = Number(storage().getItem(counter));
        const raws = versions.map(version => storage().getItem(keys[version]));
        denied = false;
        const valid = Number.isSafeInteger(number) && number > 0;
        if (!valid && shown) floor = 0; // Storage was cleared
        shown = valid ? number : 0;
        if (shown < floor || (shown === known && isBehind(raws, contents()))) {
          if (shown && mine === known && recent()) repair(raws);
        } else {
          if (shown > known) replaced = [];
          floor = shown;
          learn(Math.max(known, shown));
          adopt(raws);
        }
      } catch { denied = true; }
      return view().some((now, i) => now !== before[i]);
    }

    // Another tab's older record or number landed on top of the commit that this
    // tab just made. It would stay there, so the next visit would open it.
    function repair(raws) {
      try {
        versions.forEach((version, i) => {
          const { raw } = slots[version];
          if (raw === raws[i]) return;
          if (raw === null) storage().removeItem(keys[version]);
          else storage().setItem(keys[version], raw);
        });
        if (shown !== known) storage().setItem(counter, String(known));
        shown = known;
      } catch { /* The next look tries again. */ }
    }

    function write(commit, record) {
      const raw = JSON.stringify(run);
      // Any readable run in a newer format was declined by the player. It would
      // hide this one on the next visit. Unreadable bytes stay where they are.
      const declined = versions.filter(version => version > run.version && slots[version].run);
      try {
        storage().setItem(keys[run.version], raw);
        slots = { ...slots, [run.version]: { raw, run } };
        for (const version of declined) {
          storage().removeItem(keys[version]);
          slots = { ...slots, [version]: { raw: null, run: null } };
        }
        unsaved = false;
      } catch { unsaved = true; return; }
      const at = Math.max(Date.now(), known + 1);
      try {
        storage().setItem(counter, String(at));
        shown = floor = mine = at;
        learn(at);
        // The last commit always counts, because the clock can jump between two commits.
        replaced = (commit ? [{ raws: commit.raws, at: commit.at }, ...commit.replaced] : [])
          .filter((old, i) => !i || at - old.at < overlap).slice(0, 24);
        record({ raws: contents(), at, replaced });
      } catch { floor = shown; } // The save is whole. Other tabs read it as an outside write.
    }

    // Apply a decision to the run the player saw, or reject it before any roll.
    // The turn can come later than the click, so what the player saw is noted here.
    function change(seen, transition, { launch = false } = {}) {
      const held = hold;
      return turn((commit, record) => {
        catchUp(commit);
        if (run !== seen || (hold && hold !== held)) return { status: "stale" };
        run = transition(seen);
        if (launch) hold = null;
        if (!hold) write(commit, record);
        return { status: "done", run };
      });
    }

    // The player decides which copy survives. A record that changed while the
    // question was open is shown again before anything is replaced.
    function settle(keep) {
      const seen = slots;
      return turn((commit, record) => {
        catchUp(commit);
        if (!hold || slots !== seen) return { status: "stale" };
        hold = null;
        if (keep) write(commit, record);
        else { unsaved = false; run = stored(); }
        return { status: "done", run };
      });
    }

    function resume() {
      const seen = parked();
      return turn(commit => {
        catchUp(commit);
        if (run || !seen || parked() !== seen) return { status: "stale" };
        run = seen;
        return { status: "done", run };
      });
    }

    function status() {
      if (hold) return { kind: hold, stored: stored() };
      if (unsaved || denied) return { kind: "unavailable" };
      // Below a healthy run, an older record is out of use, readable or not.
      const unreadable = versions.some(version => damaged(slots[version]) && !(run?.version >= version));
      if (unreadable) return { kind: run ? "parked" : "unreadable", parked: run ? null : parked() };
      return { kind: "saved" };
    }

    refresh();
    // After a crash, storage can be behind the journal. ready resolves to true if the
    // journal changed what this visit shows. Without a number, a commit from before
    // this visit is history. Storage was cleared or first written by an older build.
    // So is a commit dated later than now, because the clock was set back. Any other
    // commit is news, even if this tab waited seconds for its database. Setting the
    // clock back during that wait does not make now earlier.
    const now = () => Math.max(Date.now(), opened + performance.now() - began);
    const isHistory = commit => !shown && (commit.at < opened - 1000 || commit.at > now() + 1000);
    const ready = turn(commit => {
      const before = view();
      if (commit && isHistory(commit)) learn(Math.max(known, commit.at));
      else catchUp(commit);
      return view().some((now, i) => now !== before[i]);
    }).then(changed => changed === true);
    return {
      get run() { return run; }, ready, status, refresh, change, settle, resume,
      owns: key => key === null || key === counter || Object.values(keys).includes(key)
    };
  }

  const saves = { open, journal, forked, names };
  if (typeof window !== "undefined") window.SaveSlots = saves;
  if (typeof module !== "undefined" && module.exports) module.exports = saves;
})();
