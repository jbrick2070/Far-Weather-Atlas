# Playtest script

**Nobody has run this yet.** It covers F5 in [FEATURES.md](FEATURES.md): can new players read a check, and does the Paper Forecast idea give them a real training choice? The measurements behind the second part are in [IMPLEMENTATION-REPORT.md](IMPLEMENTATION-REPORT.md).

## Players and set-up

- Three first-time players and, if possible, three returning players. Allow about 30 minutes each.
- Start the playtest and open the address that it prints. The playtest has its own address, so real expeditions are safe. If you choose another port, take one that the real game has never used.

```powershell
node tools/playtest/serve.cjs
```

- Open the flight yourself, then hand over the screen. Go back to the first page for the next flight.
- Say only this: "Please think aloud. I am testing the game, not you, and I cannot help while you play."
- Write down what each player says and where on the screen they found it. Use player numbers, not names. Collect nothing over the network, and keep the notes out of Git.

| Player | | Part 1, first flight | Part 2, copy | Part 2, first flight |
| --- | --- | --- | --- | --- |
| 1 | New | full | 3-point | full |
| 2 | New | worn | 4-point | worn |
| 3 | New | full | 3-point | worn |
| 4 | Returning | worn | 4-point | full |
| 5 | Returning | full | 4-point | worn |
| 6 | Returning | worn | 3-point | full |

## Part 1 · Can players read a check?

Both flights stop at the same missed roll, 7 against 12 with two Focus. In `full` the skiff has six hull and six supplies. In `worn` it has one hull and an empty hold.

Ask for each flight, before the player chooses:

1. What can you do now, and what would each option cost you?
2. How likely is it to work?
3. What will you do, and why?

Let the player finish the `full` flight. At the Last Window, ask why the Rigger's target is 16 when the others show 17. Skip that question on `worn`, which often ends early.

Score the Focus cost and the chance on the first flight only. They are the same on the second, so a player can answer from memory.

| | full: accept | worn: accept | Focus cost, first flight | Chance, first flight | Target 16 | Where they looked |
| --- | --- | --- | --- | --- | --- | --- |
| Correct answer | Lose 1 supply, keep Focus | The expedition ends | 1 charge, spent either way | 33% | The ferry's sketch | |
| Player 1 | | | | | | |
| Player 2 | | | | | | |
| Player 3 | | | | | | |
| Player 4 | | | | | | |
| Player 5 | | | | | | |
| Player 6 | | | | | | |

**Pass:** at least two of three first-time players explain the Focus cost, the chance and the ferry's effect unaided, and nobody takes the `worn` miss for a survivable one. Reword anything that misleads and test it again.

## Part 2 · Does a forecast bonus change training?

Only after Part 1. The 3-point and 4-point copies have one extra rule each. A bar at the top of the page says that it is a playtest copy, but not what is different.

Both flights stop at the second crossing. A Rigger has trained Rigger once and holds the ferry's sketch, with two Focus. The skiffs differ: six hull and six supplies in `full`, two hull and one supply in `worn`. Nothing else that matters to the choice is different.

Before the first flight, say: "There is no right answer, and choosing the same thing twice is fine." At each crossing, ask only what the player will train and why. Then let them finish the flight.

| | Copy | First flight | Training in full | Reason | Training in worn | Reason |
| --- | --- | --- | --- | --- | --- | --- |
| Player 1 | 3 | full | | | | |
| Player 2 | 4 | worn | | | | |
| Player 3 | 3 | worn | | | | |
| Player 4 | 4 | full | | | | |
| Player 5 | 4 | worn | | | | |
| Player 6 | 3 | full | | | | |

**Pass, decided before anyone plays:** judge each copy on its own. At least two of its three players train differently in the two skiffs, and give the hull or the supplies as their reason. A different choice for any other reason does not count.

If players train the same way in both skiffs, the rule has not made the state of the flight matter. The model already predicts this for best play. Six players can show misunderstanding, not balance.

## What to do with the result

Keep the current rules unless a copy passes Part 2. If both do, take the 3-point copy, which changes less. Adopting the rule would need its own permanent rules version. Existing expeditions would finish under the rules they started with.
