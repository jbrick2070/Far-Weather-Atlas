# Headset checklist

**Nobody has run this yet.** Every VR check so far used a simulator. This list covers what a simulator cannot show: reading, comfort, real input and real interruptions. It takes about 30 minutes, seated.

Stop at once if you feel unwell, and write down where. That is a result too.

## Before you start

- Open https://jbrick2070.github.io/Far-Weather-Atlas/ in the headset's own browser, or in Chrome on a computer with the headset connected. To start without an old expedition, use a private window or **Restart expedition**.
- Wait until the foot of the page says "Everything is loaded. This tab also plays offline."
- Turn on sound and music on the page.
- Write down the headset, the browser and its version, the refresh rate, and the latest commit on `main`.

Mark each check **yes**, **no** or **skipped**. For a no, write what you did, what you saw and which screen was open.

## 1 · First look

| # | Do this | It should | Result |
| --- | --- | --- | --- |
| 1 | Select **Enter VR** | Open the cockpit in front of you at the height of your seat | |
| 2 | Launch, choose a specialty and read the first three choices without leaning | Every line is readable, including the small print on the cards | |
| 3 | Look at the buoy with both eyes, then with each eye alone | Show the same scene to each eye, with nothing doubled or missing | |
| 4 | Lean, then turn your head quickly | Hold still around you, without stutter. If your headset can show frame times, note them. One frame lasts 13.9 ms at 72 Hz and 11.1 ms at 90 Hz | |

## 2 · Controller

| # | Do this | It should | Result |
| --- | --- | --- | --- |
| 5 | Aim at **Roll** and press once | Roll once. The key you aim at lights up | |
| 6 | On a later choice, press twice as fast as you can | Roll once. The second press chooses nothing on the next screen | |
| 7 | When a roll misses and **Spend Focus?** appears, read both options | Show the chance and the cost clearly enough to decide | |
| 8 | Open **Guide** and **Log**, pick an entry, then return | Bring you back to the same decision | |

## 3 · Interruptions

| # | Do this | It should | Result |
| --- | --- | --- | --- |
| 9 | Recenter the view while you sit slightly turned | Put the console in front of you again and select nothing | |
| 10 | Open the headset's system menu, aim at the cockpit behind it, press, then close the menu | Choose nothing. If the headset shows the cockpit behind its menu, the cockpit stays drawn | |
| 11 | Take the headset off for 15 seconds and put it back on | Show the same screen and select nothing. If the headset ended the session, the page is at the same point | |
| 12 | Select **Exit VR**, then **Enter VR** | Continue at the same point on the page and in the cockpit | |

## 4 · Gaze only

Put the controllers away and turn off hand tracking, so that the browser has no pointer. Then reload the page, because gaze stays off once the game has seen a hand. Start when the console says "Hold gaze on a key" or "Hold your gaze on a control to select it." If it never does, the browser still sees a controller or a hand. Skip this part then, and note it.

| # | Do this | It should | Result |
| --- | --- | --- | --- |
| 13 | Turn your head so that the pointer rests on **Roll**, and hold still | Fill for about a second and a half, then roll once | |
| 14 | Read a card's text without looking at its key | Select nothing | |
| 15 | After a selection, keep looking at the same spot | Select nothing more until you look away | |
| 16 | Keep the pointer on a key and repeat check 11. Do the same with check 9 if you can recenter without a controller | Ask you to look away, and wait until you do | |
| 17 | Pick up a controller, use it, then put it away again | Hand over to the controller at once. Gaze works again after you look away | |

## 5 · Hands or eyes

Only for a headset that selects with a pinch. This has never been tried on a device, so write down whatever happens.

Before your first pinch, such a headset can look the same to the game as one without any input. The console may then ask you to hold your gaze, and facing a key may select it. Note whether that happens.

| # | Do this | It should | Result |
| --- | --- | --- | --- |
| 18 | Aim or look at a key and pinch, five times on different screens | Select once for each pinch, and only the key you meant. Note any pinch that does nothing | |
| 19 | Pinch once and lower your hand. Then turn away, face a key and hold still for three seconds | Select nothing. A simulated session failed this check until the game was changed | |

## 6 · A whole flight

| # | Do this | It should | Result |
| --- | --- | --- | --- |
| 20 | Fly from launch to the debrief, win or lose | Stay comfortable. Note your neck, eyes and arms after ten minutes | |
| 21 | Listen, then switch **Music** and **Sound** off and on in the cockpit | Play through the headset. Music and effects stop and start as you switch them | |
| 22 | Headset's own browser only: turn Wi-Fi off, enter VR and play one more encounter | Work as before, with every picture | |

## What to do with the result

Fix these first, because this version is already public:

- a command that you did not choose
- text that you cannot read from your seat
- discomfort
- a cockpit that goes black or stops responding
- an expedition that is lost or goes back a turn

Everything else is a note for later. Keep your raw notes out of Git, for example in `kibitz-runs`, which Git ignores. Then add the headset, the date and the outcome to [IMPLEMENTATION-REPORT.md](IMPLEMENTATION-REPORT.md).
