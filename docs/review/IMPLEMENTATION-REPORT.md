# Remediation and gameplay report

**24 December 2026 · Base `4980e98` · Branch `main` · First published at `3884409`**

Every ticket in the [repair](REPAIRS.md) and [feature](FEATURES.md) sprints is implemented and tested on this computer. Existing expeditions keep their rules, dice and results. A headset session and a playtest are still open, and neither can be replaced by the checks below.

[Release readiness](#release-readiness) · [Tickets](#tickets) · [Defects found on the way](#defects-found-on-the-way) · [Rule experiments](#rule-experiments) · [Reviews](#independent-reviews) · [Tests](#tests-run) · [Known limits](#known-limits)

## Release readiness

| Question | Answer |
| --- | --- |
| Do the automated checks pass on a clean export? | Yes, all of them at `b9ffbe2`, the commit of the pinch fix. One browser check failed in two earlier full runs and the cause is not known. See [tests](#tests-run) |
| Can an old save change meaning? | No case found. In 78,989 states played by three earlier engines, every die, number, phase and next step matches ([one-off run](#one-off-measurements)). Some log sentences differ, all of them the R7 corrections |
| Has it run on a physical headset? | **No.** All XR checks use a simulator and software WebGL. The checklist is ready in [HEADSET.md](HEADSET.md) |
| Have people playtested it? | **No.** The script is ready in [PLAYTEST.md](PLAYTEST.md) |
| Is it published? | Yes, on [GitHub Pages](https://jbrick2070.github.io/Far-Weather-Atlas/) since 24 December 2026, before any headset session or playtest. It replaced `ecc6675`. The pinch fix followed on the same day. There is no GitHub release |

It is ready for a headset session and a playtest. No known defect blocks the page on a desktop or a phone-sized screen.

## Tickets

| Ticket | Status | What changed | Main checks |
| --- | --- | --- | --- |
| R1 · Second click | Done | The second press of a double click or double tap cannot activate a command that the first one revealed. A held key activates once. Keyboard and deliberate presses elsewhere always count | `double-click`, `held-key`, `controller-repeat` |
| R2 · Gaze after a reset | Done | After recentering, tracking loss, a hidden session or a lost controller, the player must look away before a dwell can start | `gaze-reset` |
| R2b · Native gaze sources | Done in simulation | A gaze source without native select gets the dwell. One with native select uses its own. A controller wins when both exist. Once a hand or a pinch has been seen, holding a gaze no longer selects | `gaze-sources`, `pinch` |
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

- **My first save repair had holes of its own.** It recognized commits by their contents, and it took reviews, real tabs and a random model to finish it. Each defect below failed a test before it was fixed.
  - A restart writes the same bytes as an earlier launch, so a late tab took it for old news and saved over it. Opus found this. Each commit now has a rising number.
  - A record and its number are two writes, and writes from two tabs can change places. Three real Chrome tabs, deciding as fast as they could under heavy load, lost a commit in 6 of 38 rounds. The journal now keeps what each commit has just replaced, and the same load lost none in 37.
  - The older record could stay in storage for the next visit. The tab that made the newest commit now puts it back.
  - While the game asked which expedition to keep, another tab could replace the saved one. The question still named the old run, so an answer could erase an expedition that the player had never seen. The first fix missed a change between the click and its turn. Opus found both.
  - Setting the computer's clock back turned the protection off. It now runs on a clock that setting the date cannot move. Opus found this as well.
  - After a crash that lost the last write, a visit opened on an older turn, refused the first choice and blamed another tab. It now starts from the journal.
  - A tab that waited more than a second for its database took a decision made meanwhile for old history, and could decide over it. This needed a save without a commit number, or no save yet, and storage that arrived late. It was only ever seen with simulated delays. Such a decision now counts.

  `save-slots.test.cjs` now plays random schedules of three tabs whose storage arrives late, and checks that every decision builds on the last one. The version with numbers alone fails it. In a [longer one-off run](#one-off-measurements), 1.86 million commits lost nothing.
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
| Claude Opus 5.5 High, three more passes | `save-slots.js` after each change | Ready after fixes | 5, 3 and 1. Seven fixed. Two are known limits |
| Claude Opus 5.5 High, three passes after publication | The playtest, both checklists and the pinch fix | Ready after fixes | 7, 4 and 1. Eleven accepted, one rejected |
| Claude Sonnet 5.5 High (`claude-sonnet-5-5-high`) | The complete diff in two halves | Ready after fixes | 11 and seven questions. Ten accepted, one in part. Two questions led to fixes |
| Claude Sonnet 5.5 High, three more passes | Every change since, up to `ae5ed20` | Ready after fixes | 4, 5 and 2. Eight accepted, one rejected, two needed no change |
| Claude Sonnet 5.5 High, three passes after publication | Everything since `8503b2a` | Ready after fixes | 6, 4 and 1. Ten accepted, one in part |

Accepted and fixed:

- **Opus, first pass.** The restart defect above. A database that never answers delayed every decision by four seconds, and now delays one. Another tab's save dropped keyboard focus. The clean-export run skipped three test files. A bare `node --test` failed on a browser fixture. The message for a missing headset view gave the wrong advice.
- **Opus, second pass.** The stale question above. Cleared site data with an earlier clock, a clock that jumps between two commits, and commit numbers that make no sense. It also listed eleven guards that no test covered. Each now has a test or is gone.
- **Opus, third and fourth pass.** The click that waits its turn and the clock that is set back, both above. The last pass found one more clock case. It needs an older build and is listed under [known limits](#known-limits).
- **Neon.** The two warnings above. The headset's rescue screen left out why a target had changed and what a pass would win. The guide no longer said that Focus is spent either way. The playtest could not separate the skiff's state from chance, so it now uses two fixed skiffs at one crossing. The playtest copy showed the weaker of two training orders. Two latent model faults could not affect any published number.
- **Sonnet.** The music button was blank below 340 pixels. A resumed victory played its arrival again. "Try again" could restart or silence a track. "No music" was announced as pressed. A damaged older save was called a newer one. A command that threw could lock the headset console. One browser assertion could not fail, and one test depended on real time. This report presented one-off measurements as committed checks. Later passes found that the random test did not cover the repair, and that a malformed journal entry could stop a decision.
- **The playtest server and both checklists** (Opus and Sonnet, after publication). The playtest named the rule that it was testing, and its pass rule was too loose. Opus also found the pinch case under [known limits](#known-limits). Sonnet found that the playtest could be started on the game's own port and replace a real save.

Rejected:

- **Load only the pictures for the current screen width** (Neon). A tab that has lost its server must survive a resize or a rotated phone.
- **Say that saves are in this tab only when IndexedDB is stuck** (Opus). They are still saved. Only the turn-taking between tabs is lost, and a conflict is shown when it happens.
- **Dim the whole music label when music is off** (Sonnet). In `4980e98` only the note was dimmed, because the label stood outside that element. The new rule restores that.
- **Let every tab repair storage** (Opus). Another tab cannot tell a swapped write from a restart in an older build. In its last pass Opus agreed to list this as a limit.
- **Stop lighting keys under a gaze source between pinches** (Opus). That source may have its own button, and the button chooses the key that is lit.

**Limits.** Reviewers read code and ran Node. None of them ran a browser or a headset. Between `ae5ed20` and the first publication only a comment, two test cases and this report changed, and no model reviewed those. Several findings were defects in fixes made during this work, so the save code deserves the first look if something goes wrong.

## Tests run

On Windows 11 with Node 25.9, Python 3.10 and Chrome 159, at commit `b9ffbe2`. No game file changed after it. The three balance tools ran at `98d228f` or earlier, and neither they nor the engine have changed since.

| Command | Result |
| --- | --- |
| `npm test` | 102 of 102 pass |
| `python test/vr-browser.py --browser "C:\Program Files\Google\Chrome\Application\chrome.exe"` | 33 of 33 groups pass, as part of the release test |
| `npm run test:release` on a clean export | Unit tests, release checks and 33 of 33 browser groups pass. All 43 release files agree and download intact. A simulated VR campaign finishes after the server stops |
| `node tools/balance/baseline-model.cjs` | Same output as at `4980e98`, byte for byte |
| `node tools/balance/candidate-model.cjs`, with and without `--ferry 17` | Same output as at `4980e98`, byte for byte |
| `node tools/balance/experiments.cjs` | Pass at `ac9f506`. The engine and tools have not changed since |
| `git diff --check 4980e98 HEAD` | Clean |

At `4980e98`, 27 unit tests and 12 browser groups passed.

**An unexplained failure.** The `audio` check failed in two of the eleven full release runs, at `5eb2f9b` and `e0b74ad`. In the second one, a page that reloaded straight after the test had written a save did not show that expedition. It passed in 177 repeats at `ae5ed20` and in every run since. The test writes to `localStorage` directly, without the journal. The game's own decisions are also in the journal, and a visit now starts from there. If the check fails again, it prints the page, its storage and any file that did not load.

A third release run, at `439aeec`, failed because a check rolled real dice. All page checks now use fixed dice.

### One-off measurements

These ran once from scripts that are not in the repository. No committed test repeats them.

- **Old saves.** Engines exported from `86b4c1e`, `ecc6675` and `4980e98` played 78,989 states, and the current engine restored each one. The committed tests cover a smaller frozen set in `test/fixtures`.
- **Tabs.** The 250 handovers above, the three-tab runs under heavy load, and the 1.86 million commits in the random model at `ae5ed20`. The three-tab run was repeated on the final code under load. It made 101,682 commits in 68 rounds and lost none.
- **R8.** The six buffers were exported before and after the move and compared byte by byte.
- **R7.** Every reachable miss was enumerated to find the eight extra approaches.
- **Memory.** Three rounds of forced garbage collection and simulated memory pressure after the server had stopped.

## Known limits

- **Hardware.** No headset, eye tracking, controller comfort, frame rate, screen reader or phone was used. A native gaze source and the picture under a real system menu need a device.
- **Pinch headsets.** Some headsets show the browser a pointer only while the player pinches. The first published version switched to gaze between pinches and chose a key that the player faced for 1.6 seconds. Now, after the first pinch or tracked hand, holding a gaze no longer selects until the page reloads. The WebXR specification lists such a pointer only during the pinch. The change is tested in the simulator only. Before the first pinch, such a headset can look the same as one without any input, so gaze can still choose. A pinch that starts and ends between two frames does nothing. A hand is recognized by its WebXR profile name, which no headset has confirmed.
- **People.** No playtest. The win rates assume perfect decisions.
- **Two tabs.** An older build does not use the journal, and neither does a browser without IndexedDB or a tab whose database has not opened after four seconds. Such tabs can still settle one check twice. The game keeps this tab's copy and asks which to keep. Two records with the same specialty whose first check used different dice look like a new expedition, and the newer one is shown. When tabs decide within milliseconds of each other, one can briefly show the older record. Its next choice is refused, and it then shows the right one. For five seconds after a commit, a restart in an older build that writes the same bytes as the record before it is undone. If the clock was set back since that commit, the five seconds start when a tab opens. A tab that missed a restart asks which run to keep if the new expedition has the same specialty and rolled the same first check. A tab that opens more than a second after the first numbered save, before that save reaches it, takes it for history and can save over it. If only the browser's local storage was cleared, a tab whose database opens after more than four seconds can bring back the cleared run.
- **A tab that closes at the wrong moment.** Only the tab that made a commit puts it back if an older write lands on top. If two tabs decide within milliseconds, their writes change places, and the later tab closes at once, the older record stays. Another tab still corrects it if it decides within five seconds. After that, the later decision is lost. The same applies to a tab that opens in the moment after the clock is moved forward.
- **A crash during the first launch.** If the browser dies before its first save reaches the disk, that expedition is gone. The journal may still have it, but an empty device looks the same as one that the player has cleared.
- **Sleep.** The five seconds may stand still while a computer sleeps. A tab that committed just before would then still treat a matching outside write as old right after it wakes. This was not tested.
- **Node versions.** Everything ran on Node 25.9. The README asks for Node 18 to serve the game and Node 22 to test it. Neither version was tried.
- **Art tools.** The Blender builders were not run. Only the geometry exporter was.
- **Line links** in the review and both sprint plans describe `4980e98`.

## Commits

`main` is the only branch, with no stashes or extra worktrees. All of it was pushed to GitHub on 24 December 2026, together with three older commits. Three commits that only change this report follow the list. Later commits prepare the headset session and the playtest, and turn gaze off after a pinch. Only the two commits about pinches change the game.

| Commit | Change |
| --- | --- |
| `c63e928` | Freeze v2 saves captured from the engine at ecc6675 |
| `e62b83e` | Isolate damaged save slots and commit each decision once across tabs |
| `1930a7b` | Settle one command per click, tap or key press |
| `5db49e4` | Require a fresh deliberate gaze after any interruption |
| `7313651` | Describe what a short hold really costs |
| `5a3bd62` | Retry failed music on request and say when it is missing |
| `fadc445` | Share the encounter models with the art tools as a plain script |
| `697820d` | Test each release from a clean Git export |
| `f20b342` | Remove unused states and close gaps in the rule and save tests |
| `7e78e51` | Explain each check with one flight record and exact odds |
| `a102cd8` | Draw the cockpit's icons |
| `0581f4a` | Measure three rule candidates and build the forecast playtest |
| `4c58894` | Say when a served game no longer needs its server |
| `d574f75` | Add a comprehension playtest with two fixed flights |
| `8c417a9` | Show the pips on the cockpit's die icon |
| `ae1fffd` | Show why trading supplies for hull is not a choice |
| `5eb2f9b` | Describe the new screens and tools and refresh the cached scripts |
| `1812192` | Check the offline promise after the server stops |
| `b26aeba` | Cover surge misses, stop labels and original-rules ferries in the flight record |
| `2cc9ee9` | Show the page's state when the missing-music check fails |
| `06e860b` | Test when a recording plays, stops and fades, and document the shared models |
| `eb9bc1d` | Announce the result when a player retries missing files |
| `76bad00` | Number each commit so a late tab cannot undo a restart |
| `0dd1665` | Correct two warnings and give both rescue screens the same facts |
| `599dca4` | Run the npm test list in the release check and refuse an incomplete one |
| `451f0c2` | Give the training playtest two fixed skiffs at one crossing |
| `630dadb` | Find sector ends by turn in the balance model |
| `3d203a0` | Report every ticket, measurement, review and limit |
| `03716c6` | Keep an older record from standing beside the newest commit number |
| `7596f72` | Make a kept original-rules expedition the one that a reload opens |
| `6cdfc8b` | Keep the music playing while missing tracks are fetched again |
| `b514118` | Restore the music label on narrow phones and keep restored runs quiet |
| `439aeec` | State what the tests need and which measurements were one-off |
| `b48a6ba` | Play random schedules of three lagging tabs in the save tests |
| `59cf385` | Fix the dice in page checks that rolled real ones |
| `920309f` | Start the fade test at a nonzero time so a sign error cannot hide |
| `892abe0` | Keep the save question current and repair storage after tabs collide |
| `6c7e6b2` | Play a new source even if the old one was still starting |
| `e0b74ad` | Name the Node version that the review tests need |
| `8525c7e` | Start each visit from the journal when storage lost the last decisions |
| `130a189` | Check the journal list and pin schedules that need the repair |
| `ac9f506` | Name the failing schedule in the random save test |
| `ae5ed20` | Hold each save answer to the question the player saw |
| `0973135` | Pin what a late visit shows after the clock was set back |
| `98d228f` | Report the last reviews and the limits they found |
