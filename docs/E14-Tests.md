# E14 · Test report
## What passed

The normal Vite page at `/bench/demo-earth/` and the file-URL tablet HTML both reached the church view. Playwright used Chromium with SwiftShader. Networking was disabled for local-file trials. The test browser exposed 32 fragment texture units and a maximum texture size of 8192. The planet still uses 16 fragment samplers. The software renderer needed test harness switches. The HTML has no such requirement on a WebGL2 browser.

- The focused Earth and waterline suite passed 85 tests. The full npm suite passed 529. The Vite build and both offline builders completed. Vite reported the existing large bundle and browser externalization warnings. The recorder assertion was extended to cover the added percentiles and stall counts.
- The 30 Hz math replay of all 170 seconds checked 5,101 poses. Lowest ground clearance was 29.35 m at 102.03 s and minimum margin over the local obstacle grid was 22.59 m at 104.10 s. Zero forced corrections or penetrations in the guided path. The eastern fixed view measured 27.48 m AGL and 27.13 m over the obstacle grid. These are outputs of the model, not measured aircraft clearances.
- The offline touch test opened the STORE ZIP twice, rejected malformed ZIPs while keeping the previous survey, interrupted a restore and returned to the E12 storm. The low unload held the ground through a climb to 2.005 km. The settled frame reported zero active survey CPU, GPU, temporary bytes, pages, files and jobs. Planetary meshes stay available. Tests also cover stale work, header changes with a renewed CRC, a damaged safety chunk, unavailable data, fallback and switching engines over the field.
- Verified Pico, legacy ETS1, original Thoré, coast, Portbou, Spain and storm controls. The Pico test timed out waiting for depth 10 at a tiny 330 × 205 drawing size. It passed at 475 × 295. The same 2.35 km viewpoint and 10 UTC on E13.1 and E14 was captured at 480 × 300. Separate controls and screenshot checks used larger windows. The detailed near pass and aerial handoff were checked again after changing the fog and edge treatment. Captures and raw reports in the source ZIP span these iterations.

## Timing

These are **software WebGL observations**, unsuitable for predicting Galaxy Tab A9 results. The 30 FPS and 60 FPS targets remain unverified. No physical tablet or thermal soak was available. The 320 × 200 benchmark uses matching camera poses on each engine, pacing off. Cold runs step from orbit through the entire profile and back. Warm runs first load the area and replay the shared 21–155 second segment to avoid orbital eviction. Readbacks synchronize stepped samples. The live rows are short unstepped low-loop samples. The full flight was tested by deterministic replay rather than a 170-second real-time hardware run.

Intervals are requestAnimationFrame values in milliseconds. “33+” uses 33.33 ms and “50+” uses 50 ms. FPS is the inverse mean interval. Calls and triangles are maxima in the main scene, excluding prior offscreen passes. The brief 12-frame layer and preset windows can include GPU queues and stalls from previous work. They are diagnostic, not sustained rates. The CPU timings are submission times, not GPU timer queries. Some trials shared host CPU with other checks.

