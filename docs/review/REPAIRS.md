# Sprint 1 · Protect every decision

[Evidence and verification](README.md) · [Next sprint](FEATURES.md)

**Goal** — One deliberate action produces one durable outcome. A player can switch displays, recenter, or open a second tab without accidentally rolling or losing a saved decision.

**Capacity assumption** — One developer for five working days. Budget 4.5 days for changes and tests, 0.5 for regression and review. Reserve a separate headset session. Estimates include writing a red test first. Scope excludes balance changes, schema migrations, renderer replacement and new art.

| Order | Owner | Estimate | Dependency | Deliverable |
| --- | --- | ---: | --- | --- |
| R1 · P1 | UI | 0.75 d | None | Stop pointer events crossing a phase boundary |
| R2 · P1 | XR | 0.75 d | None | Require fresh intent after recenter |
| R3 · P1 | Persistence | 1 d | None | Isolate slot damage and protect the active run |
| R4 · P1 risk | Persistence | 1.25 d | R3 | Serialize conflicting commands and reject stale choices |
| R5 · P2 | QA | 0.75 d | R1–R4 tests | Run browser and packaging checks from a clean checkout |
| Exit | Lead | 0.5 d | R1–R5 | Recheck regressions, review the diff and record limits |

Days 1–2 cover input and start storage. Days 3–4 complete storage and start packaging. Day 5 finishes QA. If concurrency needs more time, move CI wiring to the follow-up and run the clean checks manually. Do not trade away the data-loss regressions.

## R1 · Stop the second click

**Reproduce** — In a fresh 1366×768 Chrome context with reduced motion, launch Pilot, set `Math.random = () => .95` in the test page and roll Pilot. Use Playwright's real `locator('[data-act=advance]').dblclick({delay: 20})` or Python `.dblclick(delay=20)`. A second roll currently lands on Ride the shadow.

