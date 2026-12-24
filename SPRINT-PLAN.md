# Far Weather Atlas — The ferry and the last warning

> Historical design record for the ferry and Focus rules. The current [review](docs/review/README.md) and [sprint plans](docs/review/REPAIRS.md) cover the integrated build.

**Plan for one developer over five working days, with playtesters and headset time booked separately.** Build one expedition in which the ferry crew remembers how you brought them aboard and can help you warn the shelters. Give players a second decision only when a roll misses and they have Focus to spend. Keep the three-sector route, nine encounters and current offline desktop and seated VR play.

## What earned a place in the sprint

The shipped game lets all three ferry hands board on every outcome. Their help at the station reads the same whichever approach you took. Current win probabilities under an optimal policy round to 96.45% for every specialty. Even when Pilot always chooses and trains Pilot, it wins 95.57% with optimal Focus use. Rigger and Listener still round to 96.45%. [Research brief](https://docs.google.com/document/d/1LqqeQ9ZcMwg0-fOXu8_96BaLHL95OSlDs0z1GAsHvfo/edit) · [Shipped engine](https://github.com/jbrick2070/Far-Weather-Atlas/blob/86b4c1e91c5801507ff5b1504593445ae7f0f854/game.js)

The research’s published solver link is missing. We enumerated the shipped dice distribution and evaluated the nine decisions backwards. Under reactive Focus with a final target of 17, a station sketch improves the Pilot’s **local** three-die iris check before Focus from 31.33% to 63.81%. It barely moves campaign wins. Applying one earned point to a *different* specialty at the finale gives early planning a measurable return.

| Starting specialty | Candidate, best decisions | Candidate, always choose and train starting role | Gain |
| --- | ---: | ---: | ---: |
| Pilot | 89.74% | 86.24% | 3.50 points |
| Rigger | 88.86% | 86.46% | 2.40 points |
| Listener | 89.74% | 86.46% | 3.28 points |

Both policies spend Focus optimally. The table models the exact candidate below. Doubling the discount pushes optimal Pilot and Listener wins above 92%. A one-point discount stays in the research’s proposed 78–90% range with less than a point between specialties. In the model, a Pilot prefers coordinating the lamps, a Rigger prefers fetching the sketch, and a Listener prefers building the bridge. Forcing any specific buoy opener changes modeled win probability by under 0.0001 percentage points. This sprint buys one memorable choice. A second chain earns its place if a repeat expedition still feels solved in playtests.

## The player-facing rules to prototype

| Ferry outcome in A Door in the Dark | What matters at the Broken Iris | What matters at the Last Window |
| --- | --- | --- |
| Pilot succeeds and brings back the station sketch | Pilot can thread the iris at 10 instead of 13 | The mast drawing helps Rigger raise the mast at 16 instead of 17 |
| Rigger succeeds and brings the crew across a wire bridge | The crew can help Listener time the door at 8 instead of 10 | A helper can take the receiver while Listener tunes the warning, target 16 |
| Listener succeeds and coordinates the ferry lamps | The crew can help Listener time the door at 8 instead of 10 | The crew can repeat the lamp signals for Pilot’s visual warning, target 16 |
| Pilot misses and cracks the collar | Pilot faces 15. After a successful Rigger repair in the Open Workshop, show “Collar repaired · target 13” | All approaches use 17 |
| Listener or Rigger misses | Everyone boards. The normal iris targets apply | All approaches use 17 |

Keep the existing hull/supply effects and spillover. An iris miss preserves any earned finale help. All three finale approaches stay available. The trial’s pivotal rescue is a missed ferry check that can still earn the final assist. Later, a damaged skiff may spend its last Focus to survive before the relay. Use a short promise on the ferry card, a concrete explanation on the later card and a one-line callback in the log. For example, “The crew knows your lamp signals. Carry the warning · target 16, down from 17.” Present only the modifier affecting the choice at hand.

Keep two Focus charges, one recovered per crossing up to two. V2 rolls the base pool without a toggle. A hit settles immediately. A miss with Focus shows the shortfall and offers **Spend 1 Focus** or **Accept miss**. Spending adds a positive die. Each six stays in the total and adds another face, up to two extra faces independent of signal surges. One counts as one on both the signal and rescue dice. A shortfall can still stand after spending. Each check has one opportunity to spend.

**Rulebook fit.** Printed pp. 74–75 allow three treatments of an initial special one, including the current neutral result. Printed pp. 83–84 support spending after a roll and exploding bonus dice. The book allows two spends on an ordinary skill check and continues rolling sixes. The one-spend cap, miss-only timing, two-reroll limit and crossing refill are game pacing decisions. Printed p. 77 supports situational difficulty. The ferry discounts are authored circumstances. The coordinated-action procedure on pp. 82–83 is more involved. Printed pp. 97 and 128 treat character wounds and ship-system damage differently. A blanket −1 die on all skills at two hull would be a new rule. Printed pp. 75–76 give a difficulty band for target 17.

## Build order and acceptance

### Day 1 — Freeze the current expedition and establish the baseline

**Engine and tests.** Start from commit `86b4c1e`. Capture v1 JSON fixtures before editing `game.js`. Include encounter, result with pre-roll Focus spent and a surge, both sides of a crossing, win, hull loss and failed final warning. Run the seven existing tests. Preserve the legacy skill counts, target 14 finale, two-surge signal die, original text and Focus toggle in both desktop and headset views.

**Done when** fixtures restore to the same canonical state and can finish under v1. Record solver assumptions, the early-wreck condition and both policy definitions. Check the v1 analytical model against the production resolver on fixed dice sequences and small exhaustive pools. Keep the v1 state shape and log fields identical. Keep analysis code out of the shipped HTML.

### Day 2 — Resolve the roll and the ferry consequence

**Transitions.** Keep `create(specialty, version = 1)` compatible with existing callers. The new launcher explicitly passes 2. Dispatch `restore` by schema version. Only v1 accepts `resolve(state, choiceId, focus, rng)`. V2 accepts `roll(state, choiceId, rng)` only in encounter and `rescue(state, spend, rng)` only in rescue. A base hit or zero-Focus miss commits one result. Otherwise set `phase = "rescue"` and `pending = {choiceId, dice, surges}`. Set `last` to null while pending. Set `pending` to null in all other v2 phases. Entering rescue spends nothing, changes no supplies/hull, grants no ferry effect and appends no log entry. Accept uses zero random draws. Spend records its bonus faces once, deducts one Focus, and chooses hit/miss from the final total. Use the existing result → advance → encounter/crossing/debrief flow.

**One end-to-end fixture.** A Rigger chooses Pilot at the ferry. Script base faces 4 and 5 against 11. Reload on “2 short.” Spending one Focus and rolling 2 ties the target, earns the sketch and leaves the Rigger finale at 16. From the identical pending save, accepting the miss cracks the collar and leaves the Rigger finale at 17. Assert one ferry log entry in each branch. The branch comparison should also be intelligible to a player who never reads the log.

**Engine and content.** In `game.js`, add a pure v2-only `preview(state, choiceId)` used by the v2 UI and roll resolver. Use v2-only encounter overrides keyed by stable scene ID and choice ID. Read the encounter ID through the canonical entry’s sector/node coordinates. V1 keeps its current pool/target path including its UI Focus toggle. Return `baseTarget` before any ferry adjustment (17 at the finale and 13/12/10 for Pilot/Rigger/Listener at the iris), `target` after that adjustment, pool, applicable reason and short pass/miss stakes. Derive the ferry outcome and workshop repair from committed log entries keyed by encounter and choice. Keep base scene definitions immutable. Evaluate the table above only for the v2 ruleset. A training upgrade changes dice, never the ferry record.

**Done when** each row produces the stated targets in separate fixture histories. Test repaired and unrepaired collar, missed repair, unrelated choices, earned benefit surviving a missed iris, and normal targets on two unaffected finale options. Check pre-roll target equals the target actually resolved and shown in the log. Bring all three passengers aboard in every branch.

**Balance harness.** At implementation, place both analysis scripts in tracked `tools/balance/`. Integration tests must compare every modeled ferry history and iris/finale choice with engine `preview` using equivalent settled histories. Cross-check distribution and spend decisions against actual `roll`/`rescue` on enumerated small pools and scripted outcomes before wiring the UI. Include this check in the existing test command. Keep the browser runtime dependency-free.

### Day 3 — Resume exactly where the player stopped

**Persistence.** Serialize each committed v2 log entry in v1’s full display shape plus `baseTarget`, `reason`, `decision` and `bonus`. Of those entry fields, only `choiceId`, `dice`, `surges`, `decision` and `bonus` are raw inputs to replay. The existing `target` field holds the effective target. `none` requires a base hit or zero Focus. `accept` and `spend` require a base miss and available Focus. `bonus` is empty except on spend, when it holds 1–3 faces. Every nonfinal bonus face must be 6, and a final 6 requires reaching the cap. The same cap applies independently to signal rerolls.

**Replay.** Rebuild `last.focusSpent`, total, base/effective targets, reason and costs. Replay each committed choice via `roll` and, when required, `rescue`, checking exact base and bonus face consumption independently. After committed entries and required advances/training, replay `pending` and require a base miss with at least one Focus remaining at that point in the saved sector/node. Rebuild all targets, copy, resources and effects from validated history. Reject an illegal decision, invalid face, early/extra surge or impossible phase. Reconstruct any supplied derived fields, following v1’s existing canonicalization contract. Bound the history at nine committed entries, two trained skills and one pending check. A persisted pending rescue must resume with identical base faces and no live RNG. Canonical `last` is null during rescue. The save never needs `last` as raw input.

**Save slots.** Use `fallow-signal.campaign.v2` alongside the existing `.campaign.v1` and `.sound.v1` keys. `persist` writes by `state.version`. A key accepts only its matching schema version. The `crew-*` launcher calls `create(id, 2)`. Load v2 first. If absent, resume valid v1 on its own key. If v2 exists but is invalid, keep the valid v1 record parked, preserve the v2 bytes and show the existing-style save notice with an explicit new-expedition action. Only selecting a specialty for a new run replaces a record.

**Other tabs.** New-build tabs listen to changes for both campaign keys and clear events, reread in that same priority order and switch to valid v2 when it first appears. An invalid incoming record leaves the current in-memory run available and marks a save conflict in the footer. Suppress `persist` writes to that key until explicit replacement or a valid external update. Ignore notifications if the active canonical record is identical. If both campaign keys are cleared externally, clear the active run and return to the launch screen. A legacy tab can only write v1. On quota or storage denial, play in memory and show save status.

**Done when** pending, accepted and spent rescues round-trip in every applicable phase. Cover exact-target success, bonus 1, multiple sixes, overspend, a failed final rescue, an otherwise lethal miss and an immediate second activation. Verify these transitions at the engine boundary on day 3. Run browser storage cases after wiring the rescue controls on day 4.

### Day 4 — Bring desktop, phone and seated VR through the same turn

**Presentation.** Use the same preview and result data in `app.js` functions `actionPhase`, `deck`, `cockpitView`, `dispatch`, `resultPhase`, `logPage`, `guidePage` and `announceTurn`. Add a rescue-specific document title and cockpit title so the headset resets pagination. Explicitly announce the rescue shortfall and remaining charges in `announceTurn`. Teach v1 pre-roll and v2 post-roll Focus by active version, defaulting the Guide to v2 before launch. Distinguish ordinary dice, signal surges and Focus dice. Include the separately labelled rescue faces in DOM dice, cockpit total and log. Write original instructions in `README.md` and the Guide.

**Phone and cockpit.** Render a short status strip immediately above v2 encounter approach cards in DOM order. In `styles.css`, show it at ≤740px, hide the duplicate `.side-stack` telemetry only when its inline replacement is present and preserve the route trace. Keep stakes, target and relevant cause readable before the roll. A rescue can read “Rolled 10 of 12. Two short. One Focus left.” Show final dice and consequence once on settlement. Keep the VR action labels short and move longer explanations into its existing body panel.

**Done when** a keyboard-only player can reach both rescue actions, hear a correct status announcement and finish a crossing. At 360×640, 390×844 and either side of 740px, verify no horizontal scrolling, ≥44×44 CSS pixels for approach, Spend, Accept, advance and training controls, and ≥12px for target/status labels including `.action-info em`. In a real canvas at 1536×1024 verify hit regions for all three approach cards on page one even with the longest applicable reason. Count two reachable rescue actions.

**Browser acceptance.** Run the browser checks through the local server and a browser driver or manually. Test refresh while pending, two current tabs, denied storage and unchanged sound settings. In a second same-origin page, perform the write the shipped v1 tab makes to `.campaign.v1`. Confirm the real storage event cannot change v2 bytes or display. Position the rescue buttons away from the just-activated approach, direct keyboard focus to the rescue heading and ignore held-key repeats. Double-click the approach and hold Enter through the phase change. Both must leave the rescue decision pending for an intentional activation. Keep the production server allowlist intact.

**Headset acceptance.** For XR layout, exercise `FallowVR.enter(adapter)` with a browser driver injecting simulated XR objects before page load, genuine canvas metrics, and captured drawing/hit actions. Keep test hooks outside the production browser API. Exercise controller selection, gaze, exit/re-enter mid-rescue, same-position dwell and session abort. A synthetic headset verifies interactions. A physical controller run and a gaze-only run are required to sign off on lens readability and comfort. Use a tethered PC headset with the candidate on localhost, or serve the candidate to a standalone headset over trusted HTTPS.

### Day 5 — Decide what deserves release

**Lead and QA.** Re-run the exact model against the implemented rules. Reproduce v1 at its shipped target 14. At a common target of 17 compare reactive Focus alone, ferry → iris only, and ferry → iris + final reward. Gate the shipping configuration at target 17 and discount 1. Treat alternate target/discount sweeps as diagnostic. Record wins by specialty, locked vs adaptive wins and forced-approach values with their near-ties. Compare the numerical pairings above to within 0.1 percentage point. If a pairing differs by more than the tolerance, trace the first divergent rule or transition and rerun both paths before release. During playtests, count rescue prompts and note whether the skiff wrecked or the final warning failed.

**Reproduction.** Run the three commands below from the project root to compare the original expedition, the iris-only change and the full ferry payoff. The last command varies the final discount. [Original model](tools/balance/baseline-model.cjs) · [Ferry model](tools/balance/candidate-model.cjs)

```sh
node tools/balance/baseline-model.cjs
node tools/balance/candidate-model.cjs
node tools/balance/candidate-model.cjs --ferry 17
```

**Human check.** Have three first-time players use two contrasting saves generated through scripted engine calls. Counterbalance which history each player sees first. Before they roll, at least two of three should explain which earlier event changed the target and identify the cost of trying Focus. Record where they looked and any assistance. If they miss the cause, revise the card text or its placement and retest. If they understand but all describe an identical second run, keep the clearer UI and prioritize a second state-sensitive choice next. Avoid inferring long-term replayability from win rate.

**Release gate.** Run the game and VR suites, an offline desktop file run with networking disabled, browser restore checks and simulated VR. For offline seated play, load the candidate and assets on a secure origin, disconnect the network, enter VR, settle a rescue and finish the expedition. Have Neon or Opus review the actual design/code changes via CLI. Have Sonnet 5.5 QA the complete implementation diff before publication, then verify findings against the source. Record model, commit, checks, remaining hardware limits and lead decision. If a required reviewer is unavailable, keep the candidate pending publication.

## What waits

- **Buoy recorder and station forecast chain.** Revisit if ferry causality is clear and repeat players still choose a fixed route. Reuse the existing weather evidence and make two later approaches preferable in different reachable states.
- **Hull strain, special-one penalties, uncapped surges and skill pips.** Test individually only if balance data or observed play points to a problem each addresses. Raising the surge cap alone cannot flip a pass/fail at today’s target 14.
- **A larger map, new 3D assets and physical dice throws.** They add production and headset QA work without addressing the present decision problem.

## Plan review

Claude Opus 5.5 (High) reviewed four successive drafts through the Antigravity CLI. It independently reproduced the baseline and candidate tables. The lead accepted the cross-specialty payoff, separate save keys, engine-first build order and explicit replay schema. Player comprehension and headset comfort remain implementation checks. The existing seven tests pass on the shipped commit.