| Trial | Intervals | p50 | p90 | p95 | p99 | Worst | FPS | 33+ | 50+ | Calls | Triangles |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Cube-cold | 35 | 133.4 | 263.3 | 515.0 | 882.3 | 933.3 | 5.3 | 35 | 35 | 41 | 260677 |
| Cube-warm | 31 | 150.0 | 283.3 | 316.6 | 1184.9 | 1549.9 | 4.8 | 31 | 31 | 70 | 303685 |
| Cube-Eco | 11 | 16.7 | 16.7 | 16.8 | 16.8 | 16.8 | 60.0 | 0 | 0 | 76 | 277005 |
| Cube-Auto | 11 | 183.4 | 366.7 | 458.4 | 531.7 | 550.0 | 4.9 | 9 | 9 | 76 | 333381 |
| Cube-Fine | 11 | 216.7 | 266.7 | 325.1 | 371.7 | 383.4 | 4.6 | 11 | 11 | 76 | 333381 |
| Cube-land | 11 | 116.7 | 216.6 | 249.9 | 276.6 | 283.3 | 8.4 | 8 | 7 | 72 | 220346 |
| Cube-village | 11 | 33.2 | 216.6 | 266.6 | 306.6 | 316.6 | 9.3 | 5 | 5 | 74 | 238597 |
| Cube-trees | 11 | 116.7 | 199.9 | 224.9 | 245.0 | 250.0 | 8.0 | 10 | 9 | 74 | 258754 |
| Cube-sky | 11 | 283.3 | 350.0 | 433.3 | 499.9 | 516.6 | 3.7 | 11 | 11 | 72 | 220346 |
| Cube-all | 11 | 133.4 | 316.7 | 325.0 | 331.6 | 333.3 | 5.7 | 9 | 9 | 76 | 277005 |
| Cube-live | 15 | 183.3 | 336.7 | 355.0 | 364.4 | 366.7 | 4.9 | 14 | 14 | 80 | 276985 |
| NASA-cold | 35 | 100.0 | 160.0 | 406.6 | 2229.3 | 2999.9 | 4.9 | 35 | 34 | 11 | 227077 |
| NASA-warm | 31 | 183.3 | 200.0 | 241.7 | 1269.9 | 1699.9 | 4.6 | 31 | 31 | 78 | 307717 |
| NASA-Eco | 11 | 16.7 | 16.8 | 16.8 | 16.8 | 16.8 | 60.0 | 0 | 0 | 76 | 277005 |
| NASA-Auto | 11 | 150.1 | 299.9 | 308.2 | 314.9 | 316.6 | 5.4 | 10 | 10 | 76 | 333381 |
| NASA-Fine | 11 | 183.3 | 599.9 | 733.2 | 839.9 | 866.6 | 3.5 | 11 | 11 | 76 | 333381 |
| NASA-land | 11 | 100.0 | 200.0 | 208.4 | 215.0 | 216.7 | 9.3 | 8 | 7 | 72 | 220346 |
| NASA-village | 11 | 183.4 | 200.0 | 233.3 | 259.9 | 266.6 | 8.1 | 7 | 6 | 74 | 238597 |
| NASA-trees | 11 | 133.3 | 233.3 | 233.3 | 233.3 | 233.3 | 6.6 | 11 | 11 | 74 | 258754 |
| NASA-sky | 11 | 266.6 | 350.0 | 366.7 | 380.0 | 383.3 | 4.0 | 11 | 11 | 72 | 220346 |
| NASA-all | 11 | 166.6 | 316.6 | 341.7 | 361.8 | 366.8 | 5.3 | 11 | 11 | 76 | 277005 |
| NASA-live | 15 | 166.7 | 299.9 | 458.2 | 691.6 | 750.0 | 4.9 | 13 | 13 | 80 | 276925 |

Land hides buildings, trees and weather. Village adds buildings only. Trees adds crowns only. Sky enables clouds with buildings and trees off. All restores all three layers. The river surface remains on. Eco reduces canopy range and mesh density. Auto and Fine cost more when they render more terrain and cloud samples. The most useful next device measurements are turning near the river with clouds enabled, then disabling clouds at the same pose.

## Residency and continuity

- Cube cold root including worker preparation took 2087 ms. First frame submitting the building batch came 2517 ms after first observed request. The peak texture submission took 31.9 ms. The run cancelled 2 survey jobs. The accelerated probe hit the 2 km fallback on 8 frames. The unassisted tour instead waits at the approach until readiness.
- NASA cold root including worker preparation took 1069 ms. First frame submitting the building batch came 1583 ms after first observed request. The peak texture submission took 95.3 ms. The run cancelled 1 survey jobs. The accelerated probe hit the 2 km fallback on 11 frames. The unassisted tour instead waits at the approach until readiness.

Across both stepped routes there were 0 blank three-point readbacks. Below 10 km there were 16 samples with only planetary fallback and no traversed mesh or close batch. These counts do not exclude localized seams. The peak CPU time preparing local draws was 4.40 ms.

Estimated resources in MiB use binary units. The site counters report about 30.1 CPU including worker height copies and decoded photo and 30.8 GPU including mipmaps, masks, static geometry and instance streams. The regional CPU estimate is 9.0, GPU 6.8, and peak terrain mesh data 8.9. The temporary decode allowance reached 63.1. The largest upload is a single 16 MiB aerial texture before mipmaps. Three staged texture uploads still allow long individual frames. These are estimates rather than process or driver memory. They omit most shared planet and Flyby allocations, dynamic browser caches, some duplicated GPU buffers and transient driver allocations. The HTML itself is about 71.7 MiB on disk including encoded media. Encoded survey payloads occupy roughly 33 MiB within it and decoded survey blobs can occupy a further 25 MiB. Two RGBA8 cloud history buffers at 59–87% linear resolution would require roughly 1.4–3.0 MiB at 520k pixels, plus light columns and other targets. Do not sum unrelated peaks as a measured working set.

The E13.1 baseline coastal median was 50–67 ms. The same E14 coastal checks gave roughly 50–67 ms and no blank readback. The 2 km photo and close buildings visibly improve recognition. Remaining issues include aerial colour and detail boundaries, silhouettes appearing at the mesh handoff, distant terrain catching up after fast switches, daylight baked into photographs, mist edges, simplified trees and a non-hydraulic river. The inland shower and approaching cell are approximations. The checks cannot rule out every shadow jump or prove performance on the tablet.
