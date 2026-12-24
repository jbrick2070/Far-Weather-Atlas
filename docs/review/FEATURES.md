# Sprint 2 · Explain the risk and give training a second path

[Audit and tests](README.md) · [Repair prerequisites](REPAIRS.md)

**Player goal** — I can tell what spending Focus buys, see how the ferry changed my route, and understand why I might train a second skill.

**Delivery decision** — Ship the guide, flight record and optional odds together after the repair sprint. Test a forecast rule in the balance tools only. The rule needs playtesting before it belongs in a new campaign. Leave all existing save formats, encounter order and art intact.

## Why these features

The exact model maximizes the chance of delivering the final warning. It allows an optimal Focus decision after each observed miss. Rates below describe a policy, not measured player performance.

| Starting role | Best decisions | Always choose and train starting role | Only training restricted to starting role | Must train two different skills |
| --- | ---: | ---: | ---: | ---: |
| Pilot | 89.74% | 86.24% | 89.74% | 70.18% |
| Rigger | 88.86% | 86.46% | 88.86% | 68.58% |
| Listener | 89.74% | 86.46% | 89.74% | 70.18% |

A player who adapts approaches can keep both training points in the starting skill and match the optimum. With one Focus available for a miss, five dice against 17 pass **86.46%** of the time. Four against the discounted 16 pass **72.17%**. A discount can be worthwhile, but it cannot offset that die here.

For each encounter, the review forced one approach at a time and optimized all remaining choices. Across the three starts, the difference between the best and worst forced approach was 2.40–3.28 percentage points at the ferry and 18.69–21.16 at the finale. Each of the other seven stops had a spread below 0.007 points. A damaged skiff can still face a life-or-death choice at any particular stop. This measurement describes the effect on wins from the start.

