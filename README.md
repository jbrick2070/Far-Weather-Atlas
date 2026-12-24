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

## Playing a turn

- Each approach names the tested skill, its target, and the risk. Select an approach to roll immediately. Your specialty begins with three dice and the other two skills begin with two.
- Add the six-sided dice and meet or beat the target. A six on the first die earns a bonus roll. Another six on that bonus roll earns one more.
- On a miss, the console shows how far short you rolled. Choose **Spend 1 Focus** to add a die, or **Accept miss** to save the charge. Each six on the Focus die adds another roll, up to two extra rolls. You can spend once per check. Train one skill and regain one Focus at each sector crossing, up to two charges.
- At the ferry, all three hands make it aboard. How you bring them across can earn you a station sketch, a hand at the receiver or a crew who knows your lamp signals. At the station, the affected approach shows how that help changes its target.
- Hull keeps the skiff flying. When supplies cannot cover a loss, the shortfall damages the hull. Reach the station and pass the final check to warn the shelters.
- The game saves after each roll, Focus decision, advance and training choice. If you leave with a miss pending, the same dice will be waiting when you return. Reopen the same address in the same browser to resume. The flight log records the current expedition. Choosing a specialty for another run starts a new record.

An expedition begun in the original release resumes with its original targets and **Use focus** toggle. The field guide follows the rules for the active expedition.

## Seated VR

Open the playable HTTPS link in your headset browser and select **Enter VR**. A wired or wireless PC headset can also use the local game in a WebXR-capable desktop browser.

Stay seated. Aim a controller ray at the cockpit panel and press select. With no input controller, look at the **Roll** key on the buoy's console or at a highlighted action label until its dwell indicator fills. Look away after a selection to start a new one. **Guide** and **Log** open the flight rules and your recorded checks. **Exit VR** returns to the desktop console at the same point in the expedition.

During current-rules checks, the large roll gauge on the right shows the total and target. The needle reaches the center mark when the roll meets the target.

A successful Pilot recovery at the Silent Buoy takes the pouch off its hook. Each way of delivering the final warning leaves a different mark outside the cockpit.

## Tests

```sh
npm test
```

The tests cover original saves, ferry outcomes, pending and settled Focus decisions, dice, resource loss, training, campaign endings and recovery when a headset session closes during startup.

The browser suites need Python 3.10 or newer, Playwright and a Chromium browser.

```sh
python -m pip install -r test/requirements.txt
python -m playwright install chromium
npm run test:browser
npm run test:release
```

`test:browser` plays the offline campaign with a mouse, touch, the keyboard, two tabs and simulated headset input. Its groups run in separate processes. List them with `-- --list`, choose some with `-- --only gaze tab-race`, or save both-eye renders with `-- --capture-dir <folder>`. To use an installed browser, add `-- --browser <path>`.

`test:release` exports the current commit and tests that copy. It runs both suites, compares the server's file list with the files the game uses, downloads each one, then stops the server and finishes a campaign in simulated VR.

## Development

See the [repository review and test results](docs/review/README.md), [repair sprint](docs/review/REPAIRS.md) and [feature sprint](docs/review/FEATURES.md). The earlier ferry and cockpit plans are design records.
