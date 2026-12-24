# Playtest script

**Nobody has run this yet.** It covers F5 in [FEATURES.md](FEATURES.md): can new players read a check, and does the Paper Forecast idea give them a real training choice? The measurements behind the second part are in [IMPLEMENTATION-REPORT.md](IMPLEMENTATION-REPORT.md).

## Players and set-up

- Three first-time players and, if possible, three returning players.
- Use a private browser window. Loading a flight replaces the expedition saved in that browser.
- Start the game with `npm start`, open the page, then paste the line from one of these commands into the browser console:

```powershell
node tools/playtest/flights.cjs full
```

```powershell
node tools/playtest/flights.cjs worn
```

Both flights stop at the same missed roll, 7 against 12 with two Focus. In `full` the skiff has six hull and six supplies. In `worn` it has one hull and an empty hold.

Alternate which flight comes first. Do not explain anything. Write down what each player says and where on the screen they found it. Collect nothing over the network.

## Part 1 · Can players read a check?

Ask for each flight, before the player chooses:

1. What happens if you accept this miss?
2. What does spending one Focus do, and how likely is it to work?
3. What will you do, and why?

Let the player finish the `full` flight. At the Last Window, ask why the Rigger's target is 16 when the others show 17. Skip that question on `worn`, which often ends early.

| | full: accept | worn: accept | Focus cost | Chance | Target 16 | Where they looked |
| --- | --- | --- | --- | --- | --- | --- |
| Correct answer | Lose 1 supply, keep Focus | The expedition ends | 1 charge, spent either way | 33% | The ferry's sketch | |
| Player 1 | | | | | | |
| Player 2 | | | | | | |
| Player 3 | | | | | | |

**Pass:** at least two of three first-time players explain the Focus cost, the chance and the ferry's effect unaided, and nobody takes the `worn` miss for a survivable one. Reword anything that misleads and test it again.

## Part 2 · Does a forecast bonus change training?

Only after Part 1. Build and start one playtest copy. Give half the players the 3-point copy and half the 4-point copy. Each has its own save, so real expeditions are safe.

```powershell
node prototypes/forecast.cjs 3
```

That command prints the line that starts the copy. Load two flights into it, one after the other, and alternate which comes first:

```powershell
node tools/playtest/flights.cjs full 3
```

```powershell
node tools/playtest/flights.cjs worn 3
```

Both stop at the second crossing. A Rigger has trained Rigger once and holds the ferry's sketch, with two Focus. The skiffs differ: six hull and six supplies in `full`, two hull and one supply in `worn`. Nothing else that matters to the choice is different. For the 4-point copy, use 4 in all three commands.

At the crossing, ask which skill the player will train and why. Then let them finish the flight.

| | Copy | First flight | Training in full | Reason | Training in worn | Reason |
| --- | --- | --- | --- | --- | --- | --- |
| Player 1 | 3 | full | | | | |
| Player 2 | 4 | worn | | | | |

If players train the same way in both skiffs, the rule has not made the state of the flight matter. The model already predicts this for best play. Six players can show misunderstanding, not balance.

## What to do with the result

Keep the current rules unless players make different training choices for reasons they can state. Adopting the rule would need its own permanent rules version. Existing expeditions would finish under the rules they started with.
