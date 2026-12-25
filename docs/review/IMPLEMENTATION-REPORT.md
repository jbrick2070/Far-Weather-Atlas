# Remediation and gameplay report

**24 December 2026 · Base `4980e98` · Branch `main` · Not published**

Every ticket in the [repair](REPAIRS.md) and [feature](FEATURES.md) sprints is implemented and tested on this computer. Existing expeditions keep their rules, dice and results. A headset session and a playtest are still open, and neither can be replaced by the checks below.

[Release readiness](#release-readiness) · [Tickets](#tickets) · [Defects found on the way](#defects-found-on-the-way) · [Rule experiments](#rule-experiments) · [Reviews](#independent-reviews) · [Tests](#tests-run) · [Known limits](#known-limits)

## Release readiness

| Question | Answer |
| --- | --- |
| Do the automated checks pass on a clean export? | Yes. See [tests](#tests-run) |
| Can an old save change meaning? | No case found. In 78,989 states played by three earlier engines, every die, number, phase and next step matches ([one-off run](#one-off-measurements)). Some log sentences differ, all of them the R7 corrections |
| Has it run on a physical headset? | **No.** All XR checks use a simulator and software WebGL |
| Have people playtested it? | **No.** The script is ready in [PLAYTEST.md](PLAYTEST.md) |
| Is it published? | No. Nothing was pushed or deployed |

It is ready for a headset session and a playtest. No known defect blocks the page on a desktop or a phone-sized screen.

## Tickets

| Ticket | Status | What changed | Main checks |
| --- | --- | --- | --- |
| R1 · Second click | Done | The second press of a double click or double tap cannot activate a command that the first one revealed. A held key activates once. Keyboard and deliberate presses elsewhere always count | `double-click`, `held-key`, `controller-repeat` |
| R2 · Gaze after a reset | Done | After recentering, tracking loss, a hidden session or a lost controller, the player must look away before a dwell can start | `gaze-reset` |
| R2b · Native gaze sources | Done in simulation | A gaze source without native select gets the dwell. One with native select uses its own. A controller wins when both exist | `gaze-sources` |
| R2c · Targets and overlays | Done in simulation | Each control has its own dwell. The cockpit keeps drawing under a system menu and accepts no input there | `gaze-targets` |
| R3 · Slot damage | Done | Each rules version has its own slot state. Damage to one never blocks or rewrites the other. The player chooses when copies disagree | `damaged-slots`, `blocked-storage`, `headset-save`, `save-slots.test.cjs` |
| R4 · Two tabs | Done for tabs with IndexedDB | One commit per decision. The losing tab shows the committed result and draws no dice | `tab-race`, `without-journal`, `save-slots.test.cjs` |
| R5 · Clean checkout | Done | `npm run test:release` tests an export of the commit, compares the page, server list and `assets`, downloads every file, stops the server and wins a campaign in simulated VR | `test/release.py` |
| R6 · Audio recovery | Done | Failed music says so and retries when Music is turned on again. Sound settings follow other tabs | `audio`, `music.test.cjs` |
| R7 · Accurate result copy | Done | A cost larger than the hold describes the hull damage. The unused static description is gone | `expedition.test.cjs` |
| R8 · Art exporter | Done | The renderer and the exporter share `assets/encounter-geometry.js`. The six exported buffers are byte-identical to the old ones | `vr.test.cjs`, `recorder-surface` |
| F1 · Flight record | Done | One module writes the guide and log for both displays | `flight-log`, `flight-record.test.cjs` |
| F2 · Exact odds | Done | `rescueChance` and `passChance` in the engine, checked against the 216 face sequences and the independent dice model within 1e-10 | `expedition.test.cjs` |
| F3 · Odds at the decision | Done | The rescue screen and each training choice show the chance | `odds-page`, `odds-headset` |
| F4 · Forecast experiment | Measured. Rule not adopted | See [rule experiments](#rule-experiments) | `experiments.test.cjs`, `prototype-3`, `prototype-4` |
| F5 · Comprehension | Prepared. **Not run** | Two fixed flights and a script | `flights.test.cjs` |

Names in the last column without a file extension are browser groups. Run one with `npm run test:browser -- --only gaze-reset`.

### Also built

- **Offline readiness.** A page opened from a server says when this tab holds every picture and recording, counts files that failed and retries only those. A game opened from its folder shows nothing, because everything is already local. The release check stops the server and then finishes a campaign in simulated VR. In a [one-off run](#one-off-measurements), every picture also drew again after forced garbage collection and simulated memory pressure.

## Defects found on the way

- **A Web Lock does not protect a save.** The first R4 repair used one, as the ticket suggested, and a real two-tab test still lost an update. Chrome keeps a copy of `localStorage` in each process, so a tab can hold the lock and read the record from before the last write. Decisions now take turns in an IndexedDB transaction that hands each tab the previous commit. The save keys and format did not change. One new key, `far-weather-atlas.commit`, holds the number of the last commit.

  | 250 handovers, Chrome 159 ([one-off run](#one-off-measurements)) | Stale read under a Web Lock | Stale record in the transaction |
  | --- | --- | --- |
  | `file://` | 9 | 0 |
  | `http://127.0.0.1` | 5 | 0 |

- **A restart could be undone by a tab that had not seen it.** The first version of that repair recognized commits by their contents. A restart writes the same bytes as an earlier launch, so a late tab took it for old news and saved over it. The Opus review found this by reading. It reproduced in a test, along with a second case the review left as a question: an older write that arrived late brought back a settled roll. Each commit now has a rising number.
- **Three busy tabs could still lose a commit.** I tested that repair with three real Chrome tabs deciding as fast as they could. A record and its number are two writes, and writes from two tabs can change places. Under the same heavy load the numbered version lost a commit in 6 of 38 rounds. The journal now also keeps the records that each commit has just replaced, and lost none in 37 rounds. No person decides that fast, but the ticket asks for one durable outcome. No browser check covers this, because the loss is too rare to fail reliably. Exact unit tests do.
- **"Save this expedition" could save the wrong one.** With an original-rules expedition here and a current one in the save, the game said that it had saved this one. A reload then opened the other. The kept expedition now replaces the declined one, as it already did within one set of rules. Unreadable saves still stay where they are.
- **Two warnings were wrong.** A lethal miss said "No supplies remain" with one supply left. A note promised Focus for the next sector even when a failed Focus roll would end the flight. The Neon review found both.
- **No cockpit key ever showed its icon.** The console passed whole SVG tags to a function that accepts only path data, which draws nothing and reports no error. All 15 icons now match the page's drawings.
- **Nine results could claim supplies that were not there.** R7 named the failed Rigger coupling. An enumeration of every reachable miss found eight more approaches with the same fault.
- **The headset log could not show a full flight's detail.** Each entry is now a control with its own dice, cause and Focus decision.

## Rule experiments

None of these rules is in the game. `node tools/balance/experiments.cjs` repeats every number in under a minute. Two solvers agree within 1e-14: one steps the shipping engine, the other has its own targets and dice.

### Current rules, before and after

| Best decisions, wins in percent | Pilot | Rigger | Listener |
| --- | ---: | ---: | ---: |
| Original rules (v1), at `4980e98` and now | 96.45 | 96.45 | 96.45 |
| Current rules (v2), at `4980e98` and now | 89.74 | 88.86 | 89.74 |
| Current rules, starting skill for every check | 86.24 | 86.46 | 86.46 |

The balance did not change. These rates describe perfect play, not people.

### A second use for the Paper Forecast

A trained skill that reads the forecast takes points off the final target for a different trained skill.

| Benefit | Best play: Pilot / Rigger / Listener | Two different skills | Splitting costs |
| ---: | --- | --- | --- |
| 0 | 89.74 / 88.86 / 89.74 | 70.18 / 68.58 / 70.18 | 19.56 / 20.28 / 19.56 |
| 1 | 89.74 / 88.86 / 89.74 | 75.93 / 74.99 / 76.47 | 13.81 / 13.87 / 13.27 |
| 2 | 89.74 / 88.86 / 89.74 | 80.94 / 80.64 / 81.94 | 8.80 / 8.23 / 7.80 |
| 3 | 89.74 / 88.86 / 89.74 | 85.01 / 85.31 / 86.39 | 4.73 / 3.56 / 3.35 |
| 4 | 89.74 / 88.91 / 89.78 | 88.12 / 88.91 / 89.78 | 1.62 / 0.00 / 0.00 |

The published table is reproduced within 0.005 points. Three and four points pass every numerical gate in FEATURES.md as written, so both have an isolated playtest copy (`node prototypes/forecast.cjs 3`).

**The rule should not be adopted on this evidence.** The last gate asks for two reachable histories that want different training. The current rules pass it too, but only after a player has already trained a second skill. At the crossings that good play reaches:

| Best training is | 0 to 3 points | 4 points: Pilot / Rigger / Listener |
| --- | --- | --- |
| Clearly the starting skill | 100% | 100% / 19% / 16% |
| Within a point of another | 0% | 0% / 81% / 84% |
| Clearly another skill | 0% | 0% / 0% / 0% |

At three points a second skill costs less but is never the better choice. At four points it becomes a coin toss for two specialties and stays wrong for the Pilot. Neither gives a player a reason to decide differently because of what happened in the flight. A playtest can still show whether the story reason matters to people, and [PLAYTEST.md](PLAYTEST.md) asks that.

### Other candidates

| Candidate | Result | Decision |
| --- | --- | --- |
| Two supplies for one hull at a crossing | Win rates do not move. A repair helps at 6 of 6,912 reachable crossings for the Pilot, 3 for the Rigger and none for the Listener, by at most 0.68 points. At about 800 others it costs up to 10.92 | Not built. Supplies already cover losses one for one, so the trade is a trap, not a choice |
| Swapping the first two encounters of a sector | All eight orders give the same rates within 0.00001 points | Not built. It would add variety and no strategy. Wait until players ask |

## Independent reviews

Each reviewer ran read-only through Antigravity CLI on an exported copy with the full diff. I checked every finding against the source and reproduced it where that was possible.

| Reviewer | Scope | Verdict | Findings |
| --- | --- | --- | --- |
| Gemini Neon XHigh (`gemini-4-neon-xhigh`) | Gameplay, balance, text | Ready after fixes | 7. Six accepted, one accepted in part |
| Claude Opus 5.5 High (`claude-opus-5-5-high`) | Architecture, correctness | Ready after fixes | 5 and two questions. All accepted, one in part |
| Claude Sonnet 5.5 High (`claude-sonnet-5-5-high`) | The complete diff, in two halves | Pending | Pending |

Accepted and fixed:

- **Opus.** The restart defect above. A database that never answers delayed every decision by four seconds, and now delays one. Another tab's save dropped keyboard focus. The clean-export run skipped three test files. A bare `node --test` failed on a browser fixture. The message for a missing headset view gave the wrong advice.
- **Neon.** The two warnings above. The headset's rescue screen left out why a target had changed and what a pass would win. The guide no longer said that Focus is spent either way. The playtest could not separate the skiff's state from chance, so it now uses two fixed skiffs at one crossing. The playtest copy showed the weaker of two training orders. Two latent model faults could not affect any published number.

Rejected:

- **Load only the pictures for the current screen width** (Neon). A tab that has lost its server must survive a resize or a rotated phone.
- **Say that saves are in this tab only when IndexedDB is stuck** (Opus). They are still saved. Only the turn-taking between tabs is lost, and a conflict is shown when it happens.

**Limits.** Reviewers read code and ran Node. None of them ran a browser or a headset.

## Tests run

Results of the final run go here.

### One-off measurements

These ran once from scripts that are not in the repository. No committed test repeats them.

- **Old saves.** Engines exported from `86b4c1e`, `ecc6675` and `4980e98` played 78,989 states, and the current engine restored each one. The committed tests cover a smaller frozen set in `test/fixtures`.
- **Tabs.** The 250 handovers above, and the three-tab runs under heavy load.
- **Memory.** Three rounds of forced garbage collection and simulated memory pressure after the server had stopped.

## Known limits

- **Hardware.** No headset, eye tracking, controller comfort, frame rate, screen reader or phone was used. A native gaze source, transient pointers and the picture under a real system menu need a device.
- **People.** No playtest. The win rates assume perfect decisions.
- **Two tabs.** An older build does not use the journal, and neither does a browser without IndexedDB. Such tabs can still settle one check twice. The game keeps this tab's copy and asks which to keep. Two records with the same specialty whose first check used different dice look like a new expedition, and the newer one is shown. When tabs decide within milliseconds of each other, one can briefly show the older record. Its next choice is refused, and it then shows the right one.
- **Art tools.** The Blender builders were not run. Only the geometry exporter was.
- **Line links** in the review and both sprint plans describe `4980e98`.

## Commits

The final list goes here.
