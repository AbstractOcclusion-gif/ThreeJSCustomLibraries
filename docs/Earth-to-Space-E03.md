# E03 · Orbit to the water at Collioure

Start with the saved Earth-to-Space-E03.html in a WebGL2-capable Chrome browser, or open /bench/demo-earth/ on the Vite server. All imagery, audio, elevation, shaders, cloud volumes and worker code needed by the standalone file are embedded. The first launch prepares Flyby's rendering passes before the orbital view appears.

## Tablet flight

1. Leave NASA selected or tap Cube. Tap **Dive** or the map pin. The guided descent from 12,100 km takes 32 seconds of simulation time. Slow devices may take longer. The camera pitches towards the coast, enters the cloud layer, crosses the bay and stops offshore looking towards the church.
2. **Pause** holds the position while waves and wind continue. Tap **Resume**, reverse with **Orbit**, or take control with the joystick, slider, +/− or a drag on the scene. The terrain panel hides during the guided flight and reappears when paused or finished. Manual controls include WASD, E/Q and the mouse wheel.
3. In the views menu next to the UTC clock, choose **Clouds**, **Sea level** or **Coast** for quick tests. The settings menu includes **Flyby ocean & light**, sea state, manual heights, whitecaps, glitter, bloom, film, shafts, volumetric sunlight and optional wind and wave audio. Try **Sunset** in the clock panel while looking west from sea level.
4. After the dive, open the views menu and tap **Save flight report** before starting another flight. The most recent flight is held in memory. The file records the selected planetary engine, render size, tier, frame intervals, altitude, pacing, cloud switch and a local cloud density estimate. The summary divides the flight by altitude. The 90th percentile includes first-use stalls. Paused and hidden intervals are excluded. Compare both engines in the same orientation. The default 30 FPS pacing can be disabled for an uncapped test.

**Run A/B** is the separate E02 terrain comparison. It retains the original 300 poses per engine, fixed workload and 2 km minimum. It bypasses the local Flyby scene. Use the guided flight report to measure the ocean and clouds.

## Architecture and scope

- Both 3DTilesRendererJS and Cube use the same E02 worker, meshes and view metrics at planetary scale. NASA is the initial selection. Below the transition both use the same validated Flyby renderer, its local terrain clipmap, buildings, trees and sea. The Grid option draws the planetary quadtree only.
- The guided camera follows monotone cubic interpolation through altitude, bearing, pitch and position keys. Altitude interpolates logarithmically. The same Earth-fixed frame projects into the TerraSketch region in metres. The Sun and Moon come from the E01 UTC clock. During the 8.6–4.75 km transition the two cameras use separate depth buffers and a smooth composite. A reduced-resolution planetary pass limits the extra work. This overlap remains the main performance risk.
- The high approach uses a vertical projection of Flyby's ranked cloud field near the bay. The local view uses the full ray-marched volume, wind offset, cloud light cache and shafts. The projection is approximate. Distant weather outside Collioure remains the E01 simulated global map. The experiment does not synchronize volumetric weather worldwide.
- Local flight is fully weighted within 6.4 km of the pack centre. The floor rises towards the 2 km planetary minimum across a 3.6 km outer band. High terrain can raise the floor further. The sea skim uses a 1.6 m minimum eye altitude and rises with sampled wave crests. It avoids immersion. Land uses 5 m terrain clearance. Buildings and trees are visual and have no collision model. The altitude display switches to metres below 1 km.
- This is a camera flight experiment with free steering. There is no spacecraft asset or physical reentry simulation. The detailed sea, town and clouds are regional. Coast data and obstacles are unsuitable for navigation.

## Reproduction

Use npm ci, npm test and npm run build, followed by node scripts/build-earth.mjs to generate the standalone file. The normal production build clears dist. Tests cover the trajectory and direction basis, coastal ground clearance, fade region, pause and reverse, ranked cloud projection and flight statistics, alongside E02's tile traversal and eviction tests. See bench/demo-earth/maps/CREDITS.md, bench/demo-flyby/assets/COLLIOURE.md, bench/demo-flyby/assets/audio/README.md and bench/demo-earth/vendor/nasa for sources and licences.
