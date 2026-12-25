# Far Weather Atlas

A solo science-fiction dice game. Fly a salvage skiff across the Cinder Reach to find a silent weather station and relay its storm warning. The campaign has three sectors, nine encounters, and three ways to deliver the warning.

## Play

**[Play Far Weather Atlas in your browser](https://jbrick2070.github.io/Far-Weather-Atlas/).** Select **Launch expedition**, then choose Pilot, Rigger, or Listener. Mouse, touch, and keyboard controls work throughout the console.

For offline play, download and extract the repository, then open **index.html** in a modern desktop browser. All game code, illustrations, and audio run locally.

Select **Music** in the header or the seated cockpit to hear *Three-Note Phrase* in the Salt Verge and *The Relay Answers* (Take 2) in the Choir Belt. Each sector recording plays once per visit. When your final warning gets through, *A Familiar Voice* begins on the winning roll and continues into the debrief. You can pause and resume the music independently of the console sound effects.

The MIT license applies to the game code. The recordings are included for playback with Far Weather Atlas.

For a stable local address and headset support, run the following from the repository with Node.js 18 or newer.

```sh
npm start
```

Open [the local game](http://127.0.0.1:4173/). You can choose another port with `npm start -- --port 8080`. The hosted link, local file, and each local port have separate saves. No dependency installation is needed.

When you play from a server, the line at the foot of the page tells you once every picture and recording is loaded. That tab then plays on without the server. A reload needs it again.

## Playing a turn

- Each approach names the tested skill, its target, and the risk. Select an approach to roll immediately. Your specialty begins with three dice and the other two skills begin with two.
- Add the six-sided dice and meet or beat the target. A six on the first die earns a bonus roll. Another six on that bonus roll earns one more.
- On a miss, the console shows how far short you rolled and the chance that one Focus covers it. Choose **Spend 1 Focus** to add a die, or **Accept miss** to save the charge. Each six on the Focus die adds another roll, up to two extra rolls. You can spend once per check. Train one skill and regain one Focus at each sector crossing, up to two charges. Each training choice shows your chance at the final check before and after the new die.
- At the ferry, all three hands make it aboard. How you bring them across can earn you a station sketch, a hand at the receiver or a crew who knows your lamp signals. At the station, the affected approach shows how that help changes its target.
- Hull keeps the skiff flying. When supplies cannot cover a loss, the shortfall damages the hull. Reach the station and pass the final check to warn the shelters.
- The game saves after each roll, Focus decision, advance and training choice. If you leave with a miss pending, the same dice will be waiting when you return. Reopen the same address in the same browser to resume. The flight log records each check in the current expedition: the dice, the Focus decision, the reason for the target and what you carried forward. Choosing a specialty for another run starts a new record.

An expedition begun in the original release resumes with its original targets and **Use focus** toggle. The field guide follows the rules for the active expedition.

## Seated VR

Open the playable HTTPS link in your headset browser and select **Enter VR**. A wired or wireless PC headset can also use the local game in a WebXR-capable desktop browser.

Stay seated. Aim a controller ray at the cockpit panel and press select. With no input controller, look at the **Roll** key on the buoy's console or at a highlighted action label until its dwell indicator fills. Look away after a selection to start a new one. Once the game has seen a hand or a pinch, holding your gaze no longer selects, until you reload the page. **Guide** and **Log** open the flight rules and your recorded checks. **Exit VR** returns to the desktop console at the same point in the expedition.

During current-rules checks, the large roll gauge on the right shows the total and target. The needle reaches the center mark when the roll meets the target.

A successful Pilot recovery at the Silent Buoy takes the pouch off its hook. Each way of delivering the final warning leaves a different mark outside the cockpit.

## Tests

```sh
npm test
```

The tests cover original saves, ferry outcomes, pending and settled Focus decisions, dice, resource loss, training, campaign endings and recovery when a headset session closes during startup.

The tests need Node.js 22 or newer. The browser suites also need Python 3.10 or newer, Playwright and a Chromium browser.

```sh
python -m pip install -r test/requirements.txt
python -m playwright install chromium
npm run test:browser
npm run test:release
```

`test:browser` plays the offline campaign with a mouse, touch, the keyboard, two tabs and simulated headset input. On a computer with 12 or more logical processors it runs several groups at once, and `-- --jobs 1` runs them one by one. List the groups with `-- --list`, choose some with `-- --only gaze tab-race`, or save both-eye renders with `-- --capture-dir <folder>`. To use an installed browser, add `-- --browser <path>`.

`test:release` exports the current commit and tests that copy. It runs both suites, compares the server's file list with the files the game uses, downloads each one, then stops the server and finishes a campaign in simulated VR.

## Development

The [implementation report](docs/review/IMPLEMENTATION-REPORT.md) covers the current build: what changed, what was measured and what still needs a headset or a player. It follows the [repository review](docs/review/README.md), [repair sprint](docs/review/REPAIRS.md) and [feature sprint](docs/review/FEATURES.md). The earlier ferry and cockpit plans are design records.

| Path | Purpose |
| --- | --- |
| `game.js` | Rules, exact odds and save replay, with no page code |
| `flight-record.js` | The guide, log entries and odds in words, shared by the page and the headset |
| `save-slots.js` | Saves, damaged copies and decisions shared between tabs |
| `app.js`, `vr.js` | The page and the seated cockpit |
| `tools/balance` | Independent dice and campaign models. `experiments.cjs` and `training.cjs` there measure rules that the game does not have |
| `docs/review/TRAINING.md` | Why training your starting skill always wins, and a storm forecast that could change that |
| `prototypes` | Playtest copies with an experimental rule and their own saves. `node tools/playtest/serve.cjs` starts them. The game never loads them |
| `docs/review/PLAYTEST.md` | Tests for real players, with fixed flights and the playtest copies. Nobody has run them yet |
| `docs/review/HEADSET.md` | A checklist for a session on a real headset. Nobody has run it yet |
