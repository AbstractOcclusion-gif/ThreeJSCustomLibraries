# E21.1 · Cloud stability and Flyby compatibility

The terrain-aware flight pass in E21 advanced its sampling phase on every accumulated frame. It also chose one previous pixel for a moving ray. These choices made small changes in camera position or sampling phase visible as sparkling patches, particularly when opacity varied enough to reject history.

The flight pass now uses a fixed interleaved pattern with Flyby's spatial distribution and the earlier valley pass's small sampling offsets. The cloud field and the camera still move. History lookup blends up to four neighbouring samples, using their screen positions and rejecting each incompatible terrain depth before blending. Partial coverage reduces the history weight. There is no additional render target or additional ray step. Look for grain in the distance or visible horizontal bands in shallow views. Gathering four previous samples can cost more on the tablet.

## Engine compatibility

The NASA and Cube terrain paths already use the same planetary cloud pass. Earth also reuses Flyby's cloud textures, Cessna model, flight physics and frame budget. The local Collioure scene already calls Flyby's weather, fog, lighting and post-processing APIs.

Flyby 17 marches a local layer with adaptive steps, skips empty space, caches lighting and stores a separate cloud distance. It reprojects that distance with wind and camera motion and bounds history by a 3×3 neighbourhood. The cloud range in src/weather/three/cumulus-march.js is 11,900 m. The planetary path can see clouds much further away and operates on a curved shell with regional weather, moving charts and multiple scales. The current flight path stores terrain range in alpha, with no separate cloud distance attachment.

A useful next shared component is history filtering. Accept current cloud colour, opacity, cloud distance, terrain distance and previous screen position, leaving the choice of projection and wind coordinates to each caller. Keep the existing Flyby build as the visual reference. Test a separate cloud distance buffer and neighbourhood clamp behind an experimental option before committing to their bandwidth cost. Check cached lighting against Earth cloud shadows at dawn, noon and sunset before sharing it across the planetary field.

## Reproduction

Run npm run test:earth and npm run build:earth. Open dist/Earth-to-Space-E21.1.html. Try Fly World, F-14 Tomcat, From Lacabarède, then Jump to 16 km. Compare the same ridge during descent using Terrain-aware clouds in Settings. Repeat with the Thoré Cessna, Broken cumulus and Morning mist. The standalone Flyby reference is built from the same checkout with node scripts/build-flyby.mjs and opens as dist/Cessna-Flight-17.html. No Flyby source changed.

## Short comparison

Chromium with SwiftShader, 432×243 viewport, 255×144 cumulus buffer, Broken cumulus and terrain-aware clouds on. Average fraction of cloud pixels with opacity change above 12/255 over six consecutive frame pairs. A pixel counts if opacity reaches at least 4/255 in either frame. The fixed comparison uses an effectively zero time step. The moving comparison uses a 33 ms step.

| View | E21 fixed | E21.1 fixed | E21 moving | E21.1 moving |
| --- | ---: | ---: | ---: | ---: |
| Thoré Cessna | 27.34% | 0% | 27.15% | 0.095% |
| Lacabarède F-14 at 16 km | 10.63% | 0% | 10.65% | 0.146% |

This measures variation in the low cloud buffer, including legitimate motion. It cannot measure apparent smoothness during a fast turn or predict Galaxy Tab A9 frame rate.
