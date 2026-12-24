# Building the pressure recorder

[Visual review](index.html) · [Implementation and tests](PLAN.md) · [Image prompts](PROMPTS.md)

**First production test.** Put a worn pressure recorder on the left sill. Use Meshy 7.5 to produce the housing, Blender to make the moving parts reliable, and Comfy Tatami for the enamel. Evaluate it from the actual seat before ordering more objects. Keep a plain beveled housing with the same footprint as the fallback and comparison.

## 1 · Choose the input by job

| File | Use | Acceptance check |
| --- | --- | --- |
| [Cockpit concept](cockpit.png) | Light, scale and composition | The buoy, paper strip and three actions form the visual hierarchy. |
| [Recorder reference](pressure-recorder.png) | One 1254 × 1254 PNG for image-to-3D | One connected prop, neutral background, complete silhouette. Preserve the right knob, open roller gap and left handle. |
| [Enamel study](enamel-study.png) | Color and grain reference for a 2K material master | A top-down sample. Repeat and inspect its edges before using it for tiling. |

These are original built-in imagegen studies. The geometry, UVs and material maps are future deliverables. Keep the cockpit illustration out of both generation inputs. It contains many objects, perspective, shadows and type.

## 2 · Meshy 7.5

**Reference preparation.** Use one well-lit object, an uncluttered background, a clear outline and limited perspective. A front three-quarter view shows the depth of the device. The current image exceeds Meshy’s 512 px recommendation. Keep image enhancement off to preserve the handle, paper slot and asymmetric knob. Inspect the model from above, both eyes, the back and a low side angle. A convincing front render can hide a fused handle or floating knob. [Meshy image guide](https://docs.meshy.ai/en/webapp/image-to-3d)

If the far side matters and fails review, prepare consistent images of the **same** recorder. Use the [v2 multiview endpoint](https://docs.meshy.ai/en/api/v2/multi-image-to-3d) with front first, then up to three supporting images. I would use right, top and back. Hold the lens, finish, knob side, lighting and proportions constant. Send separate files. Reject contradictory views before submission. Leave any side concealed inside the panel simple.

**Route.** The installed local MCP authenticated on 19 December 2026. Its image tool lists `latest` and omits the explicit `meshy-7.5` identifier and `add_low_poly`. The API currently maps `latest` to 7.5. For reproducibility use the [native Image to 3D v2 API](https://docs.meshy.ai/en/api/v2/image-to-3d) for this particular test. A future hosted MCP can also be evaluated against the same requirements. The local connector retires on 15 March 2027. [Meshy migration guide](https://docs.meshy.ai/en/api/remote-mcp#move-from-local)

### Proposed request for one production test

No task has been submitted. This is a request template for a build tool. Replace the placeholder with the original recorder file as a PNG data URI. Keep the token in the local credential store, outside the project. Use the authorization header in the native build process only.

`POST https://api.meshy.ai/openapi/v2/image-to-3d`

```json
{
  "image_url": "data:image/png;base64,<recorder PNG bytes>",
  "ai_model": "meshy-7.5",
  "geometry_resolution": "standard",
  "image_enhancement": false,
  "should_texture": false,
  "should_remesh": false,
  "target_formats": ["glb"],
  "add_low_poly": true,
  "low_poly_detail": "low",
  "low_poly_target_formats": ["glb"]
}
```

- **Budget at review time** is 20 Meshy credits for the standard mesh plus 10 for the low-poly companion, 30 total. The 20-credit route omits all three low-poly fields and leaves retopology to the artist. Ultra geometry adds 5. Recheck [API pricing](https://docs.meshy.ai/en/api/pricing) before approval. Use Standard until a specific lost silhouette warrants Ultra. Geometry resolution and material resolution are independent.
- **Why this combination works.** The high-detail GLB is the baking source. The optional companion carries UVs and a baked normal map. Its face count varies and its color comes from subsequent material work. A fixed polygon budget for secondary props favors Smart Topology as a separate choice. A 7.5 low-poly request does not guarantee any particular triangle count. [Meshy 7.5 overview](https://www.meshy.ai/blog/meshy-7-5-launch) · [v2 field definitions](https://docs.meshy.ai/en/api/v2/image-to-3d)
- **Version details.** Leave out the legacy `model_type` in v2. Omit `texture_model` with `should_texture: false`. A later textured v2 request must explicitly choose a compatible texture model. Keep the v2 payload separate from the older local MCP schema.
- **Job handling.** Record the returned task ID immediately. Poll [the v2 task](https://docs.meshy.ai/en/api/v2/tasks) at `GET /openapi/v2/tasks/{id}` with backoff. On uncertain creation, check existing tasks before retrying. After success verify `output.model_urls.glb` and separately check `output.low_poly.status` and `output.low_poly.model_urls.glb`. The main task can succeed while the companion fails. Save the returned files promptly. Keep signed download URLs and credentials out of logs and the repository.
- **Provenance.** Retain input hash, model ID, geometry settings, selected task ID, resulting file hashes, artist edits and export version with the sources. The game only needs the derived local assets.

### Blender cleanup

1. Set a proposed width of 0.28 m, front toward the seat, origin at the mounting base. Match the sill with a simple box first. Verify both eyes can see the dial without obscuring a choice or the lamp. Tune with a headset.
2. Inspect underside, paper feed and handle. Remove floating fragments, fix winding, merge accidental seams, bevel the hand-contact edges. Separate the needle at its pivot, the roller around its axle and a curved paper strip. Rebuild tiny features likely to fuse. Draw the ink trace from game state.
3. Check UV stretch with a grid, island padding at lower mip levels and consistent scale for paint. If topology or UVs change, rebake the high-to-low normal and ambient occlusion maps. Check for inverted relief in a moving light. Preserve the broad shapes even with all normal maps disabled.
4. Start near 4,000 triangles for the assembled prop, with a 6,000-triangle review threshold. Compare smoothness and readability at the actual rendered size. Share one atlas across the case and sill where practical. Merge static parts. Keep needle and chart independently addressable.
5. Inspect the mounted result alongside a simple handmade housing at identical size and light. Keep the cheaper version if neither the dial nor the profile is more legible from the seat.

## 3 · Comfy Tatami

**Local check.** The selected ComfyUI source reported 0.49.2. Its template catalog lists `image_tatami_i2mat` and `image_tatami_t2mat`. The server was stopped at preflight, so node compatibility, weights, available VRAM and execution remain unverified. The catalog alone cannot establish readiness. At production time, check the live target, validate the chosen graph, resolve any missing dependencies and check available GPU memory before the first material.

1. **Start flat.** Use an orthographic, evenly lit close-up of one surface at a known scale. Aim for a 2048 × 2048 master. The supplied 1254 px enamel study is a color and wear reference. Its mean absolute edge jump left-to-right was 2.52 RGB levels per channel versus 1.28 between interior neighbors. Top-to-bottom measured 2.66 versus 2.01. Follow these measurements with a visual seam test.
2. **Establish the tile.** Inspect a half-width and half-height offset with Comfy’s Offset Image node, then a 3 × 3 repeat. If seams or repeated scratches survive, make a new 2K source with both tiling axes enabled using a compatible local workflow. Use the [Text to Material template](https://comfy.org/hub/workflows/comfy-tatami-text-to-material/) when starting from a prompt. Keep letterforms, fasteners and corner wear off the repeating tile. [Comfy’s tiling and input recommendations](https://blog.comfy.org/p/comfy-tatami-open-weight-pbr-material)
3. **Estimate.** Feed the approved seamless master into [Image to Material](https://comfy.org/hub/workflows/comfy-tatami-image-to-material/). Preserve the template's matching per-map LoRAs, embeddings and single-step settings. Keep both axes consistent in `SeamlessTiling`, `VAEEncodeSeamless` and `VAEDecodeSeamless`. Turn both off across all three for a standalone non-repeating insert. A seamless source is still necessary for a seamless repeat.
4. **Store the masters.** Keep base color and normal as RGB, roughness and ambient occlusion as grayscale, and height as 16-bit grayscale. The stock workflow produces five outputs. Author metalness using material IDs and hand-painted chips. Enamel, paper and rubber are dielectric. Bare brass and exposed steel use a separate metal mask. [Comfy model card](https://huggingface.co/Comfy-Org/Comfy-Tatami) · [Comfy material limitations](https://blog.comfy.org/p/comfy-tatami-open-weight-pbr-material)
5. **Light and inspect.** Treat base color as sRGB. Treat masks, roughness, height and normals as non-color data. Check the light direction on a bevel and the green channel of the normal map in the target renderer. Blend material microdetail with the housing bake in tangent space, preserving the large forms. Avoid double-darkening occlusion. Check under warm rim light, cool diffuse light and the Pressure Line shadow. If the grain sparkles in motion, reduce its strength or filter it more aggressively.
6. **Ship the smallest convincing version.** Bake a single 1024² shaded color atlas for the first WebGL test. Keep high-resolution maps for Blender and desktop stills. Add live normals and packed roughness only after an A/B test shows a gain under changing light. Never bake button labels, current resources or dice into the case.

## 4 · Production handoff

- **Geometry** goes from the approved GLBs through the Blender cleanup scene to an offline mesh package. Use the existing RGB proxy for distant landmarks. Add UVs for the close recorder using the [renderer plan](PLAN.md#4--make-one-material-visible-in-vr).
- **Surface** goes from a verified seamless master through Tatami and the manually prepared metal mask to one baked atlas. Keep the paper trace dynamic and independent of the texture.
- **Review** the result from seated neutral, a 12 cm lateral lean in both directions and a close look at the dial. With the texture disabled the device must still be recognizable. Without the device the roll, Focus choice and ending must still work.
