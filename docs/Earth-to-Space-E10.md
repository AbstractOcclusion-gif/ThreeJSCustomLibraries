# Earth to Space · E10 · Sunrise through the banks

Open Earth-to-Space-E10.html locally in a WebGL2 browser. Both the Cube quadtree and NASA 3DTilesRendererJS use the planetary cloud and air passes. E09 at ab32a67 remains the baseline. All scenery and June weather data are embedded.

## Tablet flight

1. Choose **Views → Sunrise · 36 s**. Follow a 24 km track over the Azores, descending from 16.04 km through the **Morning shafts** viewpoint at 2.04 km and climbing to 9.04 km. Pause near 20.5 seconds to look along the gaps. Resume or steer to take over.
2. Choose **Views → Sunlit gaps**. Alternate **Settings → Volumetric sunlight** off and on with the camera still. Keep the low clouds and 3D cumulus enabled. Watch the warm light in the gaps and the cooler shade in front of the towers. Try **Silver lining** for a partially obscured sun and **Light from above** for a higher angle.
3. Choose **Views → Azores · 1,800 km**. Sweep from 2,500 to 1,200 km. Compare with the views at 225 and 88 km, then try the original **Cloud run**. Check for recurring shapes as well as straight seams.
4. Repeat with the other terrain engine. For the SM-X115, compare FPS and quality tier after the initial load at the same fixed view with sunlight enabled and disabled. A stable FPS reading at a lower tier can conceal extra GPU work.

## How light travels through the clouds

A 72 km tangent-plane grid follows the camera. Each texel traces eight samples through the wind-displaced low cloud field from the Sun. Four transmission values fit into a single RGBA8 texel. The existing cumulus pass integrates light towards the camera with 8–16 samples, bounded by the surface, an opacity-weighted cloud depth and 44 km. The foreground shader colours this contribution with atmospheric solar transmission. It emphasises forward scattering. The result is soft in haze, with contrast from occlusion.

The grid ranges from 152 to 256 pixels per side, at most 256 KiB for colour storage. The new pass uses the existing adaptive tier. Stationary views reuse the grid until its inputs change. The effect fades between 16 and 27 km, switches off at night, fades near the equator where the local chart changes, and leaves the Flyby storm to its own light controls. The grid approximates the low band from 0.62 to 4.1 km. Thin high clouds do not cast these shafts. Fine edges and very low solar elevations remain approximate. The 13 km entry view retains the earlier cloud heights.

## Repetition check

The same bank texture feeds an overlapping triangular grid in planet coordinates. Each vertex supplies an independent offset. Blending the offsets with compact weights and compensating for lost contrast preserves open water and dense groups. The Azores reference centre retains its original phase. Altitude does not select the offsets. Orbital coverage, nearby volumes, ground shadows and sunlight use the same regional field. The underlying data and textures are unchanged.

For the comparison, render 800 × 500 nadir views over 39° N, 26° W, heading 45°, June 21 at 09 UTC. Band-pass grayscale with the difference of 0.9 and 5 pixel Gaussian blurs. Reproject a 367 km shift along each cloud chart axis at 1.7 km shell height. Measure Pearson correlation on overlapping pixels.

| Camera height | E09 X / Y | E10 X / Y |
| --- | --- | --- |
| 2,500 km | 0.364 / 0.340 | 0.009 / 0.011 |
| 1,800 km | 0.394 / 0.361 | 0.006 / 0.017 |
| 1,200 km | 0.383 / 0.352 | 0.006 / 0.013 |

This measures one repeat distance over the Azores. Other patterns, weather states and regions still warrant visual checks.

## Reproduction

Run `node scripts/build-earth.mjs` to create the offline HTML. Run `node --test tests/demo-earth/*.test.js tests/demo-flyby/waterline.test.js` for focused checks. The normal Vite entry is `/bench/demo-earth/`. Browser validation uses Chromium WebGL2 with SwiftShader. Physical tablet frame rate, battery cost and sustained thermal behaviour remain unmeasured.