The [Paper Forecast](../../game.js#L160-L191) is the clearest opportunity. At three or more hull, even the largest forecast miss cannot wreck the skiff. The final check consumes neither hull nor supplies. An extra plate or cell at that point never helps deliver the warning. Focus, however, still matters.

## Five working days for one developer

Begin after R1–R5, with v1 fixtures and pending, settled and terminal v2 snapshots available. Estimates include tests. Playtester and headset availability are separate.

| Order | Owner | Time | Prerequisite | Output |
| --- | --- | ---: | --- | --- |
| F1 | UI and XR | 1.25 d | Stable input and replay | One set of rules and flight facts for both displays |
| F2 | Engine | 0.75 d | Baseline odds tests | Exact, read-only probabilities |
| F3 | UI and XR | 1 d | F1, F2 | Focus chances and crossing previews |
| F4 | Design and analysis | 1 d | Baseline model, independent of F1–F3 | Repeatable training experiment and decision report |
| F5 | Lead and QA | 1 d | F1–F4 | Offline regression, observed decisions and ship decision |

If time slips, keep F1 and the rescue part of F3. Defer expanded training odds first. F4 never changes a live save.

### F1 · A flight record that explains what happened

Create shared, read-only guide sections and log facts in [app.js](../../app.js#L371-L396) for [both presentations](../../app.js#L536-L549). Keep HTML and canvas layout separate. Show the pending roll first, then newest settled checks. Make full details reachable from the headset without displacing the current rescue choice.

- Teach crossing training separately from Focus. Explain the two-charge cap, one-charge refill, spending once after a miss, and the ferry's effect. Preserve v1's pre-roll option and target 14.
- For a Rigger using Pilot at the ferry, show the recorded 4 + 5 against 11, then Focus +2, pass, one charge spent and the sketch earned. At the final mast, show the sketch and 17 → 16. The Accept branch shows the cracked collar and no final discount.
- Pass when both displays agree on dice sources, decision, effective target, cause and resource deltas after reload. An open guide or log must consume zero RNG and perform zero campaign writes. Check keyboard return, gaze, both controller pages and the full nine-entry record.

### F2 · Exact odds without rolling

Add a pure calculation beside [the capped surge rules](../../game.js#L318-L334). The first die can add two faces on successive sixes. Other pool dice are ordinary. Focus uses a fresh capped chain. Derive odds from the current preview or pending shortfall, never from simulated live rolls. Keep [the independent distribution](../../tools/balance/dice.cjs) as an oracle outside the browser.

| Shortfall | 1 | 4 | 6 | 7 | 12 | 13 | 15 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chance one Focus rescues it | 100% | 50% | 16.67% | 16.67% | 2.78% | 2.78% | 1.85% |

Pass when the 216 equally likely three-face sequences reproduce every margin 1–15, ignoring unused faces. Compare pools 2–5 at all effective targets against the oracle within 1e-10. Include 3 dice against 11 at 52.47% before Focus. A save, a refresh and a display switch must preserve the same values. No analysis imports, runtime dependencies, extra state fields or random draws.

### F3 · Put the number at the decision

- On the rescue screen show, for example, **4 short · 50% chance with 1 Focus**. Give the real Accept cost and keep a terminal warning prominent. At one short, state that spending guarantees this check. Never equate passing a check with winning the expedition.
- In the training preview let the player inspect the chance before and after the proposed die, using today's log and the displayed target. Label the figure **before Focus**. Crossing one forecasts only the proposed upgrade. Leave uncertain future training or repairs open. Mention the pending refill when the player is about to cross and has full Focus.
- Test 360×640, 390×844, keyboard and screen-reader announcements, both XR panel sizes and reduced motion. Use numbers and text, preserve passive gaze over explanations, keep both decisions reachable and never hide a lethal warning for space. Include no-Focus, one-short, six-short and final-miss fixtures.

### F4 · Test a second use for the Paper Forecast

**Hypothesis** — A successful forecast using one trained skill can prepare a different trained skill to send the warning. This gives a player a reason to split training and a reason to consider spending Focus on the forecast.

**Example** — Start Pilot, train Pilot and Listener, then read the pressure marks with Listener. A success lets the crew time the Pilot flyover. With a three-point benefit the Pilot target moves from 17 to 14, or from 16 to 13 with the ferry lamps. A miss leaves the normal target. A Pilot forecast cannot grant Pilot the benefit. The other two final approaches remain available.

**First experiment** — I varied the [campaign solver](../../tools/balance/candidate-model.cjs#L40-L80) in memory only. The table gives the optimal win rate conditional on choosing two different upgrades. The existing one-point ferry discount still applies.

| Forecast benefit | Pilot | Rigger | Listener |
| --- | ---: | ---: | ---: |
| 0 | 70.18% | 68.58% | 70.18% |
| 1 | 75.93% | 74.99% | 76.47% |
| 2 | 80.94% | 80.64% | 81.94% |
| 3 | 85.01% | 85.31% | 86.39% |
| 4 | 88.12% | 88.91% | 89.78% |

At three points the old optimal policy still wins and the split route comes within five points for all roles. At four points optimal adaptive wins are 89.74%, 88.91% and 89.78%. The four-point version deserves a comparison because it nearly closes the gap. The risk is replacing one automatic choice with another. These are proposed variants, with no production replay or player validation yet.

**Implementation for analysis** — Add diagnostic flags to the solver with defaults unchanged. At the training loop, restrict only the upgrades for the specialize and split policies. For split, disallow any skill already above its initial pool. Keep `locked` separate because it also restricts approaches. On a successful ledger check, carry its skill to the next turn only when its pool exceeds the starting pool for that skill. Include the carried skill in the memoization key. At broadcast subtract the tested benefit after the ferry modifier only if a different trained skill uses it. Keep all other transitions identical. Report results by start, forced approach and training policy.

**Pass to playtest** — Reproduce the table within 0.01 percentage point, including a zero-benefit control. Keep optimal wins in the earlier plan's 78–90% range and the three starts within two points. Require a split gap under five points for each start and two reachable histories where preferred training differs by a measurable margin. Inspect the choices behind numerical ties. If no variant passes, report why and retain v2. Never retune difficulty solely to hit a metric.

### F5 · Test comprehension and decide

Use three first-time players and, if available, three returning players. Alternate the order of two fixed histories. Let each participant compare a full-hull forecast with a one-hull, empty-hold forecast. Ask what happens on Accept, what one Focus changes and why the final target changed. Do not coach or collect network telemetry.

- **UI acceptance** — At least two of three first-time players can explain the Focus cost, the displayed chance and the ferry's effect unaided. No player should mistake a lethal miss for a survivable one. Record where each answer came from, then retest any misleading copy.
- **Design decision** — Show the three- and four-point forecast options as separate paper examples after testing v2. Record which skill players would train and why. If everyone takes one route regardless of state, revisit the rule. A small sample tests understanding only.
- **Release checks** — Repeat [the offline and headset checks](REPAIRS.md#exit-decision) for F1–F3. If a rules change earns implementation later, freeze both existing rule versions, give new runs their own versioned replay contract and derive the assist from validated history. Test every skill pair, miss, accepted or spent rescue and reload. Never reinterpret existing dice under a new target.

## Later candidates

1. **Offline readiness and recovery** · 1 day after R5/R6. Show when this loaded session has finished fetching the local media, indicate any unavailable optional item and offer explicit retry. Do not promise an offline reload. Verify disconnection after load and a failed optional fetch.
2. **A consequential supply choice** · 1 day of modeling after F4. Compare spending two supplies to repair one hull at a crossing against carrying the buffer forward. Keep this separate from the forecast experiment. Reject the rule if spending is automatic or crowds out training.
3. **Replay variants** · Defer until players ask for a different route after the training experiment. Avoid stacking new difficulty modes, maps, currencies and equipment in the same release. Reuse current art, original setting and offline controls.
