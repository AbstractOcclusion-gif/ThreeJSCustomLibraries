# three-kit

**Live bench:** https://abstractocclusion-gif.github.io/ThreeJSCustomLibraries/ — public module demos run in the browser
(deep links: `…/bench/?tool=vegetation`). Deployed from `main` by `.github/workflows/pages.yml`.

Choose **UI Tool** from the module list for an interactive sample. The same tool is available beside the settings in each bench demo, including on direct links. Search a demo's controls, reveal a setting in its original panel, or pin it for later. Use the demo's preset controls to save scene values.

Press **/** to open and focus the UI Tool, **Enter** to reveal the first match, or **Escape** to close it. Pins and the **Field** and **Slate** skins are remembered in the browser. The UI Tool is optional. Import `createUITool` from `@abstractocclusion/three-kit/ui` and mount it with a host element, a toggle button, and a stable demo ID. Load `@abstractocclusion/three-kit/ui/theme.css` for the included styles and override its CSS variables to customize the palette.

When adding a tweak, put its control in the module panel and pass scene settings or callbacks from the demo. This keeps the label, range, and behavior the same wherever the capability is used.

| Panel | Definition | Where it is used |
| --- | --- | --- |
| Capture | `bench/kit/capture.js` | Destruction and Fire |
| UI Tool | `src/ui/index.js` | UI Tool demo and the library's other bench demos |
| Stage | `bench/kit/controls.js` (`stageControls`) | Every module page on the basic stage: sun, light and wind |
| Weather | `src/weather/three/dev-panel.js` | Weather page; the two demos through `bench/kit/weather.js` |
| Terrain, shoreline, coast | `bench/terrain/controls.js` | Terrain page: the generation tool (world, biome, material) and the Surface effects page (layers, textures, snow, tracks). The All tools demo adds shoreline and grass density by texture; the Ocean coast demo uses the coast controls. |
| Grass and plants | `bench/vegetation/controls.js` | Vegetation (grass, planting, contact). The All tools demo shares Grass. |
| Leaved Trees | `bench/trees/controls.js` | Vegetation trees and bushes, and Boundaries hedges |
| Inland water | `bench/water/controls.js` | Channel, Pond and the All tools demo. Wind, freeze, and dive-height controls follow the capabilities supplied by the scene. |
| Water section | `bench/water-section/controls.js` | Water section page: what is poured and drained, and the simulation's readings. The water's look, splash and spray use the Inland water and Particles panels. |
| Ocean | `bench/ocean/controls.js` | Ocean page and Ocean coast demo: sea state, look, reflections, underwater optics, presets |
| Boat, block, coast | `bench/demo-ocean/controls.js`, `bench/demo-ocean/trail-controls.js` | Ocean coast demo, around the shared ocean panels |
| Particles and spray | `bench/particles/controls.js` | Particles. Pond and the two demos share the spray controls. |
| Boundaries, Cable, Destruction, Fire | Each module's `bench/<module>/controls.js` | The respective pages |
| Liquid metal, Plasma | Each module's `bench/<module>/controls.js` | The respective pages and the core demo |
| Camera | `src/camera/panel.js` (styles: `src/camera/panel.css`) | Camera |

Scene actions such as rolling a boulder, dropping an ice block, or starting the waterfall are supplied by the demo that owns them. Staged Aquarium and Fishing scenes use WebAquarium's own panels.

Neutral Three.js modules extracted from Abstract Occlusion's projects. Plain ESM under `src/`, no build step; `bench/` holds one
authoring page per module on the basic stage plus two mixed demos (`demo-ocean`, `demo-all`) where every module shares one
weather (Vite), `presets/` the JSON they save, `assets/` only free assets. Anything licensed (Synty packs,
Enviro-derived sky textures, commercial FX sheets) is never in the repo: drop it in `private-assets/` and every module falls back
to a free default without it. The weather module ships its own generated textures in `assets/weather/` (Perlin-Worley cloud
volumes, cirrus, moon, stars, galaxy, weather map — `npm run assets:weather` regenerates them); pass
`...bundledWeatherAssets()` from `three-kit/weather/bundled-assets` to `createThreeWeather` to use them.

## Architecture

```
src/<module>/     the library: plain ES modules, one entry per module (package.json "exports"), no build step
bench/<module>/   one authoring page per module on the basic stage, plus the mixed demos demo-ocean and demo-all
bench/kit/        what the pages share: renderer, frame loop, stage and weather panels
tests/<module>/   node --test, no browser; tests/isolation checks the import rules below
assets/           free assets only (generated textures, CC0 terrain maps, fish models)
scripts/          asset generators and fetchers (weather textures, terrain texture sets)
```

**Layers.** `core` is the base: the environment contract, the lighting hook, noise, data textures, validation and the fixed
step. Every module imports `core` and only the lower modules declared for it (see [Standalone](#standalone-what-each-entry-needs));
`stage` is the fallback sky, sun and ground a module needs to be seen alone. A bench page imports its own module, the
modules that one is built on, the stage and core, so each page proves its module works without the rest.

**How a module is written.**

- **Settings are data.** A module exports frozen `*_DEFAULTS`, a `*_FIELDS` table (label, min, max, step) and a
  `validate*()` that throws on anything outside it. Panels are built from the fields table, so a label and a range
  exist once.
- **Looks are shared uniforms.** `createXLook()` (`createSnowLook`, `createSandLook`, `createIceLook`, `createFlameLook`,
  `createTerrainAppearance`, ...) returns an object of `{value}` uniforms. Pass one object to several materials and they
  stay in step; a slider writes the value and nothing recompiles.
- **Materials extend Three's own.** Surfaces are `MeshStandardMaterial`s extended in `onBeforeCompile`, so lights,
  shadows, fog and tone mapping stay Three's. Unlit shaders take the [lighting hook](#lighting-hook).
- **Every effect can be switched off**, by a boolean or by a strength of 0.
- **No hidden numbers.** A constant is a named, commented value next to the code that uses it, or a documented setting.
- **Fail loudly, dispose what you create.** Factories validate their inputs and throw with the name of the setting;
  everything that allocates returns a `dispose()`.

**Terrain, as an example of the layering.** Each step is usable alone and takes plain data from the one before:

```
relief recipe ──► biome ──► world ──► clipmap rings (far, camera-centred)  ──► terrain material
 (shapes)        (+ paint    (regions,   or terrain field (near, deformable)     (palette of texture sets,
                  rules,      stitching,                                          paint weights, climate)
                  textures)   water)
```

## Use in a project

```sh
npm i github:AbstractOcclusion-gif/ThreeJSCustomLibraries#v0.2.0   # pin a tag; `three` is a peer dependency
```
```js
import {createWeatherSystem} from '@abstractocclusion/three-kit/weather';
import {createThreeWeather} from '@abstractocclusion/three-kit/weather/three';
```
Local hacking against a game: `npm link` here, `npm link @abstractocclusion/three-kit` in the game.

Register a standard or physical material with `view.addCloudShadowReceiver(material)` to shade it with the weather sun's cloud transmittance. The returned function detaches the material, and disposing the weather view detaches all receivers. Set `appearance.cloudShadowStrength` from `0` to `1` to blend the effect.

Three weather effects are drawn by the weather's own final draw, `view.render()`, and are off by default. `sky.flyThrough` marches the cloud layer per pixel so the camera can climb to it, cross it and look down on it (`sky.insideVisibility` and `sky.insideSunlight` set the look with the camera inside a cloud); the sky dome then shows a capture without the cloud layer, while lighting and reflections keep the clouds. `appearance.rainCurtains` hangs rain or snow under the cloud cells it falls from (`appearance.rainCurtainVisibility`). `appearance.lensRain` puts drops on the lens while it rains (`appearance.lensRainAmount`). A host that draws the scene itself instead of calling `view.render()` gets none of the three.

### World Creator

Open [World Creator](bench/world-creator/) to author and explore a side view of the world. The editor starts with authored basins. Choose a **Water experiment** and a **Water solver**, then press **Simulate** to inspect the volume balance. Rain and solver choices stay in the session. **Fluid cave** and the flow presets use the experimental WaterKit V6 solver with their own controls. Switching courses leaves the original document available through Undo.

Run `npm run build:world-creator` to create `dist/world-creator-offline/World-Creator.html`. Offline builds belong in `dist/`. The older V6.9O tablet snapshot remains available at commit `e4325a6`.

### Flyby

Open [Flyby 17 · Collioure D05](https://abstractocclusion-gif.github.io/ThreeJSCustomLibraries/bench/demo-flyby/) for free flight over Collioure and the Mediterranean. Press Fly and use the stick or arrow keys. Start on or just outside the stick and slide past the rim to keep steering. Drag the sky with another finger to orbit. Tap the four corners next to the camera to enter or exit fullscreen in supported browsers. The 120 Hz flight model supports rolls, loops, stalls and recovery. The Cessna can touch down, roll out and take off again. A hard impact can break the aircraft apart.

* **Settings → Drive Collioure** starts the Kenney SUV on the bridge. Follow the signed 9.3 km route through Port-Vendres to the northern approach to Banyuls. Use the radar button for the map. Steer with the left pad and hold Go on the right, or use the arrow keys. Slide down a pedal for less pressure. Hold Brake at rest to reverse. Tap AUTO to shift manually. Recover puts you back on the road and Fly returns to the aircraft. See the [Drive guide](bench/demo-flyby/assets/COLLIOURE.md#d05--living-vehicle) for controls, route limits and test commands.
* **Settings → Collioure glow** or **Port-Vendres glow** pauses the camera at 22:00 with 84% cloud cover. Tap Glow off to compare the same view, then Glow on and Watch to see the clouds pass over the lights. Adjust City glow on clouds under Weather → Light. Tap Fly to return to the aircraft.
* **Settings → Street lamps** takes you down to road level. Try Sea cliffs for a daylight pass along the rocks. The offline scenery combines IGN survey data with inferred lamp locations, procedural rocks and boat routes. See the [survey and rendering notes](bench/demo-flyby/assets/COLLIOURE.md).
* **Weather → Time** controls the UTC sky, star brightness, Milky Way and constellation guides. Try Orion at night for a clear view over the bay.
* **Settings → Aircraft** offers Cessna and Rustborn. Private builds with local models also offer the helicopter, S9 drone, UFO and F-14. Try the stick, rudder and throttle on the Cessna before starting. The camera button cycles through cockpit, tail, wing, nose, fly-by and chase. The cockpit instruments are part of the model. Read the HUD for live data.
* **Settings → Two joysticks** gives fixed-wing aircraft pitch and roll on the left, yaw and throttle on the right. With a vertical aircraft, use the left stick for movement and the right for yaw and lift. Release lift to return to 50%. Turn off Two joysticks for the single stick and slider.
* **Settings → Landing practice** offers Runway 36 for fixed-wing takeoff. With a vertical aircraft installed, try Rooftop 01, 02 or 03. Ease down or tap Land. Once parked, use Lift off.
* **Weather → Harbour shower · Rooftop 01** starts a simulated 64-second pass. Pause and compare Before (W01) with After (W05) at the same instant using B or the two buttons. Try Façade, Roofs, Pad or Bay, then Watch to let the weather play while the aircraft holds still. Fly returns to flight. With the helicopter, tap Land, then Stop engine for a quieter view. Start engine spins up in place. Lift off can also restart the rotor and waits for full speed.
* **Harbour weather · W05** enables the same track during free flight. The map shows its footprint. The selected weather preset sets background conditions. The moving shower adds cloud, rain, shadow, sound and gusts. Turn off Harbour weather to return to the background alone. Living Architecture still controls building details separately.
* **Lightning flashes** controls the strikes. The harbour track respects reduced motion and includes flashes at 15, 23, 32 and 40 seconds. Pause and tap the slider centre for the third strike. Thunder waits for sound travel during playback. Moving the slider cancels pending thunder.
* **Rain impacts and drips** adds splashes at nearby ground and roof contacts, drainage from building details and rings on the bay. **Wet surfaces and puddles** estimates wetness from the storm path and uses approximate sky and pad lighting reflections. Try Pad at 29 and 50 seconds to see accelerated drying. **Living wind** couples the front to foliage and Auto seas. Fixed sea states and manual heights retain their settings. The existing gust control governs aircraft response.
* **Settings → Cessna · Approaches** offers wing strike, nose dive, water impact and touchdown. Try slow motion, orbit the wreck and tap Retry. The optional volumetric fireball runs briefly on supported devices.
* **Settings → Cockpit · Rain** selects the Cessna, moves inside, selects Rain and enables Rain on glass. Drag the windshield to look around and release to centre the view. Use Weather → Storm for a stronger front. Small impacts depend on the angle between the camera and the incoming rain. The windscreen collects beads in aircraft space. Wind, speed and bank affect runoff. Turn Rain on glass off to leave only the airborne precipitation.
* **Settings → Côte Vermeille** jumps to Collioure, Cap Béar or the Albères. Choose Old town to fly between the château and bell tower, Treetops for a hillside pass or Surf to follow the breakers. Climb after the low passes. Buildings have contact geometry. Trees and small architectural details are visual scenery. Green on the radar marks land. The wind generates lift and sink over ridges. A three-second look-ahead warns of rising ground. See [regional terrain notes](bench/demo-flyby/assets/COLLIOURE.md).
* **Weather → Ocean** switches sea states and provides a 32 m sea skim. Auto follows weather wind. Hs is the combined significant wave height in metres. At the default wind scale, Clear has a 1.5 m/s breeze with gentle swell and fine ripples (Hs about 0.7 m). Storm has 20 m/s winds. Select Calm for a glassy surface. Expand Wave heights & tiling for independent wind sea and swell heights. Choosing a weather preset or changing the wind restores Auto. During flight the swell responds more slowly than the wind waves. Whitecaps also controls the shore foam.
* **Weather → Fog** starts in E · Climate. Choose Watch dawn to hold the aircraft and follow 05:00–09:00 in 36 simulation seconds. Tap Hold to keep the current hour. The humidity slider sets relative humidity at the weather preset's reference temperature. The temperature offset warms or cools the air at the same water content. Follow weather restores the defaults. The demo estimates moisture from the weather blend, searches for sheltered terrain and uses the morning horizon to delay local heating. This is a visual approximation. No live observations are required.
* **D · Zones** keeps the three authored banks from Flight 15D. Toggle Upper valley, Lower valley and Sea inlet to isolate the terrain-connected banks. Try Valley view at sunrise, or enable Sea inlet and choose Fly through the mist for a guided descent to 32 m and a climb back out. Tap Mist to compare with the original haze.
* **Fog → Performance lab** compares Off, the stock bank (A), an analytic layer (B), cached banks (C) volumetric zones (D) and procedural climate (E) from one held view. The optional scenery edge filter for C, D and E is suspended during this test.
* **Weather → FX** adjusts tone mapping, exposure, contrast, saturation, vignette, bloom, night glow and god rays on the scenery. Original restores Flight 13.1. Compare previews Original until you return to your edit or leave the panel. Save look stores one custom look locally where available. Load look recalls it. The aircraft and near weather are drawn separately. The Night look changes the grade only. Select midnight under Time to see warm window glow.
* **Weather → Time** selects an hour in 3-minute steps or jumps to sunrise, daylight, sunset or midnight. Selecting a time holds it. Auto time runs a full day in 12 minutes by default. Choose a duration or enter seconds. Auto weather works independently. Both switches start off, run during preview and flight, and freeze on pause.
* **Light** adjusts volumetric shafts. The sun and moon follow the weather clock. Cloud lighting and ocean shadows blend cached overhead, afternoon and sunset samples as the sun moves.
* **Settings** defaults to Auto and 30 FPS pacing. P90 shows the 90th percentile of recent frame intervals. Switch pacing off to measure headroom. Eco and Fine lock quality.
* **Settings → Sound mixer** adjusts master, music, engine, wind, weather and ocean. Press Fly to start the sound. Pausing, turning off Flight audio or hiding the tab pauses the song. The engine follows RPM, the slipstream follows airspeed and gusts, and low passes bring out the sea. Lightning strikes have distance-delayed thunder. See [music and recording credits](bench/demo-flyby/assets/audio/README.md).

The demo uses a reduced Gerstner spectrum with JONSWAP energy weights, variance-preserving tile blending on one band and four wind-driven slope scales. It does not require WebGPU. The optional weather layers and volumetric captureAir hooks let the final colour pass combine the scene, clouds and air. Near precipitation and a single instanced wet-glass draw follow the scenery composite.

Run `node scripts/build-flyby.mjs` after `npm ci` to build `dist/Flyby-17-Collioure-D05.html` for offline use. The script embeds any optional local models in `private-assets/flyby/` named in [fleet.js](bench/demo-flyby/fleet.js). The optional private Opel GT requires a separately supplied model. See the [model credits and licence](bench/demo-flyby/assets/COLLIOURE.md#d04--opel-gt-private-test). Keep those builds private. The gallery build excludes the private models and loads flight assets when Flyby opens.

[Plane](https://sketchfab.com/3d-models/plane-cedc8a07370747f7b0d14400cdf2faf9) by [osmosikum](https://sketchfab.com/osmosikum) is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The Cessna option uses a WebP-compressed derivative with adapted scale, glazing, tail pivots, yoke and propeller. The 840–2700 RPM range is visual tuning. This is a generic high-wing aircraft without type-specific aerodynamics.

[Stylized Interbellum Rustborn Plane](https://sketchfab.com/3d-models/stylized-interbellum-rustborn-plane-18148ea4dfec4038bf5c263d996a94c5) by Alexander Verbruggen is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The demo adapts its materials, orientation and animation. This model retains its own licence.

### Cumulus flight

Open [Cumulus](bench/cumulus/) from the Weather menu. Fly the route from Vista to Exit or use Free flight. Auto adjusts the cloud resolution and march steps based on sustained frame rate. Eco and Fine lock the lowest and highest budgets. The meter shows FPS, cloud buffer size and altitude.

The [bench setup](bench/cumulus/main.js) uses a separate import so the standard weather view never requests the two extra grids.

```js
import {loadCumulus} from '@abstractocclusion/three-kit/weather/cumulus';

const cumulus = await loadCumulus();
cumulus.setLight('daylight', system.day);
const view = createThreeWeather({...options, system, cumulus, sky: {...options.sky, flyThrough: true}});
```

Continue to update and render the view normally. Sample `cumulus.budget.sample(fps)` once per second. It returns true on a tier change. The cloud pass follows the tier automatically. Hosts can also cap their drawing buffer to `cumulus.budget.tier.pixels`. Call `cumulus.resetHistory()` after camera cuts and dispose the view and then the caller-owned volume on teardown.

The repeating field stores signed distance, ambient exposure and two baked sun directions. Switch between `daylight` and `sunset` with `setLight`, which fixes the day clock to the matching sun. Nearby turbulence comes from a second, smaller volume. Use the standard sky for continuous time of day or evolving cloud coverage. To regenerate the shipped assets offline, run `python tools/cumulus/rebuild.py` with NumPy, SciPy, g++ with OpenMP and gzip installed.

## Photos and video

Open **Capture** in [Destruction](bench/destruction/) or [Fire](bench/fire/). Choose a photo size and PNG, JPEG or WebP, then **Save photo**. **Include UI · HUD** adds the demo heading and live counters. Controls and other page elements stay out of the picture. **Record WebM** and **Stop and save** appear when the browser supports video.

```js
import {createCapture} from '@abstractocclusion/three-kit/capture';

const capture = createCapture({renderer, scene, camera, drawUI(ctx, w, h) {
  ctx.fillStyle = 'white';
  ctx.font = 'bold 24px system-ui';
  ctx.fillText('Flight', 32, 48);
}});

// Call between frames. The view and pixel ratio are restored before encoding finishes.
const photo = await capture.still({width: 3840, height: 2160, format: 'JPEG', quality: .92, ui: true});
```

Stills redraw the current pose once at the requested pixel dimensions. A perspective camera keeps its vertical field of view, so a portrait crop shows less of the scene horizontally. High resolutions can stall the live loop. Start at HD on mobile. Limits include the GPU viewport, renderbuffer and a 16 megapixel budget. Call from the default WebGL framebuffer outside XR. A custom synchronous `draw()` can run a final post pass if the host also manages its targets. Avoid advancing the simulation inside it. A static viewer should redraw its normal view after resizing.

For silent real-time clips, call `capture.frame()` immediately after each normal render. Start with `const clip = capture.record({fps: 30, ui: false})` if `capture.videoSupported`. Later call `capture.stop()` and await `clip` for the WebM Blob. Frame rate depends on live rendering. Video keeps the initial canvas size, letterboxing after a resize. Stop before taking a still. Call `capture.dispose()` on teardown. The shared `captureControls(gui, {renderer, scene, camera, name, status})` helper supplies downloads and an optional HUD from the demo title and a live status callback.

## Modules

| Module | Entry | Bench | Status |
| --- | --- | --- | --- |
| Capture (high-resolution stills, optional HUD, live WebM) | `three-kit/capture` | Destruction, Fire | ✓ |
| core (environment contract, lighting hook, sky, hash, value noise, triplanar GLSL, fixed step, presets, validation) | `three-kit/core` | — | ✓ |
| stage (basic sky, sun, ambient, ground and environment for standalone use) | `three-kit/stage` | every module page | ✓ |
| weather & sky (sim + Three adapter + dev panel; height fog banks, cloud shadows, sun rays through cloud, rainbow, wind streaks and debris, fly-through clouds, rain curtains, rain on the lens) | `three-kit/weather`, `/weather/three`, `/weather/dev-panel`, `/weather/cumulus` | `bench/weather/`, `bench/cumulus/` | ✓ |
| particles (puffs, chips, prefabs, wind streaks; water spray: sheets, sprites, droplets, impact splash, depth binding, precipitation) | `three-kit/particles`, `/particles/water` | `bench/particles/` | ✓ |
| fire (ignition, heat spread, fuel; flames from a small 2D fluid solver) | `three-kit/fire`, `/fire/visual` | `bench/fire/` | ✓ |
| water (channel and pond surfaces, waves, ripples, flow bake, foam layer, freezing and ice; ocean surface) | `three-kit/water` | `bench/water/`, `bench/pond/`, `bench/ocean/` | ✓ |
| WorldKit (world documents, simulation and Three.js presentation) | `three-kit/worldkit`, `/worldkit/three` | `bench/world-creator/` | V6 fluid optional |
| sound (streaming music, positional emitters and mixing) | `three-kit/sound`, `/sound/three` | `bench/sound/` | ✓ |
| water section (water as volumes in a side-on section: basins, spills with their falling water, a volume ledger; pure simulation) | `three-kit/water-section` | `bench/water-section/` | batch 1 |
| flocking (instanced fish and schooling) | `three-kit/flocking` | `bench/flocking/` | ✓ |
| weathered surfaces (wetness, runoff streaks, snow, puddles, rain rings, tracks, albedo anti-tiling) | `three-kit/surface` | `bench/terrain/` | ✓ |
| terrain (relief recipes, biomes, stitched worlds with water, camera-centred LOD rings, deformable field with 3D snow, terrain-driven texture layers, CC0 texture catalogue, footprints; Cannon colliders and the contacts tool in its own entry) | `three-kit/terrain`, `/terrain/textures`, `/terrain/physics` | `bench/terrain/` | ✓ |
| vegetation (grass with per-instance tint, specimens, procedural meadow tree, generated free assets, Synty loader code) | `three-kit/vegetation` | `bench/vegetation/` | ✓ |
| leaved trees (instanced lobed crowns + leaf cards, JSON profiles) | `three-kit/trees` | `bench/vegetation/` | ✓ |
| rocks (seeded stones, boulders, scatter and cliff runs) | `three-kit/rocks` | `bench/rocks/` | ✓ |
| boundaries (runs → hedges/fences/walls/electric lines, JSON layouts) | `three-kit/boundaries` | `bench/boundaries/` | ✓ |
| lighting (light probes: ambient light that follows the ground; light rig: point and spot lights for hook materials, with their shadows; cascaded sun shadows for both paths; light tinted through transparent meshes; volumetric light) | `three-kit/lighting` | `bench/lighting/` | ✓ |
| liquid metal (a mirror ball with swell, rings and magnet spikes) | `three-kit/liquid-metal` | `bench/liquid-metal/` | ✓ |
| plasma (threads on magnetic field lines, aurora, living electric arcs, falling sparks, current round cables) | `three-kit/plasma` | `bench/plasma/` | ✓ |
| cable (articulated rope on cannon-es, tube view) | `three-kit/cable` | `bench/cable/` | ✓ |
| destruction (rigid structures, impact fracture, overload detachment) | `three-kit/destruction`, `/destruction/three` | `bench/destruction/` | ✓ |
| camera (director, rigs, bullet time, replay, collision, post, panel) | `three-kit/camera` | `bench/camera/` | ✓ |

### Standalone: what each entry needs

Every entry imports on its own (`tests/isolation/` checks it). A module imports only `core` and the lower modules listed here;
everything in the last column is optional and has a calm, clear-noon default.

| Entry | Also imports | Peer dependencies | Optional inputs |
| --- | --- | --- | --- |
| `core`, `stage` | — | three | — |
| `weather` | — | none (pure simulation) | — |
| `weather/three` | `particles/water` precipitation (rain, snow) | three | `assetBaseUrl` or `...bundledWeatherAssets()` |
| `particles` | — | three | `environment` (option or `setEnvironment`), `assets` sheets |
| `particles/water` | — | three, passed in as `THREE` (motes and the spray pump import it) | `environment` (`spray.setEnvironment`, `precipitation.update`), `assets` |
| `fire` | — | none | `environment` (option or `setEnvironment`): wind pushes the spread |
| `water` | `particles/water` spray pump (the boat) | three | `sky` hook, `environment` (`ocean.setEnvironment`, `proceduralSky().setEnvironment`) |
| `water-section` | — | none (pure simulation) | — |
| `flocking` | — | three | `modelsUrl` / `models`, `surfaceHeight` / `floorHeight` callbacks |
| `surface` | — | three | — |
| `terrain` | `surface` | three (`/terrain/physics`: cannon-es) | `lighting` hook (coast), water `shoreBinding` |
| `vegetation` | — | three | `environment` (`setEnvironment` on grass and specimens, or per call in `update`) |
| `trees` | — | three | `lighting` hook, `environment` (`setEnvironment`) |
| `boundaries` | `trees` (hedges) | three | `lighting` hook, `environment` (`setEnvironment`), `assets` |
| `lighting` | — | three | a ground `{heightAt, colorAt}`, the `lighting` hook |
| `liquid-metal` | — | three | a cube picture of the scene (`setMirror`) |
| `plasma` | — | three | — |
| `cable` | — | three, cannon-es | `environment` (`setEnvironment`) |
| `destruction`, `destruction/three` | cable physics and view for structural rigs; chips and puffs for views and debris | cannon-es; three for the view; optional caller-supplied Jolt | catalogue URL for authored assets |
| `camera` | — | three | load `three-kit/camera/panel.css` when you use `createCameraPanel` |
| `ui` | — | none | load `three-kit/ui/theme.css` |

`particles/water` takes `THREE` as an argument (rather than importing it) so its tests can inject a fake loader.
Conventions:
- `update(dt)` is the per-frame call, with variable frame time. `step(dt)` advances exactly one fixed physics step (boat,
  buoyancy, spray pump, sim-window, sphere interactor); drive it with `createFixedStep`. Cable's `beforeStep` / `afterStep`
  wrap the host's own `world.step`. Fire, chips, puffs and prefabs expose `tick` as an alias of `update`.
  Destruction views and debris effects also expose `tick(dt)` to advance effects. The camera director's `tick(dt)`
  returns the time scale.
- Hooks: a tool tells what it does through `subscribe(listener)`, which returns the unsubscribe function, with events typed
  `module:event` (`terrain:crater`, `vehicle:track`, `character:land`, `floor:fractured`, `masonry:facade-revealed`,
  `coast:height-field`, `puzzle:changed`, …). A callback option (`onEvent`, `onChange`, `onFacadeReveal`, `onHeightField`)
  is its first listener. Per-sample callbacks on hot paths stay plain callbacks: `onSample` (a field's changed heights)
  and `onDeposit` (spray droplets landing). Mixed demos wire tools together only through these hooks.
- A factory's options have exported `*_DEFAULTS` (or presets) a host can read, show in a panel or spread.
- Most `create*()` factories return plain objects. Use `new` for classes such as `LeavedTrees`, `OceanCoastTerrain`,
  `Motes`, `SprayPump`, the ocean internals and the weather simulation's `Weather` / `DayCycle`.
- Asset-loading factories such as `createPuffs`, `createParticlePrefab`, `createFishFlock`, `createDebrisFX` and
  `loadPartLibrary` return promises.
- Objects that react to the environment take it with `setEnvironment(env)` and hold it by reference; some also accept it
  as a creation option or per call. The exception is `createPrecipitation`, which reads it per call in
  `update(dt, environment, position)` (the weather adapter drives it).

### Basic stage

`createBasicStage({scene, sky = true, ground = true, shadows = false, ...STAGE_DEFAULTS})` from `three-kit/stage` gives a
module what it needs to be seen alone: a clear gradient sky, a sun, an ambient light, a flat ground, the default lighting hook
and an environment kept in step with them. It returns `{environment, lighting, sun, hemi, sky, skyUniforms, ground}` and
`setSun(elevationDegrees, azimuthDegrees)`, `setLight(level)` (1 = clear noon), `setWind(speed, headingDegrees, gust)`,
`update(camera)` once per frame, and `dispose()`. Pass `sky: false` or `ground: false` when the host has its own.
`setGround(albedo, share = 1)` turns on the ground bounce: the ambient light from below becomes what a ground of that colour
returns of the sun and the sky (`groundBounce()` in `three-kit/core`), in the hemisphere light, the environment and the hook
alike; `setGround(null)` restores the fixed colour. A terrain gives its colour with `terrainGroundColor()`.

### Environment contract

`createEnvironment()` from `three-kit/core` is the one optional input the reactive modules share. It is plain data owned by
whoever drives the scene: the weather adapter fills `view.environment` each frame, the basic stage fills its own, or a project
fills one by hand. Modules read it and never write it.

| Field | Meaning |
| --- | --- |
| `wind.x`, `wind.z`, `wind.speed` | horizontal velocity the air moves toward, m/s, and its length (`setEnvironmentWind(env, speed, headingDegrees)`; 0° = +X, 90° = +Z) |
| `wind.gust` | 0..1 turbulence share; the weather adapter leaves it to the host |
| `sun.direction`, `sun.color` | unit vector toward the key light (the moon at night); colour × intensity, as a DirectionalLight |
| `ambient.sky`, `ambient.ground` | colour × intensity, as a HemisphereLight |
| `light` | relative scene light for unlit things such as sprites: white at clear noon |
| `daylight`, `rain`, `snow` | 0..1 |

### Fixed step

`createFixedStep({step = 1/120, maxSteps = 6})` from `three-kit/core` drives physics that must not see a variable frame time
(cable, destruction, buoyancy). `advance(dt, run)` calls `run(step)` once per whole step owed, keeps the remainder for the next
frame and returns the number of steps; a slow frame runs at most `maxSteps` and drops the rest. `reset()` clears the remainder.

### Lighting hook

Custom ShaderMaterials in the lib take `lighting: {glsl, uniforms}` (see `src/core/lighting.js`): the GLSL defines
`shade(albedo, n, sunVisibility, ao, wrap)` and `applyFog(color, viewDistance)`. The default is sun + hemisphere + linear fog;
`syncLighting(uniforms, {sun, hemi, fog})` drives it from ordinary Three lights, e.g. the ones the weather adapter animates.
Water materials take a `sky: {glsl, uniforms, defines}` hook the same way (`proceduralSky()` from `src/water/sky-binding.js` is the default).

**Two lighting paths, one result.** Standard materials (terrain, surfaces) are lit by Three: scene lights, shadows, fog,
tone mapping and the scene's environment map. A custom ShaderMaterial cannot use those, so it takes the hook, which also
carries a clear-noon sun and sky of its own: that is what lets a module run alone, with no stage and no lights. The hook
speaks Three's units (colour x intensity) and its `shade()` is Three's diffuse term, so the same colour under the same
lights looks the same on both paths. What the hook does not receive is Three's shadow maps and the environment map (sky
reflections, image-based ambient). Point and spot lights reach it through the [light rig](#light-rig), the shadow of the
sun through the [sun shadows](#sun-shadows); without them, a host that adds those lights only its standard materials.

**Ambient by place.** `createLighting({ambient: {glsl, uniforms}})` swaps the hook's ambient light (the hemisphere, the
same everywhere) for one that depends on the position: the GLSL defines `vec3 lightAmbient(vec3 n, vec3 worldPosition)`.
The hook then also defines `LIGHT_SHADE_AT` and `shadeAt(albedo, n, sunVisibility, ao, wrap, worldPosition)`, which the
lib's materials call when it is there. The basic stage passes it on: `createBasicStage({scene, ambient})`.

### Light probes

`createLightProbes({ground, ...LIGHT_PROBE_DEFAULTS})` from `three-kit/lighting` is that ambient. A grid of probe columns
(32 x 32, 4 m apart, 4 probes each from 1 m to 64 m above the ground) follows a focus: `update(x, z)` once per frame
measures a few of the columns that came into the grid. Each probe holds the share of the sky seen from there and the
colour of the ground under it, so a surface takes a dimmer sky at the bottom of a valley and, from below, the light its
own ground sends back. `ground` is any `{heightAt(x, z, cell), colorAt(x, z, target)}`; a terrain world gives one with
`terrainLightGround({world, palette, appearance})`. Only the ground blocks and returns light: objects receive it.

```js
const probes = createLightProbes({ground});
const stage = createBasicStage({scene, ambient: probes.ambient});   // hook materials: stage.lighting
probes.applyTo(standardMaterial, stage.lighting);                   // lit Three materials
// each frame: stage.update(camera); probes.update(focus.x, focus.z);
```

`probes.strength.value` (0..1) is their share in the ambient: 0 is the plain hemisphere. `probes.refresh()` measures
everything again after the ground changed. The probes hold no light, so the sun and sky can change freely.

### Light rig

`createLightRig({capacity})` from `three-kit/lighting` gives the hook the point and spot lights of a scene. A light stays
a Three `PointLight` or `SpotLight`: Three lights its own materials with it, the rig gives the same light (units, distance
falloff, cone) to the hook through `shadeAt()`, so both paths match. Modules that own a light expose it (`fire.light`).

```js
const rig = createLightRig();
const stage = createBasicStage({scene, lights: rig.lights});   // or createLighting({lights: rig.lights})
const remove = rig.add(pointLight); rig.add(spotLight);
// each frame, after the lights moved: rig.update(camera.position);
// rig.add(lamp, {keep: true}): never the one left out. rig.update(focus, most): the hook reads fewer than it can hold.
```

The hook reads `capacity` lights at once (8 by default). With more in the rig, `update(focus)` keeps the ones that count
most at the focus (luminance over squared distance); hidden and dark lights are left out.

**Light shadows.** `createLightRig({shadows: {renderer, ...LIGHT_SHADOW_DEFAULTS}})` gives the rig a second depth atlas for
its lights: a spot light draws its cone into one tile, a point light a cube into six. `rig.add(light, {shadow: true})`
(or `rig.setShadow(light, on)`) makes a light cast; `casters` (4) cast at once, the ones that count most at the focus.
Hook materials get the shadows with the lights; lit Three materials with `rig.applyTo(material)`. Each frame, after
`rig.update(focus)`: `rig.renderShadows(scene)`. A new caster is drawn at once, the others `perFrame` (1) at a time in
turn. `rig.shadows.settings` is live (`strength`, `softness`, `normalOffset`, `depthBias`, `perFrame`, `range`: how far the
shadow of a light without a cutoff distance is drawn). The flag is the rig's own: Three's `castShadow` is left alone.
A light and casters that never move need `renderShadows` once only. `smooth: true` (set at creation) reads the atlas
through the GPU's depth compare: an edge is a ramp a texel wide, never a step, for a wide soft shadow seen from close
on small tiles; a shader written by hand takes the same read with `lightShadowGLSL(casters, translucent, true)`.

### Sun shadows

`createSunShadows({renderer, ...SUN_SHADOW_DEFAULTS})` from `three-kit/lighting` is the kit's own cascaded shadow map,
read the same way by both lighting paths. The view is cut into `cascades` slices (4), each drawn from the sun into one
tile of a depth atlas (`resolution` 1024 texels a tile) out to `distance` (150 m). Each slice is wrapped in a sphere and
its light camera moves by whole texels, so shadows neither change size when the view turns nor crawl when it moves. A
surface reads the finest cascade that holds it and gives way to the next near the edge of its tile.

```js
const shadows = createSunShadows({renderer});
const stage = createBasicStage({scene, sun: shadows.sun});   // hook materials; or createLighting({sun: shadows.sun})
shadows.applyTo(standardMaterial);                           // lit Three materials
// each frame, before the scene is drawn: shadows.render(scene, camera, environment.sun.direction);
```

Casters are the meshes with `castShadow`, drawn with their `customDepthMaterial` when they have one (cutout, wind). The
sun is a direction: the Three directional light that points the same way is the one shadowed, and it must not cast
Three's own shadow too (`castShadow = false`, the stage's default). `shadows.settings` is live (`strength`, `softness`,
`distance`, `lambda`, `blend`, `normalOffset`, `depthBias`, `debug` to tint the cascades); `every` is how many frames each
cascade waits between two draws (`[1, 1, 2, 4]`). A ground mesh casts with `shadowSide: THREE.FrontSide`.

### Tinted light through glass

With `translucent: true` (`createSunShadows({renderer, translucent: true})`, `createLightRig({shadows: {renderer,
translucent: true}})`) a transparent mesh with `castShadow` casts as coloured glass instead of nothing. Each tile of the
atlas is drawn a second time, behind the opaque depth: every pane multiplies what it lets through,
`(1 - opacity) + opacity x colour` (its colour, map and opacity), into the colour of the atlas, which also keeps the depth
of the nearest pane. A surface behind that depth takes the tint with its shadow, on both lighting paths, with no pass of
its own. The atlas then holds half-float colour, so it is off by default. A surface between two panes takes the tint of
both.

### Volumetric light

`createVolumetricLight({renderer, sun, rig, ...VOLUMETRIC_DEFAULTS})` lights the air. One pass marches each view
ray through a thin fog (`density` per metre, optionally thinning with height) and adds up what the air sends toward the
camera: the sun through the cascades (shafts between the shadows, tinted by glass), the rig's point and spot lights
(cones and halos, with their shadows) and the sky. `anisotropy` is how much the air scatters onward: bright looking
into a light. The march runs at `scale` (0.5) of the screen with `steps` (24) samples to `distance` (150 m) for the sun and
the sky; each of the rig's lights gets `lightSteps` (8) samples of its own on the stretch of the ray within its cutoff
distance, where it actually lights the air, and brings `lightDensity` of air with it (thinning toward the cutoff by
`lightDensityFalloff`), so beams and halos show even with `density` 0. The result is laid back over the scene along its depth edges, smoothed
over the dither that hides the steps. `sun` (one [sun cover](#sun-covers) or a list) and `rig` are both optional.

```js
const volumetric = createVolumetricLight({renderer, sun: shadows.sun, rig});
// each frame, after the shadows, in place of renderer.render(scene, camera):
volumetric.render(scene, camera, environment);   // core environment: stage.environment, view.environment
```

It draws the scene into its own target first, so the canvas antialiasing does not apply to that frame; a pass that
already holds the scene hands it over instead: `render(scene, camera, environment, {color, depth})`. Every setting is
live in `volumetric.settings`.

**In a chain of passes.** `capture(scene, camera, environment, input)` draws the same frame into a texture of the pass
and returns `{color, depth, airLit: true}`, the input the next pass takes: `view.render(volumetric.capture(...))` lets the
weather draw its fog bank and rainbow over it, and leave the sun's shafts to the volumetric pass. The air ends at the
water: an input with `waterPlane` (and `waterDistance`), as the water composites give, stops the march there.

### Sun covers

Everything that stands between the sun and a place is a sun cover: `{glsl, uniforms, read, air?}` (`src/core/lighting.js`).
`createLighting({sun})`, `createBasicStage({sun})`, `createVolumetricLight({sun})` and water
(`createChannelSurface({sun})` and `createOceanSurface({sun})`) take one or a list, and multiply them. The kit has
two: `shadows.sun` (the sun shadows) and `view.sunCover` (the weather's clouds, from its cloud shadow map).

```js
const sun = [shadows.sun, view.sunCover];
const lighting = createLighting({sun});                          // trees, hedges, coast: shaded by both
const volumetric = createVolumetricLight({renderer, sun});       // shafts under the clouds and between the casters
```

Pass `environment: view.environment` to `createLighting` to share the live key light and hemisphere values.
Water keeps the sky's astronomical sun for glints and refraction. Pass `sky: view.uniforms` (or a procedural
sky's uniforms) to `createWaterlineComposite` to share those values with the underwater pass.

### Light slots

A lit Three material has one light loop, so two features that each rewrite it cannot share a material.
`addLightSlot(material, slot)` from `three-kit/core` is the one place that extends it: grass backlight, weather cloud
shadows, the light probes, the sun shadows and the light shadows each add a slot, in any order, and get it back out with the function it returns.

## Bench

```sh
npm i && npm run dev        # opens /bench/
npm test                    # node --test
```

### Particles and licensed sheets

`createPuffs(scene, {assets})` and `createWaterSpray({..., assets: {assetBaseUrl, sheets, dropletUrl}})` take optional asset
sources; without them puffs use the bundled SVG masks and the water sprites a generated soft disc. The water particle entry
also exports suspended motes and precipitation. WebAquarium's full pond and ocean emitter systems stay in the original scenes.

`createParticlePrefab` bundles original 4×4 flame, smoke, and dust flipbooks. The sprite shader blends adjacent
frames over each particle's lifetime and maps the flame sheet's red channel to a heat color ramp.
Smoke and water mist use animated 3D noise for billowing density and softer silhouettes.
Custom puff sheets can opt into lifetime playback with `{url, cols, rows, animate: true}`. Frames run left to right,
top to bottom, and use RGBA with coverage in alpha. Sheets without `animate` still select a fixed frame by index.

### Water

`createChannelSurface({renderer, scene, camera, sky, ripples, obstacles, flow, foamTexture?})` and
`createOceanSurface({renderer?, sky, geometry?, laceTexture?, settings})` draw the sky through the `sky` hook from `sky-binding.js`:
`skyFromWeather(view)` shares the weather adapter's dome, `proceduralSky()` is a static gradient with a sun you drive, and
`customSky({glsl, uniforms})` takes your own `sky(dir, sunMul)`. Foam and whitecap tiles are generated (`foam-texture.js`); pass
your own textures to override. `createRipples` / `createFlowBake` take `{origin, size, cell}` grids and `ripples.mask(isWet)`
takes a callback. `createFoamLayer` keeps the foam that impacts and falls leave on a surface, `createWaterFreeze` and
`createIceLook` freeze it over, and `createImpactSplash` (`three-kit/particles/water`) throws the splash of something hitting it.

For level water, set `settings.planarReflection = {...POND_REFLECTION_DEFAULTS}` on the channel surface to
capture mirrored scene geometry. `createWaterlineComposite(renderer, {caustics: surface.lighting})` can render a perspective view across the
waterline. Pass the water height at the eye's horizontal position and optional surface slopes to
`composite.render(scene, camera, {height, slopeX, slopeZ, waterType})`. The optical presets come from WebAquarium.

With a WebGL2 renderer, the ocean runs WebAquarium's FFT cascades and camera-following clipmap.
Use `ocean.update(dt, windSpeed, camera.position, windHeading)` before drawing; with `ocean.setEnvironment(env)` the wind arguments may be left `undefined` and come from the environment. For scene optics, render
`ocean.captureScene(scene, camera)` and `ocean.captureWater(waterScene, camera)`, then pass both targets
to `composite.renderLayers`. Use `SurfaceProbes` to sample the same waves for the waterline or buoyancy.
Optional `wake: {}` enables the moving ripple window and hull footprints, and `caustics: {}` enables the
projected sunlight map. With `exclusion: true`, register a hull's lid and shell with `ocean.exclusion.add`.
`captureScene` takes `excludeHulls` to toggle the depth mask. `FoamTrail` renders a stern ribbon or paints foam into the
wake field after `ocean.update`. The Ocean coast demo (`bench/demo-ocean/`) exercises both with WebAquarium's original motorboat
when its assets are staged; the Ocean page (`bench/ocean/`) shows the surface alone on the basic stage.
`ocean.setShore(heightAt, bounds)` accepts a terrain height callback, while
`ocean.shoreBinding` lets a terrain material sample the wave and wet-sand inputs. Weather can run its
existing fog and sunlight pass over host-provided color, scene depth, and water distance textures.

The Pond bench uses the channel surface with Glider 2's waterfall sample and the Fishing pond's wind wave tuning.
Set waterfall flow to zero to inspect a still pond. Without weather, its air temperature slider drives the ice. Click for one ripple, hold to pulse, or drag to leave a trail.
The `Water → Underwater light` folder controls caustics and shafts. With `bedCaustics: 'material'`, bind submerged
lit materials through `surface.lighting.bindBedMaterial(material)` to receive projected caustics. Pass a list of
`lightOccluders` to include mesh shadows in the shaft pass.

Run `npm run stage:webaquarium` to bring the sibling WebAquarium project into the local bench. Supply
`WEBAQUARIUM_ROOT` or pass its path after `--` if it is elsewhere. Aquarium and Fishing load the original browser
scenes with their renderer, game data, and dev panels. Use `npm run dev` to view the staged scenes locally.
The build omits the staged game and licensed assets.

### Flocking

`createFishFlock({bounds, counts, surfaceHeight?, floorHeight?})` from `three-kit/flocking` loads
WebAquarium's fish meshes, instanced swim animation, and schooling behavior. Add the returned
`group` to a scene and call `update(dt)`. Water and terrain heights are optional host callbacks.
The Flocking page (`bench/flocking/`) shows a school in a swim volume; the two demos put fish in water.

### Fire

`createFireSystem({spreadRadius, cooling})` runs independently of Three.js. Register an object with
`system.add({position, ignitionHeat, burnSeconds, heatOutput})`. Position is a live object with `x`, `y` and `z`
coordinates. Call `object.ignite()` to start a fire and `system.update(dt)` with elapsed seconds to advance it (`tick` is kept as an alias).
Read `object.phase` (`unlit`, `burning`, or `burned`) and the normalized `heat` and `fuel` values to drive visuals.
Burned objects stay burned until `system.reset()`. `createFireVisual` from `three-kit/fire/visual` draws a fire: its flames
come from a small 2D fluid solver (`src/fire/fluid.js`) shown on crossed planes, with `createFlameLook()` for the look. The bench uses the shared fire and smoke particle sheets.

### Destruction

The destruction module includes the rigid Pratt bridge, bendable assemblies, pre-fractured masonry and timber, and
structural cable rigs from Glider 2. For the rigid path, step your Cannon world, call `system.update(dt)`, then update
`createThreeStructureView({system, scene})`. The rigid system emits `member:fractured` and `member:detached` events.
`createAssemblySimulation(options)` owns its clock and world through `advance(seconds)`. It uses Cannon by default,
or accepts a driver created with `createJoltDriver(J)` or `createJoltClusterDriver(J)` and a caller-initialized Jolt module.

Serve the files in `assets/structures/` together and pass the manifest URL to `loadPartLibrary(url)` from
`destruction/three`. The catalogue includes 88 authored parts, their GLBs and fracture definitions, and the shared
atlases. The library owns loaded asset resources. Dispose views and debris bindings before the asset library.
**Trusses.** `createTrussAssembly({module, count, path})` bolts steel modules together along a path and returns an ordinary
structure definition in metres, so the simulation, its drivers and its views take it as it is. `TRUSS_MODULES` holds the
modules (box girder, bridge girder, pierced plate girder, tower section, light girder), `straightPath`, `archPath`,
`ringPath` and `towerPath` the usual paths. `createTrussGeometry(definition, {detail})` draws the real steel: riveted
chords, paired angles, gussets, sleeves at the splices, pierced plates. `createThreeTrussView({system, scene})` puts that
steel on a running simulation. `applySteelFinish(material, {rust, wear, dirt, paint})` paints and weathers it, on any standard
material, and returns its live settings. Bench: `bench/trusses/`, a mixed page: the steel under the kit's weather, shadows, lamps,
lit air and post, with cables hung inside and a trip through it.

Run `npm run build:catalogue` to validate exports and regenerate the manifest after authoring changes.

Open `/bench/destruction/parts.html?house=brick-cottage` for the catalogue, house, and staircase bench.
The cottage defaults to clustered Jolt. Append `&backend=cannon` for the Cannon reference. Click to fire a physical
impactor, toggle the facade, and use **Rebuild** to reset. The Blender extension lives in `tools/blender/`.

### Vegetation

`createGrassField({scene, geometries, map, color, placements, tileSize, flatColorMix})` — placements may carry `tint: [r, g, b]`
(linear) which becomes `instanceColor`. `createSpecimens({scene, parts, atlas, atlasRects, placements, profiles})` instances one
batch per kind with sway / flutter / contact sweep. `createProceduralMeadowTree(reference, {width, depth, crownHeight,
asymmetry})` and `createProceduralMeadowBush(reference)` build bark and leaf-card parts for it. The bush has several stems
rooted at ground level and works with the specimen `bush` motion profile. `createFreeVegetation()` supplies a generated atlas,
grass clump LODs and a shared plant reference; `loadSyntyVegetation({baseUrl})` / `createSyntyVariantLoader({baseUrl})` load a
private prepared pack (SYNTY.md).

### Leaved trees

`new LeavedTrees({scene, profile, lighting, leafTexture?, leafRect?, cellSize, sampleGround, canopy?, nearHole?})` then
`place(items)` with `{x, z, h, r, yaw?, tint | tint8}`; one InstancedMesh per 80 m cell and silhouette variant. `profile` is
`'tree'`, `'bush'` or a JSON object (see `presets/trees/*.json`); `setProfile()` rebuilds in place. The
material owns its shader and takes the `lighting` hook; the canopy sun-visibility map and the near dither hole are opt-in
defines. Hedges are the bush profile placed along a run.

### Boundaries, cable, camera

**Cable finish.** A cable is wound, not smooth: its preset's `finish` (`wire`, `conductor`, `rope`) draws strands, wires, grooves
and dirt on the tube, and `createThreeCableView({cable, scene, sockets: true})` closes its ends with cast sockets.
`applyCableFinish(material, {radius, finish})` does the same on any mesh whose uv is (turns round the cable, metres along it).
Both finishes are built on core's `addSurfaceFinish(material, {key, uniforms, declarations, code})`.

**Without a physics engine.** `createVerletCable({from, to, preset, slack, floor})` hangs a cable on the Verlet rope of the Unveil
puzzle (`createVerletRope`): `step(dt, environment.wind)` sways it, its ends follow the two points you move, `release(end)` drops
it, and at rest in still air it costs nothing. `createThreeCableView` draws it like any cable. Keep `createCable` (cannon-es) for
cables that must pull on bodies or break under load.

`createBoundaries({scene, assets, lighting, sampleGround})` turns validated runs (`layout.js`) into scene objects: `hedge` is
leaved bushes by default (`LeavedTrees`, bush profile, `hedgeOptions`), `fence`/`wall` repeat a `{model, length}` module
(procedural fallbacks included), `electric` places utility poles and sagging conductors. `createCable({world, endpoints,
length, preset})` needs `cannon-es`, the optional peer dependency also used by destruction. The camera module is unchanged
from Glider: `createCameraDirector`, `createFollowRig`, `createOrbitRig`, `createReplay`, `createCameraCollision`,
`createCameraPost`, `createCameraPanel`. The panel's styles are not imported by the module (it stays plain ESM): load
`three-kit/camera/panel.css` yourself, as with the UI tool's theme.

### Terrain

The [Terrain bench](bench/terrain/) is one tool: build a world from biomes, edit relief, paint rules, textures and material
live, fly over it, roll test balls on it. Its second page, Surface effects, is the small fixed field used to tune tracks,
snow, rain and puddles. Source: `src/terrain/`.

| File | What it gives |
| --- | --- |
| `relief.js` | `createRelief(seed, recipe)`: a `heightAt(x, z)` sampler from a list of shapes applied in order. `RELIEF_SHAPES`: base, rolling, ridged, eroded, micro (fine ground relief), warp, plateau, dunes, terraces, valley, river, island. `heightAt(x, z, cell)` leaves out the detail a mesh of that cell size cannot show. `reliefShape(name, overrides)` makes an entry. |
| `biomes.js` | A biome is plain data: a relief recipe, the paint rules and one catalogue texture set per role. `TERRAIN_BIOMES` (twelve presets), `cloneBiome(id)`, `validateBiome(biome)`. |
| `corridor.js` | A world as a corridor: `createTerrainWorld({..., corridor: {width, shoulder, wall, floor, floorRelief, bend, bendScale, length, endRamp, sectionMin, sectionMax, sectionBlend, sections}})` (`CORRIDOR_DEFAULTS`, `CORRIDOR_FIELDS`). A floor runs along +Z with bends and the ground rises on both sides: `wall` 0 is a path through open country, a high wall on narrow sides a closed canyon. `length` 0 is endless both ways; with a length it runs from z = 0 and, with walls, is closed at both ends. The biomes follow one another in sections along the route, drawn by `weight` and by each biome's `next` list (the ids that may follow it), or in a fixed `sections` order. The valleys and rivers of the biomes follow the corridor's route. `world.corridor` gives `routeX(z)`, `sectionAt(z)` and `length`. |
| `world.js` | `createTerrainWorld({seed, biomes, regionSize, blend, wander, map, water, waterLevel, climateSize, climate, climateAt})`: biomes laid out in regions, drawn from the seed or placed in `map`, with relief and paint blended across wandering borders. The draw follows rules: each biome has a `weight` (how common) and an optional `climate` `{temperature: [min, max], moisture: [min, max]}` (0..1); a region takes a biome that lives in its climate, or the nearest one. The climate is the world's own seed noise (`climateSize` m wide zones); `climateAt(x, z)` lets a host supply its own, `climate: false` draws by weight alone, and a biome without a climate lives anywhere. Endless: nothing is stored, any (x, z) can be asked. `heightAt`, `paintAt`, `sampleAt`, `palette`, `waterLevel`. |
| `terrain-rules.js` | The paint rules. They read the terrain itself (slope and hollow-or-ridge over fixed distances, `PAINT_REACH`; the shaded side; a moisture built from them; standing water) and return one weight per role (`TERRAIN_PALETTE_ROLES`: grass, rock, snow, mud, forest, scree, soil), sand and moisture. Settings: `TERRAIN_PAINT_DEFAULTS` / `TERRAIN_PAINT_FIELDS`. |
| `clipmap.js` | `createTerrainClipmap({world, createMaterial, levels, cells, cellSize})`: the far terrain. Camera-centred rings whose cells double from ring to ring (25 cm to 16 m, 4 km across by default). `update(x, z, maxRings)` slides them and generates only the new strips; each ring is drawn in chunks the renderer can cull. Toward its edge a ring eases into the shape of the ring outside it (`field.morph`), so detail grows in without popping. Far rings are lit from normals baked in the background at `normalDetail` times their mesh resolution (`field.normalMap`), so relief still reads where cells are large. |
| `core/sky-visibility.js` | `createSkyVisibility(heightAt, {directions, firstStep, reach})` (in core, shared with the light probes; also exported by terrain): the share of the sky each point of the ground sees, from a scan of the horizon: the terrain's large-scale ambient occlusion. Clipmap rings bake it in the background into `field.skyMap` (`skySamples` per update, 0 = off); `bakeSkyMap()` makes one for a terrain field (material option `sky: {map, bounds}`). It dims ambient light only, never the sun; `appearance.skyOcclusion` is its strength. Contact-scale shadow stays with the camera module's GTAO. |
| `field.js` | `createTerrainField(...)`: the near, deformable ground. Digging with rims (`deform`), a 3D snow layer that packs under a load (`setSnowCover`, `compactSnow`), drifts and melting. With `paintAt` and `paletteSize` it is painted by a world like the rings. |
| `index.js` | `createTerrainMaterial(parameters, options)`: a standard material with triplanar texture sets, relief-led junctions, per-layer normal and roughness, procedural sand, and the surface weather (wetness, snow, puddles, tracks, runoff). `palette` mode blends up to 16 sets with one weight each, pulls their colours into one family (`appearance.harmony`), tints grass from dry to lush and varies colour at large scale. Looks: `createTerrainAppearance`, `createSnowLook`, `createSandLook`. |
| `drainage.js`, `runoff.js` | Where water gathers and runs on a field: basins, flow routing, the runoff texture the material draws as streams. |
| `textures.js` | The CC0 texture catalogue ([assets/terrain](assets/terrain/README.md)): `TERRAIN_TEXTURE_SETS`, `DEFAULT_TERRAIN_TEXTURES`, `getTerrainTextureMap(setId, role)`. `npm run textures:fetch` downloads the maps a catalogue set is missing. |
| `coast.js`, `valley.js` | `OceanCoastTerrain` for the ocean demo, and the earlier landform generator (`createProceduralTerrain`), kept for projects that use it. |

A minimal world, drawn as rings:

```js
import {cloneBiome, createTerrainWorld, createTerrainClipmap, createTerrainMaterial} from '@abstractocclusion/three-kit/terrain';

const world = createTerrainWorld({seed: 17, biomes: [cloneBiome('valley'), cloneBiome('mountains')], water: true});
const terrain = createTerrainClipmap({world, createMaterial: field =>
  createTerrainMaterial({}, {field, palette: world.palette, layerArray, detailNormal})});   // layerArray: one slice per palette set
scene.add(terrain.group);
// each frame: terrain.update(focus.x, focus.z, 1);
```

The host loads the texture sets named in `world.palette.sets` into `layerArray` (the bench does it in
`bench/terrain/textures.js`), owns the camera and decides what the rings follow. For ground that must deform, lay a
`createTerrainField` over part of the world and give the ring materials the same square as `cutout`; the bench does this
for its test balls (`bench/terrain/valley-main.js`).

## Not in this repo (on purpose)

Glider's authored masonry and Jolt labs, the full WebAquarium pond/ocean workshops and their emitters,
the Synty catalogue and private texture packs. See `private-assets/README.md` and `SYNTY.md`.

## Tests

`npm test` runs Node's test discovery inside `tests/` (no browser). Selected modules also have `npm run test:<module>` scripts.
`tests/isolation/` checks that every package entry imports alone and that modules and module pages import only what the
rules above allow; a new bench page needs an entry there.

## Credits

Code by Abstract Occlusion (Bert), MIT. Techniques adapted, as reimplementations, from: Evan Wallace's WebGL Water (MIT) and
the Abstract Occlusion WebGpuWater / WebAquarium projects for the water surfaces, ripples and spray; the Nubis / Horizon Zero
Dawn cloud papers and the general "Enviro-style" layered sky for the volumetric clouds; JONSWAP spectra for the wind-wave
bank. Dependencies: [three.js](https://threejs.org) (MIT), [lil-gui](https://lil-gui.georgealways.com) (MIT, bench only),
[cannon-es](https://pmndrs.github.io/cannon-es/) (MIT, used by cable, destruction and some benches).

Bundled assets include generated textures, WebAquarium fish models and CC0 [terrain maps](assets/terrain/README.md).

### Rocks

Open the bench at `/bench/?tool=rocks`. Choose Stone, Boulder, Scatter or
Cliff and pick an alpine, desert, coast or woodland shape profile. Change
the seed for a new arrangement. The standalone preview uses standard PBR
rock and mossy rock finishes from the bundled texture catalogue. Detail
normal scale controls repeats per base normal repeat. Detail normal strength
controls the added relief independently of base normal strength. GLB export
carries the base normal map. The detail layer runs in the bench shader.

```js
import {createRocks} from '@abstractocclusion/three-kit/rocks';

const rocks = createRocks({
  mode: 'scatter', environment: 'coast', seed: 42, count: 24, span: 12,
  heightAt: (x, z) => terrain.heightAt(x, z),
  material: projectRockMaterial,
});
scene.add(rocks.group);
// At teardown:
rocks.dispose();
```

Each rock is a closed convex hull with flat normals and face-projected UVs
in metre units. Cliff mode generates one elongated hull and samples ground
height at its centre. The span is its nominal width. Use `size` to scale each
rock and `variation` (0–1) to adjust seeded size, aspect and ring variation.
Scatter samples positions independently, so stones can overlap. The caller
owns any supplied material. A mixed demo can supply its weather material and
drive snow through its existing surface hook.

Export GLB from the bench to bring the meshes into Blender. For fracture,
select an individual rock, weld coincident vertices with Merge by Distance
if import split the faceted normals or UV seams, and use **Build Voronoi
Pieces** in the [Destruction Author addon](tools/blender/impact_club_destructibles/README.md).
Export the resulting GLB and destructible JSON from that addon.
