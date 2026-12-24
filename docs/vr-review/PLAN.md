# Far Weather Atlas · The view from the skiff

> Historical design review of `ecc6675`. The current [repository review](../review/README.md) covers the integrated cockpit. The recorder now uses [assets/recorder.js](../../assets/recorder.js) and [tools/art/recorder_asset.py](../../tools/art/recorder_asset.py). File proposals and line references below describe the original plan.

**Seated VR review and implementation plan** • 19 December 2026 • v1.5.0 • `ecc6675`

[Compare the two views](index.html) · [Meshy 7.5 and Comfy Tatami production guide](ASSETS.md) · [Art prompts](PROMPTS.md)

**First build.** Make the opening encounter work from the pilot's seat, from entry through a missed roll, Focus and the result. Let the player see the taped lamp, read three risks safely and watch the skiff respond. Add one pressure recorder that will stay with them for all nine encounters. Decide whether to expand the asset pipeline after that headset test.

![Cockpit art direction, with the taped lamp and a low weather recorder](cockpit.png)

*Concept illustration. Use its material palette, wear and depth. The playable version needs the stakes, dice, targets, save warnings, controls and navigation shown in the design below.*

## What to keep

- The hand-applied red filter, three suit lamps, waxed forecast paper and shelter replies give this world a human scale. Put those clues in the player's sightline. Keep the existing custom buoy, ferry, moving dust front and victory atlas.
- Keep the seated frame stable. Leaning should reveal the side of a brass roller or a second layer of glass. Give motion to the instruments and distant machinery. Keep camera height, heading and horizon under the player's control.
- Keep the offline desktop and phone game as a complete alternate way to play. The existing engine already owns the dice, history and transitions. Preserve replay of old campaigns and leave balance unchanged during visual work.

## What the review found

