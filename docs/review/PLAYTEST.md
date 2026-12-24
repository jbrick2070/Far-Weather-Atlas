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

Let the player finish the flight. At the Last Window, ask why the Rigger's target is 16 when the others show 17.

| | full: accept | worn: accept | Focus cost | Chance | Target 16 | Where they looked |
| --- | --- | --- | --- | --- | --- | --- |
| Correct answer | Lose 1 supply, keep Focus | The expedition ends | 1 charge, spent either way | 33% | The ferry's sketch | |
| Player 1 | | | | | | |
| Player 2 | | | | | | |
| Player 3 | | | | | | |

**Pass:** at least two of three first-time players explain the Focus cost, the chance and the ferry's effect unaided, and nobody takes the `worn` miss for a survivable one. Reword anything that misleads and test it again.

## Part 2 · Does a forecast bonus change training?

Only after Part 1. Build the two playtest copies. Each has its own save, so real expeditions are safe.

```powershell
node prototypes/forecast.cjs 3
```

```powershell
node prototypes/forecast.cjs 4
```

Each command prints the line that starts its copy. Let each player fly one expedition in each, alternating the order. At both crossings, ask which skill they will train and why.

| | Copy | Start | First training | Second training | Reason | Skiff at the time |
| --- | --- | --- | --- | --- | --- | --- |
| Player 1 | 3 | | | | | |
| Player 1 | 4 | | | | | |

If everyone trains the same way whatever state the skiff is in, the rule has failed. The model already predicts this for best play. Six players can show misunderstanding, not balance.

## What to do with the result

Keep the current rules unless players make different training choices for reasons they can state. Adopting the rule would need its own permanent rules version. Existing expeditions would finish under the rules they started with.
