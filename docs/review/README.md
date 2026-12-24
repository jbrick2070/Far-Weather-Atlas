# Far Weather Atlas · Repository review

**24 December 2026 · Gameplay snapshot `c8c9ac2` · Base `ecc6675`**

Keep the integrated build for development. Fix unintended rolls and lost progress before a release. For the next feature sprint, give players enough information to understand their choices, then test whether a second training path can compete. The exact model makes a strong case for testing that change before building more encounters.

> Later the same day, every ticket below was implemented. The [implementation report](IMPLEMENTATION-REPORT.md) has the results. This review, both sprint plans and their line links describe commit `4980e98`.

[Repair sprint](REPAIRS.md) · [Feature sprint](FEATURES.md) · [Existing ferry design](../../SPRINT-PLAN.md) · [Earlier cockpit design](../vr-review/PLAN.md)

## What made it onto main

At inspection, local and live remote heads both contained only `main` at `ecc6675`. One worktree, no stashes, no additional pull-request heads returned. The working copy had ten modified files and 38 untracked files. A backup captured the prior history and all 48 files. A separate pack preserved 19 unreachable trees and 38 blobs. Comparing those objects to the source and history found earlier drafts and art variants, with no unreachable commits or distinct feature to recover. At `e33efed`, all 46 project files matched the backup after Git line-ending normalization. The two local notes matched byte for byte.

- `c8c9ac2` keeps the existing stakes and training previews, pending log, nine illustrated stops, seated console, station outcomes, instruments, art builders and browser tests together. The 12 new WebPs and five new runtime scripts are now versioned. A partial commit of the ten modified files alone would have lost them.
- `e33efed` preserves the earlier sprint proposal, VR studies, implementation notes and asset pipeline. Those documents describe previous snapshots. Use the two plans linked above for new work. Private workspace notes and local review runs stay on disk outside version control.
- No changes to the game rules or controls were made during review. The tickets below remain open. The integration is local. Review the archived research links and workstation-specific pipeline notes before any public documentation release.

## Findings in order of impact

P1 means a player can lose a decision or progress. P2 affects understanding, reliability or future changes. P3 is a narrower inconsistency. Evidence labels distinguish a failing scenario from a risk.