| Priority | Evidence | Player impact and decision |
| --- | --- | --- |
| P0 | [VR hit regions and dwell](../../vr.js#L148) bind the entire card to a 1.6 s dwell. In the first Pilot choice, holding gaze on “pass costs 1 hull” at canvas (832, 301) entered rescue at 1.61 s. | A player can roll while reading. Separate gaze activation from explanatory text. Keep the existing protection against a second action. |
| P0 | [Preview](../../game.js#L243) describes nominal costs. [Settlement](../../game.js#L322) takes unpaid supplies from hull. [VR rescue](../../app.js#L486) always suggests saving Focus. | At 1 hull and zero supplies, accepting a 2-supply penalty wrecks the skiff. At the final relay a miss ends the run. Show the real consequence before commitment. |
| P1 | [Desk](../../vr.js#L5), [buoy transform](../../vr.js#L718) and [opening model](../../app.js#L457). The player initially sees a generic wreck. The buoy only appears after launch and specialty selection. | The current console rises 19.4° above eye level. Start with the actual clue and put ordinary decisions on a low panel. |
| P1 | [Encounter art](../../app.js#L22) and [VR draws](../../vr.js#L745) give only `wake`, `lock` and `front` dedicated treatments. Six encounters use sector defaults. | The workshop shows the same relay as the bowls. Three station events share one ring. Use a separate silhouette or focal point for each stop. |
| P1 | [Geometry decoder](../../vr.js#L430) expands positions and per-face RGB. [Mesh drawing](../../vr.js#L708) binds two attributes. Only the UI and map have textured surfaces. | A detailed GLB or a set of material maps cannot appear in the current landmark shader as supplied. Add one optional UV path for the nearest instrument. |
| P1 | [Result adapter](../../app.js#L491) flattens dice into a sentence. The red lamp, pouch and receiver stay unchanged after the approach. | Use the stored roll to drive a readable dice strip and one consequence in the world. |
| P2 | [Flight log](../../app.js#L346) says “Awaiting first roll” during the first pending rescue. [Cockpit navigation](../../app.js#L467) offers the log only after a win. | Display a read-only pending row. Add log, guide and sound to an auxiliary panel, available mid-run and after either ending. Retain Music and Exit VR. |
| P2 | [Panel upload](../../vr.js#L734) re-sends the canvas on hover changes. The sky shades behind the panel. [Tests](../../vr.test.cjs) cover file structure and startup cancellation. | Measure frame time on hardware. Add render and input regression tests before increasing scene complexity. |

## Sightline experiment

| From the centered seat | [Current image](current.png) | [Temporary layout](layout.png) |
| --- | ---: | ---: |
| Console pixels | 1536 × 1024 | 1536 × 480 |
| Width × height, metres | 2.10 × 1.40 | 2.10 × 0.65625 |
| Centre y, z, metres | −0.12, −1.65 | −0.433125, −1.65 |
| Horizontal span | 64.9° | 64.9° |
| Top / bottom elevation | +19.4° / −26.4° | −3.6° / −24.8° |
| Vertical span | 45.8° | 21.1° |
| Buoy x, y, z, metres | 3.35, 5.95, −12 | 1.40, 1.55, −6 |
| Buoy centre elevation | 25.5° | 14.1° |

The study keeps the same horizontal width, pixel density and eye projection. It removes empty space, groups the choices horizontally and leaves the lamp near the forward view. Elevations come from the scene coordinates. They are independent of headset optics. The web viewer compares renders from the same simulated left eye. Treat the measurements as starting points for a seat test.

![Lower instrument deck rendered with existing assets](layout.png)

The study used the real WebGL renderer with temporary in-memory changes for the first Pilot choice. It tested the new gaze regions. The Guide label is illustrative. It does not implement the other screens. Meshy and Tatami were not used to make this comparison.

## Implementation order

Each section can be reviewed as a separate change. Steps 1–3 can proceed with existing art. Build the recorder offline in parallel. Integrate it only after the new view and gaze selection work.

### 1 · Make reading safe and costs truthful

**Files** · [vr.js](../../vr.js#L25), [app.js](../../app.js#L231), [game.js](../../game.js#L322), [expedition.test.cjs](../../expedition.test.cjs), [vr.test.cjs](../../vr.test.cjs).

- Give action descriptions and activation keys separate rectangles. In gaze mode only the explicit verb starts the dwell ring. Controller select can retain the full card. Give Focus, training, relaunch and confirmation their own deliberate targets. Clear hover and dwell on mode change, tracking loss, reset and layout change. Preserve the lock until the player moves away. Keep the 500 ms same-position rescue guard and double-controller protection.
- Extract `projectOutcome(state, effect)` from settlement. Return capped hull and supplies, actual deltas, shortfall and whether the hull reaches zero. Use it for settlement and for both branches of the display. A failed broadcast is terminal even when hull survives. Keep this derived information out of saved history. Reuse one formatter across the desktop, VR and live announcement.
- On the Pressure Line case, display **“Accepting this miss wrecks the skiff. No supplies remain.”** At the final relay use **“Accepting ends the expedition.”** When a reward is capped, show the effective gain. Preserve narrative stakes and earned target reasons.

**Reproduce** with a new v2 Pilot and all dice showing one. Accept every miss using Rigger, Pilot, Rigger, train Pilot, then Pilot, Pilot. At `front`, roll Listener. Reload during rescue. Expect 1 hull, 0 supplies and 2 Focus. Accepting yields 0 hull and loss on advance. A successful Focus rescue must still spare the skiff. Test capped rewards, partial overflow, zero Focus, and final failure separately.

**Done when** reading any description for three seconds never changes state. Holding Roll for 1.59 s leaves it pending and 1.61 s commits once. Continuing to gaze at the previous position cannot spend Focus. Check the same actions through a controller and the desktop.

### 2 · Open the view from the first frame

**Files** · [cockpitView](../../app.js#L457), [consolePanel](../../vr.js#L25), [cockpitGeometry](../../vr.js#L561), [deskPlate](../../vr.js#L649), [aim](../../vr.js#L790), [session loop](../../vr.js#L859).

- Return a presentation-only `encounterId: "wake"` in the fresh brief and fresh specialty picker. Keep resumed encounters and debrief scenes intact. Aim for one short invitation, the visible lamp and one Launch control. Keep the complete brief available.
- Return structured action data from the existing adapter. Include ID, skill, label, pool, target, reward, miss cost, short description and any target adjustment. Use `approachView()` to preserve v1 Focus. Avoid splitting formatted strings. Show the three actions in their existing order.
- Introduce `layoutFor(view)` with a compact ordinary mode and an expanded reading mode. Start with the table above. Keep the original 1536 × 1024 surface for the atlas, log, long descriptions, fallback and v1 screens with a fourth action. Use a measured fit check before drawing. Move long prose to an explicit report page. Keep risks, adjusted targets and every executable choice visible.
- Make `panelPoint(layout,u,v)` and `intersectPanel(layout,origin,dir)` inverses. Use these for the screen quad, frame, supports, atlas, hit tests, pointer end and dwell lock. For the first flat panel, `x=(u−0.5)w`, `y=cy+(0.5−v)h`, `z=cz`. Intersect at `t=(cz−oz)/dz`. Reject behind, parallel, out-of-bounds and overly distant hits. Rebuild hit regions before processing input. If a tilt helps on hardware, rotate the shared basis once.
- In the tested 1536 × 480 layout the three cards begin at x = 26, 526 and 1026. Each is 482 px wide. The Roll regions start 12 px inside each card at y = 384 and measure 458 × 60. Start here and enlarge as needed in a headset. Keep the action name and risk attached to the same key.
- Reattach the frame supports to the active bottom edge. Keep a fixed sill behind the instrument panel. Use geometry for the window seals and recessed key edges. Retain the entry-height and heading anchor. Leave the player in control of the horizon.

**Done when** the red filter and pouch clear the panel and struts in both eyes during a ±12 cm lean. Every action and status remains readable without shrinking type. Check with v1 Focus, a damaged save banner, a ferry target change and the longest debrief. Compare the lowered and expanded modes over a ten-minute seated session.

### 3 · Make the dice and outcomes visible

**Files** · [persist](../../app.js#L137), [pendingCheck](../../app.js#L256), [cockpitView](../../app.js#L457), [dispatch](../../app.js#L522), [settlement](../../game.js#L322).

Commit the engine transition and save it immediately. Pass the recorded faces, surges, Focus dice, total, target and outcome through the view. Show the result on the key bank. For a pending rescue keep the same faces and reveal only the bonus after spending. Skip the reveal on restore or reduced motion. A new frame must never consume RNG. Preserve the existing victory atlas timing and sound preferences.

| Approach | On success | On a settled miss |
| --- | --- | --- |
| Catch its orbit | The pouch leaves its hook. A pencilled bearing appears on the recorder. | A fresh scrape catches light across the sill. |
| Net the buoy | The drum spins to a stop and the supply indicator reflects the actual gain. | One strand hangs loose. The stock indicator drops. |
| Tune the carrier | A second trace resolves beneath the weather line. | The trace fades as a cell goes dark. |

Start with Tune the carrier. It needs only the paper trace and light. Keep the filter red on every branch. For a detachable pouch, revise [the buoy exporter](../../tools/art/buoy.py#L463) to emit a separate part. Preserve the original merged proxy as a fallback. No result-specific animation may imply success while Focus is pending.

**Done when** reload, VR exit, a second tab or skipping motion produces exactly the same roll and resources. A player can name the outcome without waiting for an animation. The final result and debrief share one victory reveal.

### 4 · Make one material visible in VR

**Files** · proposed `tools/art/recorder.py`, `assets/recorder-mesh.js`, [vr.js](../../vr.js#L593), [index.html](../../index.html#L20), [server.cjs](../../server.cjs#L8), [vr.test.cjs](../../vr.test.cjs). Follow the [asset guide](ASSETS.md) before generating.

1. Keep the existing triangle-color path for landmarks. The current buoy has 5,048 triangles and the ferry 1,356. They are useful scale references. Avoid a runtime GLB dependency.
2. Add a separate versioned package for the recorder. Start with local positions and UVs, indexed triangles, part ranges, physical bounds and an embedded WebP color atlas. A proposed packed vertex uses three signed 16-bit positions divided by 4096 and two unsigned 16-bit UVs divided by 65535. Use little-endian fields and unsigned 16-bit indices. Validate strides, counts, bounds, finite transforms and triangle area after quantization. Test a UV orientation marker. Split vertices at UV seams.
3. Upload one static vertex buffer and one element buffer. Draw the baked case with a separate textured path using the panel shader's position and UV convention. Keep geometry and atlas allocated once per session and shared by both eyes. Use mipmaps on the static power-of-two atlas. Reserve a small dynamic region for the trace. Omit live displacement. Add normals and tangents through an explicit new vertex layout only after the lighting test warrants it.
4. Package the chosen image data locally for offline play. Register the script with the release allowlist and HTML. Keep optional decoding out of the user gesture that requests XR. While loading, on image corruption or on a failed texture upload, retain the plain housing. Prevent late callbacks from touching an ended session. Delete textures, buffers and programs on cleanup.
5. Profile with and without the recorder at the same pose. Start with ≤6k triangles, one 1024² color atlas, ≤2 extra draws per eye and ≤512 KiB additional packaged transfer for this test. These are proposed budgets. A 1024² RGBA8 atlas with mipmaps is about 5.33 MiB decoded. The study used six draws per eye, seven for the dust front or atlas. Separate hover highlighting from full-canvas upload if profiling shows stalls.

**Done when** the worn lip and roller remain distinct under both sector lights at actual viewing scale, the scene survives a missing asset and repeated session entry releases allocations. If textured detail disappears at seated distance, keep the simpler proxy.

### 5 · Give all nine stops a visual identity

| Encounter | What the player should see | Production choice |
| --- | --- | --- |
| Silent Buoy · `wake` | A red filter taped over green glass, plus a pouch within reach of the skiff | Reframe existing model. Add optional separate pouch. |
| Spindle Field · `threads` | Bright taut cables and dark slack loops frame a safe gap | Build a few thick procedural curves. Test for shimmer. |
| A Door in the Dark · `lock` | Frost, three clipped lamps, a rail to match | Keep ferry. Echo the transfer in the cockpit. |
| Listening Bowls · `bowls` | One receiver answers out of sequence | Reuse dish geometry at staggered depths. Preserve the story's 17-second interval without requiring a wait. |
| Open Workshop · `tender` | A split hull, exposed bench and a jar of screws | First standalone exterior after the station. Use one open silhouette and a close inset. |
| Pressure Line · `front` | White dust goes dark. The brass roller loses its rim light. | Reuse the 12 s clock and settled reduced-motion state. |
| Broken Iris · `iris` | A jammed petal reveals a skiff-width opening | Build one shared station with articulated petals. Show the sketch or damaged collar when relevant. |
| Paper Forecast · `ledger` | A fresh pressure mark matches the recorder beside the player | Reuse the station from a service-window view. Give the strip a close readable scale. |
| Last Window · `broadcast` | A broken mast, low shelters, distinct replies | Reframe the station toward the mast. Tie each warning route to a different response and retain the atlas. |

After the opener, prioritize the three station views. They replace the most repeated late-game image with one reusable asset. Then build cables and the workshop. Keep the warm Salt Verge, cool Choir Belt and storm-orange Needle's Eye palettes. Use hue plus shape and motion for every signal.

**Desktop and phone** · Render wide and phone-specific images from the same cleaned scenes. Add keys to [encounterArt](../../app.js#L22), preserve the [image fallback](../../app.js#L578), and include every delivered file in the HTML and server allowlist. Test object-fit cropping around 600 px and cards around 740 px. A 360 × 640 screen gave the opening art only 52 px of height. Prioritize the red filter there. Keep the text usable without images.

### 6 · Improve decisions without changing saved rules

- In [logPage](../../app.js#L346) and the cockpit log, derive a pending row from `state.pending`. Render decision-required text and dice without appending an entry. Replace it with one settled entry after the decision. Preserve scroll and focus on return.
- At each crossing show the resulting dice pool and any earned crew assistance beside the relevant future check. At the iris the Pilot sketch reduces 13 to 10. At the final broadcast it helps the Rigger, reducing 17 to 16. The bridge helps Listener and the lamp drill helps Pilot. A missed Pilot transfer can make the iris harder until the workshop repair. Read these from the same rules as [preview](../../game.js#L243).
- The [v2 solver](../../tools/balance/candidate-model.cjs) gives optimal wins of 89.74% Pilot, 88.86% Rigger and 89.74% Listener. Across 81 single-choice constraints, the largest spread among approaches in each of seven encounters was under 0.007 percentage points. The ferry spread was 2.40–3.28 points and the finale 18.69–21.16. These results assume optimal play on every unconstrained decision. The existing early choices carry narrative value. Test whether players notice them before changing odds.
- If repeat play still feels solved, model one additional buoy-to-forecast consequence separately. [Restore](../../game.js#L436) reconstructs the expedition from saved choices and rolls. Preserve v1 and v2 targets and introduce a new version if a rule change would alter replay.

## Verification and release

| Check | Acceptance |
| --- | --- |
| Automated | Run `npm test` and `node tools/balance/candidate-model.cjs --ferry 17`. Add the projected-loss, pending-log, replay, region and asset-decoding cases. Register any new test file in [package.json](../../package.json). |
| Simulated stereo | Track a small developer-only XR harness in `test/`. Check ray centre, edges, a miss, controller handoff, stale selections, dwell exit and re-entry, reference reset, both eyes and both lean directions. Test a reduced-motion run and a normal timed run. |
| Real seated headset | Record device, browser, resolution and refresh. Compare baseline and candidate at the same refresh. At 72 Hz one frame lasts 13.89 ms, at 90 Hz 11.11 ms. Measure frame-time percentiles, dropped frames, first-use decode pauses and hover cost, including storm and atlas. Require stable native cadence and no additional sustained misses. |
| First-time player | Ask where the buoy was tampered with, what the chosen miss costs and which control rolls. Observe the first 30 seconds without coaching. Check comfort, reach and reading after ten minutes. |
| Offline and fallback | Open extracted `index.html` offline and load the loopback site before disconnecting. Complete a campaign, resume v1 and v2, end on each failure route, re-enter VR, and repeat with absent or malformed optional art. Confirm no network dependency after load. |
| Publication | Review the complete game diff through Sonnet 5.5 before any authorized release. Record the actual model, device results and remaining limits. No publication is part of this review. |

**Evidence from this review.** All 19 existing tests passed. Offline Chromium with software WebGL and a simulated XR session completed all nine encounters as Pilot with forced high rolls, both training screens, the victory chart and log. A separate forced miss exercised gaze, rescue lock and acceptance. The low-panel test sampled both eyes at neutral and a 12 cm right lean. Desktop and phone were inspected at 1366 × 768 and 360 × 640. No physical headset, natural player behavior, live GPU timing, spoken screen reader or generated 3D asset was verified.

**Independent review.** Claude Code returned `claude-opus-5-5` through the CLI. Its source review identified the high console, gaze hazard, material limitations and missing world reactions. I reproduced the gaze behavior and tested a flat, shorter layout first so the hit test stays simple. A tilted desk, sky pass reordering and foveation remain experiments for hardware measurements. The study and plan are separate from the game. No game code or publishing settings changed.

## Local build verification · December 19, 2026

The lower cockpit, 42.5 cm roll gauge, and nine distinct encounter views are in the local build. Six encounters gained new illustrations with separate desktop and phone framing. The Pilot recovery removes the pouch and adds a mark on the recorder. A successful final warning changes the exterior according to the approach used.

All 27 Node tests and 12 offline Chromium checks passed. The browser suite exercised all three specialties, v1 and v2 replay, Focus, gaze and controller input, asset fallbacks, and desktop and phone artwork at six widths. `claude-opus-5-5` reviewed the source through the CLI. Both-eye software WebGL captures include the neutral seat and 12 cm leans. The comparison gallery and generation receipts are under `kibitz-runs/2026-12-19-vr-review`.

The Tatami cockpit finish earned its place in the seated comparison. The Meshy recorder candidate stays in the audition because the improvement is clearest in a close-up and roughly doubles recorder triangles. On-device frame timing, reading comfort and first-time player observations still require a physical headset. The build stays local.
