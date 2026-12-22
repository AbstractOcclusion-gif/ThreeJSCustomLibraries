# Earth to Space · E06 · Gulf of Lion

## Try the flight

Open **Earth-to-Space-E06.html** in a WebGL2 browser in landscape. The file embeds the engine, workers, maps, terrain, weather and audio. No server, API key or connection is needed. The development entry is `/bench/demo-earth/`.

1. Choose **NASA** or **Cube**. Press **Dive** on the opening globe. Alternatively, open the viewfinder beside the clock and choose **Storm from orbit** for a closer look at the spiral. Collioure sits on its northwestern arm. The dry centre stays offshore.
2. Follow the cloud bank from above. The flight tips toward the coast, goes into cloud and breaks out into rain over the harbour. The readout switches to cloud or relative rain intensity. At the end, wave clearance can lift the camera above the nominal 1.6 m.
3. **Pause** holds the aircraft while weather continues. **Orbit** reverses the route. Steer to take over. The viewfinder also has **Cloud tops**, **Inside the storm** and **Rain over the bay**. These four storm views enable both cloud switches.
4. In the sliders menu, enable **Wind, rain, thunder & surf** for sound. **Lightning** controls flashing and defaults off when the browser requests reduced motion. You can turn off the storm to compare fairer clouds, or hide all clouds. The E05 survey views hide clouds.
5. After a descent, open the viewfinder and choose **Save flight report**. This captures engine, frame time, drawing size, budget tier, cloud density at the camera, vertical column cover, regional storm energy, rain intensity and strikes. The separate A/B benchmark isolates terrain streaming and excludes the local weather flight.

## What stays aligned

The same storm is geographically anchored across the two renderers. The simulated front covers a 1,440 km square around Collioure. The low is centred about 94 km east and 36 km south of the site. Its broken spiral includes an offshore dry intrusion and a convective arm over the route. The regional layer is synthetic and has no link to current weather. Beyond it the global cloud texture remains illustrative. The four E05 international samples retain their terrain coverage. Sea-level flight remains local to Collioure.

- **Regional field.** The 1,536 × 1,536 RG8 map stores cloud fraction and development. A finite, feathered footprint avoids tiling. The shader and CPU use east and south in metres, identical origin offsets and bilinear sampling. The front stays near the bay with bounded drift. Both passes advance it once per simulation tick, independent of the accelerated UTC lighting clock.
- **Cloud tops.** Build a vertical projection of the Flyby ranked volume for both ordinary and storm conditions. Each 224 × 224 image integrates 72 depth slices for opacity, illumination and height. The storm uses the Flyby 76% threshold. The orbital shader filters this image by pixel footprint, continuing gaps along the arm. It uses the same wind offset and spatial distortion as the flight volume. Broad regional cover and this projected detail blend along the arm. The planetary deck is a lit shell, so oblique silhouettes and small turbulent edges can change as full volumes resolve.
- **Flight.** The local pass blends in between 8.6 and 4.75 km. The storm layer extends from 520 m to 4,360 m. The projected column and regional energy feed local rain and attenuation. The cloud sensor uses the same horizontal transform and normalized layer height. The scene keeps Flyby 17 mist, waves, lighting, post effects, real mapped features and the E05 shoreline protections. Local lightning uses a set of authored strike sites. The audio delay uses camera distance divided by 343 m/s, with playback subject to the browser audio clock.
- **Cost.** One extra two-channel texture with mips uses about 6 MiB of GPU memory. The two small column textures together use about 0.51 MiB including mips. The volume is reused. Day imagery decodes up to 3,584 pixels wide and global weather up to 2,560. The secondary planetary pass uses 76% width and height in the blend. The existing adaptive tiers, emergency resolution reductions and 30 FPS pacing remain available. A guided flight takes 41 simulation seconds and can run longer on a slow renderer.

## Rebuild and validation

The committed map suffices. For optional regeneration run `python scripts/earth/bake_storm.py` with NumPy and SciPy. Seed 606 fixes the noise fields. For source and licence notes see [map credits](../bench/demo-earth/maps/CREDITS.md). No runtime downloads are needed.

```sh
npm ci
node --test tests/demo-earth/*.test.js tests/demo-flyby/waterline.test.js
node scripts/build-earth.mjs
```

The regression suite checks bilinear texel alignment, advection, the dry intrusion, dry air above the tower and the descent at four drift phases. It samples the actual cloud cache and verifies that the route passes through high projected opacity before entering rain under cloud base. It also checks the E05 terrain clearance and wave protection.

## Observations

- All 474 repository tests passed, including 30 focused Earth and waterline checks. The production Vite build completed.
- The regular Earth entry in Chromium WebGL2 displayed the spiral, cloud tops, in-cloud view and rainy bay. At the same bay viewpoint, toggling off the storm removed rain and reduced wave height. A portrait test restored the storm from the viewfinder. The separate `/bench/demo-flyby/` entry still opened Flyby 17 and switched mist off without a GL error.
- Offline Chromium ran the NASA descent and return during tuning, then the Cube descent on the packaged build with sound enabled. With networking disabled, both descents reached 1.6 m and exported flight records. The Cube run recorded 92 frames with camera density above 0.35. All 92 sampled projected opacity above 0.8. Those samples spanned about 3,149 m to 618 m. The flight then passed under rain and over storm waves. A passing crest can briefly block the bell tower at the lowest setting.
- The checks used SwiftShader software rendering. They establish functional behaviour only. Actual Galaxy Tab A9 memory use, sustained frame rate, speaker balance and thermal stability remain device tests. Leave pacing and adaptive quality enabled for a first run.
