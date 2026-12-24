# E57.1 · Mediterranean descent

E57.0 at c18f54f is the visual reference. The moving flight starts over 43° N, 5.25° E on 11 January 2024 at 15 UTC. The route and cloud parameters are unchanged.

## Why the descent was expensive

The One Sky solar grid samples a cloud column relative to a fixed geographic origin and reference height. The cache still discarded that grid after a 12 m change in camera altitude. On the way down, the camera often crossed that threshold in a single frame.

The anchored pass now reuses the 72 km grid through altitude changes. It still checks elapsed simulation time, motion, sunlight, cloud lift, cover, sampling mode, texture version and replay generation. Ordinary camera-relative Flyby lighting keeps the height check. In a frozen scene the tracked map can stay valid while the camera descends. Sun-column uniforms remain separate from aircraft readings. The view and flight probes keep updating.

Additional shader changes share the formation warp, skip archive reads above local cloud tops and stop integrating opaque columns when all remaining transmission values round to zero in RGBA8. There is no new render target. Density, ray budgets, render scale, shafts and terrain settings stay at their previous values.

## Matched offline checks

Chromium WebGL 2 with SwiftShader, Cube, Eco, 960 × 600 CSS pixels at 0.32 device scale. The nine 307 × 192 images came from the private E57.0 flight and the E57.1 build. A temporary test hook called the existing marineFlight function at 0, 10, 20, 25, 30, 34, 46, 54 and 60 seconds. Each jump used three settling frames, then eight steps at 1/30 s with diagnostic readback. The last step captured a JPEG and is omitted from timing.

| End altitude | Grid updates E57.0 → E57.1 per 8 frames | Median interval E57.0 → E57.1 in ms |
| --- | --- | --- |
| 13.24 km | 8 → 2 | 980 → 604 |
| 6.84 km | 8 → 2 | 1,052 → 705 |
| 3.68 km | 8 → 2 | 1,015 → 758 |
| 2.06 km | 4 → 2 | 1,072 → 694 |
| 450 m | 2 → 2 | 773 → 665 |
| 520 m | 4 → 2 | 605 → 668 |
| 5.28 km climbing | 8 → 4 | 592 → 776 |

Across the four descending cloud checkpoints the pooled median fell from 1,014 to 698 ms over 28 intervals per build. The p95 fell from 1,527 to 1,033 ms. The two higher views matched exactly. At every checkpoint the mean absolute channel difference was under 0.22 of 255 and the 99th percentile was at most 2. These small images can miss fine edge or temporal artifacts. The short software runs have substantial timing noise, especially on the climb. They provide no estimate of tablet FPS.

## Repeat on the tablet

From Flights → Lab → One sky · Mediterranean, choose Time the dive · 60 s. Keep the tab visible and let the 72-second route finish. Reopen the same panel for the result. The first minute of wall time includes only the altitude bands reached in that minute. The result gives median FPS, p95 frame time, frame intervals above 33.3 ms, shadow-grid updates and mean FPS by band. GPU timing requires a supported timer query.

Warm the route first. Compare three passes each on Eco and Auto with the same density, cap, orientation and weather. Review the glint, the rim and the climb, then repeat after the tablet heats up. Keep E57.0 as the fallback. The stable 30 FPS target and full-resolution motion quality await SM-X115 testing.

## Reproduction

Run npm run test:earth. Build the private file with node scripts/build-earth.mjs --flight PACK_DIRECTORY --living using the same private inputs as E57.0. Run scripts/earth/check_one_sky.py and scripts/earth/check_world.py with the resulting HTML. The first script checks Cube and NASA viewpoints plus accelerated still and moving round trips. The second checks layer synchronization and the offline Cessna fallback. The normal entry is /bench/demo-earth/.
