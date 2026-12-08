# Far Weather Atlas

A solo science-fiction dice game. Fly a salvage skiff across the Cinder Reach to find a silent weather station and relay its storm warning. The campaign has three sectors, nine encounters, and three ways to deliver the warning.

## Play

**[Play Far Weather Atlas in your browser](https://jbrick2070.github.io/Far-Weather-Atlas/).** Select **Launch expedition**, then choose Pilot, Rigger, or Listener. Mouse, touch, and keyboard controls work throughout the console.

For offline play, download and extract the repository, then open **index.html** in a modern desktop browser. All game code, illustrations, and audio run locally.

For a stable local address and headset support, run the following from the repository with Node.js 18 or newer.

```sh
npm start
```

Open [the local game](http://127.0.0.1:4173/). You can choose another port with `npm start -- --port 8080`. The hosted link, local file, and each local port have separate saves. No dependency installation is needed.

## Playing a turn

- Each approach names the tested skill, its target, and the risk. Select an approach to roll immediately. Your specialty begins with three dice and the other two skills begin with two.
- Add the six-sided dice and meet or beat the target. A six on the first die earns a bonus roll. Another six on that bonus roll earns one more.
- Turn on **Use focus** before choosing an approach to add one die. At each sector crossing, train one skill and regain one focus charge, up to two.
- Hull keeps the skiff flying. When supplies cannot cover a loss, the shortfall damages the hull. Reach the station and pass the final check to warn the shelters.
- The game saves after each roll, advance, and training choice. Reopen the same address in the same browser to resume. The flight log records the current expedition. Choosing a specialty for another run replaces that record.

## Seated VR

Open the playable HTTPS link in your headset browser and select **Enter VR**. A wired or wireless PC headset can also use the local game in a WebXR-capable desktop browser.

Stay seated. Aim a controller ray at the cockpit panel and press select. With no input controller, look at a button until its dwell indicator fills. Use the page controls to read longer reports or see more choices. **Exit VR** returns to the desktop console at the same point in the expedition.

## Tests

```sh
npm test
```

The tests cover skill pools, bonus dice, focus, resource loss, training, save restoration, both loss paths, and recovery when a headset session closes during startup.