**Change** — In [app.js](../../app.js#L602-L690), extend the existing same-position guard to successful screen-changing actions. Record the pointer, time, position and rendered phase. Reject the continuation of the same gesture when another command appears under it. Keep keyboard activation, deliberate clicks elsewhere and ordinary tool toggles responsive. Avoid a global delay.

**Done when** — The check above ends at node 1 in `encounter`, one committed check, no pending roll, no additional RNG draw. Reload agrees. Exercise specialty → roll, roll → rescue, rescue → advance, advance → training and training → roll at overlapping hit regions with mouse and touch. Hold Enter and Space, then deliberately activate the next control. Each intentional command works once. Add real pointer tests beside [the existing DOM dispatch tests](../../test/vr-browser.py#L550-L597).

## R2 · Preserve the gaze lock across a reset

**Reproduce** — Extend [check_gaze](../../test/vr-browser.py#L208-L278). At the compact crew panel aim at (768, 414), dwell for 1,700 ms, allow the encounter to render, leave the gaze unchanged and run the following through the simulator.

```js
vrTest.space.dispatchEvent(new Event("reset"))
vrTest.step()
vrTest.step(3000)
vrTest.step()
```

**Change** — In [the reset handler](../../vr.js#L1534-L1540), clear stale coordinates and elapsed dwell, then require a neutral ray before rearming when recentering could select a new command. Reuse the [controller-loss rule](../../vr.js#L1587-L1635). Keep the look-away instruction visible even when there is a save warning. A partial dwell must never accrue time through tracking loss or a hidden session.

**Done when** — With fixed zero RNG, both reset and no-reset controls remain at Rigger's opening encounter after 3 s and 6 s. Looking away and deliberately dwelling once yields one pending Rigger roll of 1, 1, 1. Repeat during rescue and across controller loss, visibility and tracking changes. Verify the controller still selects immediately when deliberately aimed elsewhere.

## R3 · Keep slot damage local

**Reproduce** — Use two same-origin pages in an isolated browser profile. In A load a valid `fallow-signal.campaign.v1` created by `FallowGame.create("pilot", 1)` with no v2. In B set `fallow-signal.campaign.v2` to the string `{`. Wait for A's warning, roll in A, then remove only v2 in B. The earlier v1 encounter replaces the displayed result.

**Change** — Separate slot validity, the last observed record and any unsaved in-memory progress in [refreshCampaign and persist](../../app.js#L101-L164). A malformed v2 cannot block writes to a healthy active v1 or be cleared by an unrelated v1 write. Preserve invalid bytes until explicit replacement. If the active slot is damaged, explain which progress is unsaved in both displays and let the player deliberately recover or discard it before a conflicting record replaces it.

**Done when** — The v1 result survives removing the malformed v2 and a reload. The invalid bytes survive a normal v1 save. A malformed active v2 never silently overwrites a parked v1. A valid new v2 wins priority when there is no unresolved local progress. Exercise denial, quota failure, first load with both versions, malformed incoming data, explicit replacement, both slots cleared and a stale restart dialog. No false saved status or new roll on refresh.

**Freeze compatibility** — Capture a small `test/fixtures/campaign-v2.json` from the engine at `ecc6675` before any tuning. Include a pending miss one short, a spend with surges, an accepted miss, both crossings, a cracked and repaired collar, a win and both losses. Compare replayed state and next legal transition with fixed expectations. Never regenerate the expected data from the engine under test.

## R4 · Commit one decision across tabs

**Reproduce** — Create a pending rescue in both tabs. Pause A between reading the record and accepting the miss. Let B spend a charge, then finish A. A forced interleaving currently permits both writes. Keep the forced case deterministic and also test two real same-origin pages.

**Change** — Put the re-read, stale-state check, legal transition and storage write under one origin-scoped lock for cooperating tabs where available. Compare against the state the player actually saw. Reject an obsolete command before consuming RNG or starting a victory effect. Recheck phase after waiting. Design a conservative fallback for unavailable locks, denied storage and legacy tabs. If exclusivity cannot be guaranteed, surface the conflict and retain a recoverable local copy. A second unguarded read alone cannot guarantee atomicity.

**Done when** — In both orderings, the first successful commit wins. Exactly one log entry, at most one Focus charge spent, matching dice and matching restored state in both tabs. The losing action gets a notice, never a silent reroll. Race restart against train, new v2 against a legacy v1 write, and clear against a pending action. File play and VR gestures remain usable. Record the limits for noncooperating older builds.

## R5 · Make the clean checkout the test subject

**Change** — Add a documented browser test command alongside [npm test](../../package.json#L5-L8), with a CI job or an equivalent repeatable local runner. Pin the test environment separately from the dependency-free game. Start from a Git export, validate [the server list](../../server.cjs#L9-L50) against the runtime requests and the tracked paths. Exercise all six art widths, including the Pressure Line approach. Retain the existing file tests.

**Done when** — Reproduce the 40-file baseline by successful GET, HEAD length and matching bytes. Derive the expected set from the release inputs and fail on a missing required asset. Wait for actual resource completions, disconnect, prove a fresh request fails, enter simulated VR, rescue a miss and finish nine checks with no page or WebGL errors. An optional asset failure must leave a playable fallback. Verify separate tests for R1–R4 run in the same workflow. A deliberate missing required file must fail the check.

## Follow-up queue

These estimates sit outside the five-day commitment. Each item can ship independently after its listed prerequisite.

| Item | Cost and dependency | Acceptance |
| --- | --- | --- |
| R2b · Native gaze sources | 0.75 d after R2 | Extend [the fixture](../../test/fixtures/vr-browser-simulator.js#L37-L40) to model zero sources, a gaze source with and without native select, and mixed controllers. Choose one activation path at a time. No duplicate select after dwell. Verify on a device exposing that input mode before claiming support. |
| R2c · Separate gaze targets and overlay behavior | 0.5 d after R2 plus hardware time | Give toolbar and debrief hit regions distinct identities while keeping the same command. Moving between them restarts dwell. Test hidden and visible-blurred frames separately, suppress input in both, and check whether the target headset needs pose updates while blurred. Verify that reopening the view commits nothing. |
| R6 · Audio recovery | 0.5 d after R3 | In [music.js](../../music.js#L13-L58) allow one explicit retry on re-enable after a failed fetch and failed fallback. Show a nonblocking failure message, preserve once-per-visit and restored-win silence. Mock the media element and failed requests. Also sync both settings on cross-tab changes and clear. |
| R7 · Accurate result copy | 0.5 d, independent | At [the forecast](../../game.js#L167-L169) describe actual stock and hull changes for 0, 1 and 2 supplies on a failed Rigger coupling. Rebuild the same facts on v2 restore. Keep v1 fixtures unchanged. Remove the stale static choice description only after confirming compatibility. |
| R8 · Art exporter | 1 d after R5 | Replace [source-string injection](../../tools/art/encounter_meshes.cjs#L9-L17) with a plain script usable by browser and Node. Compare six decoded Float32 arrays byte for byte, assert finite coordinates and valid triangles. Check script order, local file startup, HTTP allowlist and simulated XR. Keep the optional recorder comparison and test valid and malformed inputs. Avoid adding a runtime build step. |

## Exit decision

Run the [verification matrix](README.md#verification-record) on the proposed commit, including the new red-to-green tests. Record commit, browser and headset, actual independent Neon or Opus CLI review, and Sonnet 5.5 QA of the complete implementation diff before publishing. Verify findings against the source. A physical controller and gaze run should confirm recenter behavior, reach and legibility. If hardware is unavailable, leave that sign-off open. Local integration alone does not authorize publication.
