# Earth to Space · E02 terrain comparison

**Use Cube for the next local terrain experiment.** On this route it delivered the requested detail on 35 additional frames in each run, with the same mesh count and peak mesh footprint. Most of the advantage came during the dive. Mean FPS changed leader when we reversed the order. The Galaxy Tab A9 remains the deciding test for speed and sustained pacing.

## Test on the tablet

1. Download Earth-to-Space-E02.html. Open the saved file in a WebGL2-capable Chrome browser in landscape. The initial view is 2.4 km above the sea facing the Collioure coast. All content is embedded.
2. Tap **Grid** to see how patches split. Cyan and gold alternate by subdivision depth. Switch between **Cube** and **NASA** without moving the camera. Each switch starts a new mesh cache. The pending count follows each engine's own queue semantics.
3. Tap **Orbit** and then **Collioure**. The joystick moves across Earth, dragging turns the oblique view, and the altitude slider or +/− changes height. The views menu has **Coast** for returning to the first perspective.
4. Tap **Run A/B** and keep the tab visible and the device orientation fixed. **Save measurements** downloads the summary and individual frames. Repeat for the reverse order and save again. The views menu reopens the most recent result. Downloads may depend on the Android file viewer.
5. For sustained play, leave quality on Auto with 30 FPS pacing. A 30 FPS frame takes 33.3 ms. Compare the 90th percentile with that budget, then try the same manoeuvres after several minutes of flight. The uncapped benchmark measures a fixed workload separately.

## Observations

Chromium with WebGL2 through SwiftShader, no network, 640 × 400 render buffer, 300 frames per engine per run. These figures describe a software renderer. Both engine orders ran in the same page. The source archive includes both raw JSON exports.

| Metric | Cube first | NASA second | NASA first | Cube second |
|---|---:|---:|---:|---:|
| Mean FPS | 7.64 | 7.44 | 7.76 | 7.40 |
| Frame time p90, ms | 216.6 | 200.0 | 233.3 | 233.2 |
| Synchronous traversal p90, ms | 0.30 | 1.30 | 1.10 | 0.40 |
| Frames meeting the detail target | 195 | 160 | 160 | 195 |
| Globe-only frames | 2 | 5 | 5 | 2 |
| Mean visible tiles | 34.5 | 33.6 | 33.6 | 34.5 |
| Meshes built | 290 | 290 | 290 | 290 |
| Peak mesh data, MiB | 8.65 | 8.65 | 8.65 | 8.65 |
| Mesh evictions | 0 | 0 | 0 | 0 |

| Segment | Frames at target, Cube | Frames at target, NASA |
|---|---:|---:|
| Approach, frames 0–124 | 48 / 125 | 24 / 125 |
| Coast and reversal, frames 125–209 | 59 / 85 | 48 / 85 |
| Ascent, frames 210–299 | 88 / 90 | 88 / 90 |

The same per-segment counts occurred in both orders. A frame meets the detail target when at least one tile is visible and no drawn patch can still refine above the shared estimated error threshold. This measures the selected mesh resolution. It does not detect partial holes, missing imagery or visible transitions. The base globe remains available behind loaded terrain. Frame intervals come from successive animation callbacks. Traversal timing covers the synchronous engine update only. Worker, asynchronous parsing, GPU and browser time contribute to end-to-end frame intervals. Mesh bytes count vertex and index payloads. Textures, browser allocations, GPU copies and worker memory are extra.

## Implementation and limits

Both paths use the same six cube faces projected onto a sphere of radius 6,371 km, camera-relative rendering, 24 × 24 cells per tile, edge skirts, view and horizon tests, 5.75 pixel estimated error and maximum depth 15. A single worker supplies meshes and the provider admits up to eight completions per frame. Each engine has a 420-entry cache limit. A mesh has 725 vertices including skirts and 4,032 indices. Its payload is 31,264 bytes, giving an upper mesh budget near 12.52 MiB.

- **Cube** traverses our own tree. It requests shallower levels first and pins the parent until all four siblings are available. Stale requests discard late results. Cold meshes leave the cache in order of last use.
- **NASA** uses the [3DTilesRendererJS 0.5.5 core](https://github.com/NASA-AMMOS/3DTilesRendererJS/tree/11d084ce0038a0a79fc86db747dd36e4086ed5ae/src/core/renderer) under Apache 2.0. The adapter supplies a lazy REPLACE hierarchy with in-memory grid content. Upstream code handles traversal, request queues, replacement and eviction. The virtual URLs are identifiers only. This isolates scheduling for identical geometry. A live 3D Tiles service, network latency, external tileset parsing and glTF decoding need a separate comparison. NASA remains a candidate for externally authored buildings and photogrammetry.
- The flight replays one pose per frame from 12,100 km to 2 km, through a 164° reversal and back. The date is 22 September 2026 at 09:00 UTC. The benchmark warms four imagery layers and the worker before resetting the mesh cache for each pass. It fixes clouds on, grid off and four atmospheric samples. The pixel budget is 520,000, bounded by the display. Manual flight retains adaptive resolution.
- Flyby's TerraSketch data provides the local heightfield. Regional [GEBCO](https://doi.org/10.5285/4f68d5c7-45eb-f999-e063-7086abc036fa) grids transition into a global visual approximation. See bench/demo-earth/maps/CREDITS.md for sources and processing. The camera floor is 2 km with 350 m minimum sampled clearance. Sea-level flight, global survey-quality elevation and volumetric cloud entry remain future work.

## Verification

The regular /bench/demo-earth/ entry and standalone HTML were exercised with touch input, the grid, renderer changes, orbit, bay, benchmark cancellation and portrait night view. The offline test blocked networking. Both 600-frame comparisons exported valid JSON. All 433 repository tests passed. New tests include a held-back child, mesh disposal, matching addresses at nine settled views, cube edges, real elevation samples, scoring and forced eviction across seven regions. The measured flight itself did not stress eviction.

Rebuild the regular bench with npm run build and then generate the single-file build with node scripts/build-earth.mjs. The second command writes dist/Earth-to-Space-E02.html. The first command clears dist.
