# Making training a real choice

**24 December 2026 · Nothing here is in the game**

Training your starting skill is always the best choice today. I measured ten new rules outside the game. The one to try first is **a storm forecast**: it makes the right training depend on the flight. It is still easy to master. A player who learns one sentence plays it almost perfectly.

Two playtest copies now have the storm, one of them with crew help. Virtual players have flown both. No person has.

## Why training is on autopilot

- **Only the last roll decides a flight.** With perfect play the skiff reaches The Last Window more than 99.999% of the time. Which approach you take matters at two stops: The Last Window (19 to 21 points of win chance) and the ferry, A Door in the Dark (2 to 3). At the other seven it is worth 0.01 at most.
- **The last roll tests one skill, and you pick it.** One more die is worth about 3.5 on the total. Nothing that happens on the way moves a target by that much, so the flight never gives you a reason to change plans.

## What other games suggest

- Sid Meier calls a decision interesting when it is [a trade-off, depends on the situation and lasts](https://www.gamedeveloper.com/design/gdc-2012-sid-meier-on-how-to-see-games-as-sets-of-interesting-decisions). If players always pick the same option, it is not one.
- Chance [before a decision](https://www.skeletoncodemachine.com/p/input-output-randomness-part-2) gives players something to answer. Chance after it only gives them a result. This game has almost none of the first kind.
- A risk needs [visible odds, a worthwhile reward and a real chance of success](https://islaythedragon.com/guides/a-guide-to-pressing-your-luck).

## The storm forecast

1. **At the first crossing** you see where the storm is heading: 60% for one relay, 40% for another. The third is clear.
2. **At the second crossing** it arrives. The relay that it hits needs 24 at The Last Window. The other two need 16.
3. **Ferry help** takes 2 off the final target instead of 1.

You choose your first lesson while the storm is uncertain, and your second when you know. It also fits the story. The Pressure Line, just before the second crossing, already says that the storm has overtaken its own forecast.

A Pilot whose ferry crew can help with the mast faces a different question in each storm:

| Storm: 60% / 40% / clear | Train Pilot | Train Rigger | Train Listener |
| --- | ---: | ---: | ---: |
| Pilot / Rigger / Listener | 72 | **80** | 72 |
| Pilot / Listener / Rigger | 72 | **86** | 72 |
| Rigger / Pilot / Listener | **79** | 78 | 72 |
| Listener / Pilot / Rigger | 79 | **86** | 72 |
| Rigger / Listener / Pilot | **91** | 78 | 72 |
| Listener / Rigger / Pilot | **91** | 80 | 72 |

Win chance in percent with perfect play afterwards. In the first row the clear relay is not the best lesson. The ferry's help is worth the risk, because the second lesson can still change course.

## Results

I set marks 1 to 5 before measuring anything. I added mark 6 after the first results, to catch a rule that only swaps one autopilot for another. I then added stronger rules of thumb, the strongest from the outside review. No rule passes mark 6 against them.

1. Best play wins 78 to 90%, with the three starts within 2 points.
2. Training that reads the flight beats the best plan fixed at launch by 2 points.
3. At the crossings, the starting skill clearly leads at most two times in three, and another skill at least one time in five.
4. Always training the starting skill costs at most 10 points.
5. A plain player, who takes the best chance on the screen, gains at least 1 point from reading the flight.
6. Best play beats each of seven simple rules of thumb by 1 point.

| Rule | Best play wins | Reading the flight adds | Best rule of thumb loses | Marks failed |
| --- | --- | --- | --- | --- |
| Current rules | 88.9 to 89.7 | 0 | 0 | 2, 3, 5, 6 |
| Whoever reads the Paper Forecast cannot send | 84.1 to 86.5 | 0 | 0 | 1, 2, 3, 5, 6 |
| Relays lean on hull, supplies or Focus | 94.9 to 95.9 | 0 | 0 | 1, 2, 3, 5, 6 |
| Each miss brings the storm closer | 89.1 to 91.7 | 0 | 0 | 1, 2, 3, 5, 6 |
| Crew help: a pass makes the other skills' relays easier | 88.2 to 89.1 | 0 | 0 | 2, 3, 5, 6 |
| Storm without a warning | 80.2 to 80.8 | 0.6 to 2.9 | 0 | 2, 6 |
| Storm named in full at the first crossing | 88.4 to 88.8 | 8.8 to 11.0 | 0 | 3, 4, 6 |
| **Storm forecast, 60 / 40 / clear** | **84.2 to 84.9** | **4.6 to 7.1** | **0** | **6** |
| Storm forecast, 60 / 30 / 10, ferry unchanged | 80.8 to 81.1 | 4.3 to 5.5 | 0 | 6 |
| Storm die, 3 / 2 / 1 faces of six | 82.3 to 83.0 | 2.7 to 5.1 | 0 | 6 |
| Storm forecast, 50 / 30 / 20, with crew help | 82.5 to 82.9 | 3.9 to 4.6 | 0.4 to 1.1 | 6 |
| The same with a final target of 18 | 87.4 to 87.7 | 4.5 to 5.2 | 0.2 to 0.8 | 6 |

The 60 / 40 forecast passes marks 1 to 5 at every nearby setting I tried: the storm at 7, 8 or 9, a final target of 15, 16 or 17, ferry help of 1, 2 or 3, and odds of 50 / 50 or 70 / 30. If the storm closes a relay completely, it fails mark 4 as well.

`node tools/balance/training.cjs` repeats this table in one to three minutes, and the tests check the one before it. For each rule, a second solver that steps the shipping engine gives the same win rates for best play within 1e-10. It does not check the plain player or the rules of thumb.

## The deeper version

The last two rows add crew help. A pass at the ferry, The Pressure Line or The Paper Forecast takes 2 off the final target for the other two skills, and this replaces the ferry's own discount. The storm adds 7 instead of 8. The final target is 19 in the first of these rows and 18 in the second, which is the one in the playtest copy.

- **What it adds:** the approach matters at The Pressure Line and The Paper Forecast too. With a final target of 18 it is worth 1 to 2 points at each. None of the seven rules of thumb plays it perfectly.
- **What it costs:** it is a second new rule to explain, and it is harsher on plain play. With a target of 18 a plain player wins 77 to 79%, against 86% today and 80 to 82% with the forecast alone.

I would test the simple forecast first. The virtual players below show that crew help needs another round of design before it is worth testing with people.

## The playtest copies

`node tools/playtest/serve.cjs` starts both. [prototypes/storm.cjs](../../prototypes/storm.cjs) makes them from the shipping files. Each copy has its own rules version and its own saves. A save keeps the forecast and the landing, so loading it never rolls the storm again.

I sent five kinds of virtual player through each copy, 20,000 flights for each starting skill. They use only what the screen shows. The ranges are for the three starts.

| Player | Simple forecast wins | With crew help |
| --- | --- | --- |
| Perfect play, exact | 84.2 to 84.9 | 87.4 to 87.7 |
| Trains the best chance on the screen, weighing the storm by its forecast | 80.3 to 81.6 | 76.6 to 79.0 |
| The same, but ignores the forecast until the storm lands | 78.3 to 80.1 | 76.6 to 79.0 |
| Trains the safer of the starting skill and the ones the ferry helped | 81.0 to 83.6 | 70.4 to 77.8 |
| Always trains the starting skill | 72.6 to 72.8 | 67.4 to 68.2 |
| Trains at random | 59.1 to 61.5 | 61.0 to 65.9 |

All but the first take the best chance at every check. A second program played 135 whole flights in each copy by reading the page in a browser. It weighed the storm by its forecast and won 81% in the simple copy and 76% with crew help.

The model and the flights showed three more things:

- **Crew help does not yet give most players a first choice.** If you take the best chance at every check, your starting skill is usually the best first lesson, whatever the forecast says. Another one wins more in 15% of first crossings for a Listener start, 0.4% for a Pilot start and none for a Rigger start. But always making it the first lesson costs less than 0.1 points on average. Gaining more from another one takes near-perfect play afterwards.
- **The simple copy does give them one.** With a likely storm over the Pilot's own relay, training Rigger first wins 77% and training Pilot 72%. With the Pilot's relay clear, Pilot wins 91% and Rigger 75%.
- **The screen cannot count the second lesson.** Its best chance, weighed by the forecast, favours the wrong first lesson in a third of flights in the simple copy. With perfect play afterwards that costs 7 to 10 points. My first version showed only the weighed number. The copies now show the clear and the stormed chance apart, so the player has to judge.

`node tools/playtest/virtual.cjs` repeats the table in about a minute, and `python test/storm_checks.py storm` repeats the flights on the page. `storm-crew` does the same for the other copy.

## What this does not show

- **Whether it is fun.** The numbers show that the best choice changes. Only players can show that they notice and enjoy it.
- **A deep choice.** This sentence comes within 0.001 points of perfect play with the simple forecast, if every check and Focus choice is perfect too: of your starting skill and the one the ferry has helped, train the safer; without ferry help, train the safest. After the second crossing, train whatever shows the best chance. A new player has to work that out, and has to read the storm and the ferry to use it. After that it is a habit.
- **A fair trap.** With perfect play nobody needs to roll against 24. That target only catches a player who ignored the storm or was unlucky at 40%. A playtest should ask how that feels.
- **The right difficulty.** With the simple forecast, best play wins about 4 to 6 points less than today. Always training the starting skill falls from about 89 to about 78 to 80 with perfect checks, and from about 86 to about 73 for a plain player.
- **The other seven stops.** With the simple forecast they still hardly matter.

## Outside review

Gemini 4 Neon reviewed the design and Claude Opus 5.5 the model, both through the CLI on a copy without names. Opus called it ready after small fixes. Neon called it not ready: it found the sentence above, and it would close the stormed relay instead of setting it to 24. Claude Sonnet 5.5 then checked the numbers and the code, and found rounding slips and claims that were too strong. I fixed the errors that they found and reran everything. The reviewers did not see those last fixes. I kept 24, because a closed relay costs a player who ignores the storm more than 14 points.

**The playtest copies.** Neon reviewed them on a copy without names and called them ready after its fixes. It asked for the clear and stormed chances apart, for crew help to be explained at the first crossing, and for a part 3 that tests one copy with all six players. It also showed that with crew help, a plain player in either flight of part 3 does better to train Pilot than Listener. I checked each point and made the changes. Neon has not seen them.

The CLI's credits ran out before Claude Sonnet 5.5 could check the complete diff. A separate Claude Sonnet 5.6 agent did it instead, on the version with Neon's changes, and called it ready for a first playtest. It ran the engine and the virtual players, but no browser checks, and it did not repeat the results table. I fixed its six minor points. Those fixes, and the guard that keeps the playtest tools away from the real game, were published without another Sonnet check.

**The published version.** Claude Sonnet 5.6 agents then reviewed the six commits from `7c9ed02` to `58ccd66` and found 13 problems. Two were important: building a copy could overwrite the game's own files, and one report command crashed. All 13 are fixed. The agents read the code, and some ran the engine and the solvers. None ran the test suites or a browser.

One more Sonnet 5.6 agent checked the fixes, with the same limits. It found no bug in them, but two weak tests and a second playtest rule that three players could not pass. I corrected these, and it checked the corrections, but not my last changes to the wording of this report. It also noted that the builder still writes into a folder that has no page. I left that. Neon and Opus have not seen the fixes.

## Before it could go in

It would need a third rules version, so that every existing expedition finishes under its own rules. The save would have to keep the forecast and the relay that was hit, and two tabs that drew different storms would have to ask which expedition to keep. The copies already do both. The final scene needs words for a relay under the storm. First come people: part 3 of [PLAYTEST.md](PLAYTEST.md).
