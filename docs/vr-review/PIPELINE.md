# Art pipeline for VR updates

Start each asset update with a framing check in both eyes. Use the same neutral seat, a 12 cm lean to either side, and the same encounter phase for the current and proposed assets. Compare the full view and the detail crop. The best first candidates are surfaces or silhouettes the player sees throughout an encounter.

## Produce one asset

1. Prepare an isolated, evenly lit reference image for the object. Include only the views needed to establish its shape. Record the reference digest, generation settings and task ID for any approved Meshy job. The [asset guide](ASSETS.md) gives the validated Meshy 7.5 request and costs.
2. Generate the material from a flat swatch with Comfy Tatami. The confirmed local installation is `C:\tmp\mouthlife-3d\tatami-comfy`, running on `127.0.0.1:8199` with the weights in `C:\tmp\mouthlife-3d\models`. Keep base color, normal, roughness, height and ambient occlusion as authoring files. Check the source and maps in a repeat before using a tiling material.
3. Clean up the GLB. Keep hinges, needles, lamps or other state-driven parts available independently. Measure the bounds in metres from the seated origin. Audit UVs after simplification and prioritize the profile over very small features.
4. Pack the geometry and textures for the existing WebGL renderer. Include a procedural fallback and keep the files playable from disk. Compare transfer bytes, triangle counts and draws per eye. Check the left and right images for overlap with a choice or sign.
5. Replay a representative action using the same saved dice. Verify the response still reads at seat scale, and compare frame times on the target headset before publishing. Keep the change only when the benefit is visible at the size where players will encounter it.

## Build and compare the recorder

Set `$preview` to a local directory containing the downloaded low-poly GLB and the `recorder-tatami` material maps. The geometry package starts with a target of 4,500 triangles and a 512 KiB maximum transfer for this instrument. Its atlas uses Tatami base color and baked lighting. The mount, needle and trace live in the game.

```powershell
& $blender --background --python tools/art/recorder_asset.py -- `
  --low-poly "$preview/meshy-recorder-low.glb" `
  --basecolor "$preview/recorder-tatami/tatami_basecolor_00001.png" `
  --output "$preview/recorder-surface.js"

python test/vr-browser.py --compare-recorder "$preview/recorder-surface.js" `
  --capture-dir "$preview/recorder-comparison"
```

The comparison prints the measured draw counts and writes stereo renders plus `recorder-comparison.json`. It checks that both variants preserve the same Listener roll and reach the next encounter. Inspect the crop and the full frame. A larger pack earns its place when the player can see what improved from the seat.

## Build the cockpit finish

The existing cockpit takes a 256² tiling texture. The packer keeps the variation in base color, two tangent-normal channels and roughness. The color of each painted part still follows the game's palette. The visual treatment combines material variation with shaped surfaces and directional light.

```powershell
python tools/art/cockpit_finish.py `
  --basecolor "$preview/recorder-tatami/tatami_basecolor_00001.png" `
  --normal "$preview/recorder-tatami/tatami_normal_00001.png" `
  --roughness "$preview/recorder-tatami/tatami_roughness_00001.png" `
  --output assets/cockpit-finish.js
```

## Render desktop and phone encounter art

Blender takes the landmark geometry from the game and renders a separate composition for each viewport. Run this from the repository root with Node on `PATH`. Preview plates go to `kibitz-runs/art-preview/plates`. Omit `--preview` to write the finished WebPs to `assets`.

The game and Blender use the same shapes. Edit the Spindle Field, the Listening Bowls and the Open Workshop in `assets/encounter-geometry.js`, and the Broken Iris, the Paper Forecast and the Last Window in `assets/needle-station.js`. `node tools/art/encounter_meshes.cjs` prints all six as triangles. `npm test` checks that they are finite and valid.

```powershell
& $blender -b --factory-startup --python-exit-code 1 -P tools/art/encounter_plates.py -- --preview --only iris ledger
```

Use `python test/vr-browser.py --capture-dir "$preview/browser"` to capture both eyes and representative desktop and phone views. The browser checks confirm the local art decodes at the responsive breakpoints and the campaign remains playable with networking disabled. Run `npm test` before handing off the build. Use the [game plan](PLAN.md) for the real headset and release checks.