| Priority | Behavior and evidence | Source in the snapshot | Work |
| --- | --- | --- | --- |
| P1 | **Double-click rolls the next check.** Chrome at 1366×768, Pilot, fixed RNG 0.95. Double-clicking the center of Next encounter changed node 0, result, one log entry into node 1, result, **two** entries. The second click chose Pilot automatically. Only the roll-to-rescue transition has a positional guard. | [app.js](../../app.js#L635-L690), [desktop click helper](../../test/vr-browser.py#L550-L557) | R1 |
| P1 | **Recentring can roll under stationary gaze.** At compact panel pixel (768, 414), choose Rigger by dwell, keep still, dispatch a reference-space reset, step one frame and wait 3 s. Simulated Chrome XR entered rescue on Rigger dice 1, 1, 1. The control without reset stayed at the encounter. Reset clears the dwell lock. The existing test waits only 1,590 ms after reset, below the 1,600 ms trigger. | [vr.js](../../vr.js#L1534-L1540), [dwell](../../vr.js#L1621-L1635), [test](../../test/vr-browser.py#L245-L253) | R2 |
| P1 | **A damaged v2 slot can discard v1 progress.** With v1 active in Chrome, a second page wrote a malformed v2 record. The first page accepted a roll and displayed a result while v1 storage still held the encounter. Removing v2 reverted the first page and showed the saved message. The damage flag blocks writes to both slots. | [refresh](../../app.js#L101-L136), [persist](../../app.js#L145-L164), [events](../../app.js#L693-L706) | R3 |
| P1 risk | **Two tabs can settle one rescue differently.** In a controlled storage interleaving, A read pending, B spent, A accepted and overwrote B. The losing tab then adopted A's result. The pre-action refresh and write are separate operations. This was a forced interleaving in a test double. Frequency in real tabs is unknown. | [dispatch](../../app.js#L625-L646), [write](../../app.js#L154-L163) | R4 |
| P2 | **Guide and log disagree across displays.** Both v2 guides replace the paragraph containing training. VR also drops the starting count, refill and ferry teaching. With base 1, 1, 1 and bonus 6, 6, 6, the headset log reports 21/8 with no explanation of the extra dice or Focus cost. Desktop shows the dice. | [guide source](../../app.js#L181-L186), [desktop](../../app.js#L371-L396), [headset](../../app.js#L536-L549) | F1 |
| P2 risk | **A headset exposing a gaze source may have no dwell path.** A simulated source with `targetRayMode: "gaze"` and no native select gave no activation in 3.4 s. Zero sources worked. Actual device behavior depends on native select support. | [input selection](../../vr.js#L1587-L1612), [simulator](../../test/fixtures/vr-browser-simulator.js#L37-L40) | R2b |
| P2 risk | **The scene stops drawing during a visible system overlay.** With the simulator still issuing frames, visible → visible-blurred → hidden → visible produced 14 → 0 → 0 → 14 draw calls. Buttons should be inactive while blurred. Whether the compositor needs continued drawing requires a headset check. | [vr.js](../../vr.js#L1530-L1557) | R2c |
| P2 | **A failed recording cannot recover during that page visit.** A mocked failed HTTP fetch followed by a media error sets a permanent failure flag. Retrying Music after reconnection or restarting the run made no new attempt. Gameplay continued. | [music.js](../../music.js#L13-L42), [reset and enable](../../music.js#L50-L97) | R6 |
| P2 risk | **No frozen v2 saves.** A pending Pilot 2 + 2 + 3 against 8 restored today. A test-only target edit to 7 changed that roll to a hit, so replay rejected the pending state. Same-build round trips cannot catch this kind of incompatible balance change. The repository has frozen [v1 examples](../../test/fixtures/campaign-v1.json) only. | [replay](../../game.js#L440-L490), [tests](../../expedition.test.cjs#L47-L95) | R3 |
| P3 | **The log spends nonexistent supplies.** Accept Listener misses on the first three checks, then succeed with Rigger through the Pressure Line and Listener at the iris. Miss the Rigger forecast with zero supplies. Hull goes from 6 to 4 but the text consumes two spare rolls from the hold. | [forecast](../../game.js#L164-L172), [resource projection](../../game.js#L244-L251), [result](../../game.js#L336-L365) | R7 |
| P3 | **Sound preferences drift between tabs.** The storage handler updates Music only. A simulated clear left sound effects enabled in the old tab and disabled in a new one. | [controls](../../app.js#L603-L615), [storage](../../app.js#L693-L700) | R6 |
| P3 | **Two log targets share a dwell timer.** On a simulated VR victory debrief, 950 ms on the toolbar Log followed by 750 ms on Read flight log opened the log. Neither target was held for the required 1,600 ms. Both use the key `log`. | [toolbar](../../vr.js#L104-L118), [debrief](../../app.js#L552-L555), [dwell](../../vr.js#L1612-L1634) | R2c |

## Code quality

Judge the code by the failure or maintenance cost it creates. Source style cannot establish who wrote it.

| Evidence | Decision |
| --- | --- |
| [Art exporter](../../tools/art/encounter_meshes.cjs#L8-L17) replaces an exact assignment string inside the entire XR renderer, executes the modified source and reaches into three private functions. A spacing edit can break art production while every game test passes. | Extract only the shared geometry factories and their dependencies. Compare the six vertex buffers before and after. See R8. |
| [Optional textured recorder](../../vr.js#L1180-L1224) looks unused in the shipped page. The [art comparison](../../test/vr-browser.py#L714-L793) injects its input for an intentional A/B test. | Keep the audition path and the procedural fallback. Add a tiny valid and malformed fixture before relying on it in play. See R8. |
| [Approach construction](../../game.js#L25-L28) builds a static `choice.description` from nominal amounts alongside the live, capped [stakes](../../game.js#L253-L266). No current game UI reads the static field. | Check external consumers before removing this redundant field. Preserve encounter and specialty descriptions. See R7. |
| [DOM](../../app.js#L371-L396) and [VR](../../app.js#L536-L549) separately decide what a rule or log entry means. The missing training and Focus information is observable drift. | Share facts and keep screen-specific layout. Avoid a general UI rewrite. See F1. |
| The [server allowlist](../../server.cjs#L9-L50), [preloads](../../index.html#L10-L45), [art mapping](../../app.js#L22-L34), [music paths](../../music.js#L4-L8) and [browser expectations](../../test/vr-browser.py#L33-L49) can drift. The browser suite sits outside [npm test](../../package.json#L5-L8). | Cross-check a clean export and cover actual pointer events. Preserve the allowlist and independent test expectations. See R5. |
| The engine and [balance model](../../tools/balance/candidate-model.cjs#L11-L32) both describe ferry effects. [Replay](../../game.js#L432-L490) rebuilds derived values from bounded decisions. | Keep independent balance checks and canonical replay. Sharing every formula would remove an independent check. Preserve generated mesh arrays and original recordings. Size alone does not establish waste. |

## Verification record

The review covered engine, content, save replay, DOM, CSS, XR rendering and input, music state, victory atlas, local server, asset references, generation tools, tests, previous plans and Git history.

| Check | Result |
| --- | --- |
| Node 25.9.0 on working files and clean Git export | 27/27 passed on both. Includes original save fixtures, pending resolutions, ferry histories, odds, victory timing and XR startup cancellation. |
| Python Playwright with installed Chrome 159 and software WebGL | All 12 browser test groups passed on both. File play, phone and desktop art, HTTP disconnection, all three specialties, gaze, controller, legacy Focus, loss and optional asset failures. The default Playwright browser executable was absent. |
| Separate HTTP check on the clean export | All 40 allowlisted files returned matching GET bytes and HEAD sizes. After all 40 had loaded, disconnected the browser, verified a fresh request failed, entered simulated controller VR, spent Focus on the first miss and won after nine checks. No page or WebGL errors. |
| Art pipeline smoke check | All 23 WebPs decoded, the embedded cockpit material was 256×256 RGBA, and the geometry exporter produced six finite triangle sets with 494–3,302 triangles apiece. |
| Additional state probes | 1,000 seeded campaigns across both versions, 22,945 restore comparisons and 2,390 pending v2 rolls passed. A separate evaluation over 53,976 cached states using production transitions and the same dice distribution matched all three optimal v2 rates. These were one-off probes. |
| Previous-build compatibility | Generated a separate 1,000 v2 campaigns with the engine from `ecc6675`, using seed 4173, random legal skills and a 50% spend chance. All 25,209 serialized states, including 4,579 pending decisions, restored identically in `c8c9ac2`. This sampled check complements the proposed frozen fixtures. |
| Balance scripts | Reproduced the earlier baseline and ferry model. [Feature plan](FEATURES.md) gives the policy definitions, sensitivity results and proposed repeatable checks. |
| Limits | No physical headset, eye tracking, real controller ergonomics, human playtests, assistive-technology certification, frame-time measurements, new Blender renders or listening review. Software XR can verify event order and hit regions. It cannot establish comfort. |

## Independent CLI review and lead decisions

- **Claude Opus 5.5** ran read-only through Claude Code at high effort. Its use report also listed Claude Fable 5.2. Opus reviewed game, UI, server, tests and selected XR and tool sections. It identified the tracking risk and fixture gap. Its double-click and mixed-slot hypotheses reproduced in Chrome. I retained the optional recorder comparison because it has an explicit authoring use.
- **Gemini Neon XHigh** ran through Antigravity CLI with `gemini-4-neon-xhigh`. Its strongest recommendations were exact rescue odds, better guide parity and a reason to care about the forecast. I tested a single forecast variant before considering extra supply actions or weather modes. I kept the original difficulty range. The suggested 3-dice chance against 11 was inaccurate, so F2 uses the verified value.
- **Claude Sonnet 5.5 High** ran through Antigravity CLI with `claude-sonnet-5-5-high` on the integration diff. I reproduced the shared Log timer and the skipped blurred frames. I rejected the claim that desktop v2 teaches pre-roll Focus because [the version switch](../../app.js#L371-L376) replaces that paragraph. I also retained eager loading for offline resizing and late VR entry. This review did not approve publication.
- Sonnet's second pass covered the two Blender builders skipped on its first pass and generated interfaces with encoded data summarized. It did not inspect binary pixels or raw encoded payloads. I checked the proposed [plate export risk](../../tools/art/encounter_plates.py#L140-L154) against the six input buffers. No triangle straddled the depth cutoff or mixed vertex colors. [Cockpit WebP packing](../../tools/art/cockpit_finish.py#L30-L42) explicitly uses lossless encoding. Inspect UV borders and the size cap if the optional baked recorder moves into production.
- Two predicted XR layout failures did not reproduce with the tested browser metrics. An iris encounter at two hull and zero supplies kept all three lethal warnings on the 480-pixel panel. A successful Pilot broadcast at 42/17 showed the full result with the atlas on one page. Retain these as stress cases. Other fonts and devices can wrap differently.

### Repeat the checked-in tests

Run from the repository root with Node 18+ and Python Playwright. With its own Chromium installed, omit the browser option.

```powershell
npm test
python test/vr-browser.py --browser "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
node tools/balance/baseline-model.cjs
node tools/balance/candidate-model.cjs
node tools/balance/candidate-model.cjs --ferry 17
git diff --check ecc6675..HEAD
```
