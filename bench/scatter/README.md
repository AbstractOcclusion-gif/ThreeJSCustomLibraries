# Scatter Studio

See the [B02 library workflow](baker/README.md) for asset creation, batch previews, the .3kit reader and resource lifetimes.

## L01 · Living Dandelion

Open **Plants → Dandelion** from the library or visit
`/bench/scatter/?family=plants&view=life`. Run `node scripts/build-scatter.mjs --life`
to create `dist/Scatter-Living-Dandelion-L01.html` with the full library and a paused seed.

**Play** follows one shoot through germination, serrated leaves, bud, bloom,
a white seed head, dispersal, wilting and death. At 1× the cycle takes 30 seconds
of Studio time. This is an artistic time-lapse. Drag **Age** to pause and inspect
any point. **Replay** starts the same seed again. **New variation** changes
the seed and retains the selected age. **Follow growth** moves the focal point
and preserves relative zoom and orbit. **Fixed** frames the plant at its mature size.

**Save recipe** keeps the age, speed, camera mode, detail, seed and Studio look.
Reopening a recipe or returning from Library starts paused. **Bake this age (.3kit)**
prepares a static mesh of the visible pose, including any flying seeds. Use
**Export .3kit** to save it. The original Plant, Bloom and Seed head views
remain available, including Blow seeds and Restore in Seed head.

The botanical catalogue registers a life profile on the original dandelion.
`lifecycle.js` owns the species-independent clock and controls. `growth.js` reuses
one dynamic mesh and exposes its active vertices to the existing Baker.
`dandelion-life.js` poses the organs recorded by `dandelion.js`.
`seed-flight.js` supplies the same trajectory to Blow seeds and playback.
Studio supplies the only renderer, frame loop, camera, light rig and file controls.
No other species or production scatter layer pays for animated geometry.

Run `node --test bench/scatter/life-check.mjs` for the clock, recipes, playback,
scrubbing, resource disposal and bake checks. In a full cycle with seed 041
the mesh peaks at 1,206 triangles in Field and 10,378 in Close-up. Both submit
one colour draw. On the Tab A9 check the 30 FPS target while playing through
the seed head and dispersal (76–90%) with Rotate on.

## D08 · Library

Open `/bench/?tool=scatter` or `/bench/scatter/`. For a single offline file run
`node scripts/build-scatter.mjs --library` and open `dist/Scatter-Library-D08.html`.
The existing family links and offline study builds open directly in the editor.

- **All assets** lists trees, shrubs, plants and rocks. **Dioramas** and **Terrain** contain scenes.
  A collection points to the same items. On narrow screens swipe across the categories.
- Search looks across assets and scenes, including collection names and scientific names.
  Try **bouleau**. Clear the search to restore your filter. Sort by type or name.
- Tap a star for **Favourites**. Only item IDs are saved in browser storage when available.
  **Library** returns to the current results and scroll position. Edits to each item last
  for this session. Use **Save recipe** for a JSON copy, then **Open file** to edit it again.
- Trees offer **Export GLB**. Use **Prepare .3kit export** on a plant, shrub or rock
  to open the existing Baker for that specimen. A recipe saved there restores the export settings.

The grid uses lazy 384 × 288 WebP previews rendered from the Studio models.
When adding an item, include its preview at `thumb/<family>-<kind>.webp`.
Run `node --test bench/scatter/library-check.mjs` to check coverage and recipes.
Browsing starts without WebGL. Opening the first item creates one Studio stage.
Returning to Library cancels comparisons, stops rotation and frame requests,
and releases the model, including its textures and any running rock simulation.
The stage is reused until the page closes.

## S01 · Diorama

Select **Dioramas → Rose bank**, or visit `/bench/scatter/?family=diorama`. Run
`node scripts/build-scatter.mjs` to build `dist/Scatter-S01.html` for offline WebGL 2.
The offline showcase starts at Rose bank in Field. Try Berry bank, Flowers and Stones,
then use Backlight and Breeze to examine the leaves. Rotate gives a continuous FPS sample.

## Shared ownership

- `main.js`, `stage.js` and `panel.js` own the frame loop, renderer, camera, shared light rig and controls. The session keeps one recipe per item. An idle view stops requesting frames.
- `library.js` registers the families and validates version 1 of `three-kit/scatter`. **Save recipe** writes the current recipe and look. **Open file** also accepts the existing hedgerow and rock-group files. Settled poses load without a physics worker. Drop requests a new simulation.
- Botany, Hedgerow and Stone supply generators and family controls. Their old URLs open the corresponding Studio section. The diorama combines kit turf, the botanical library, a shrub stand and the saved basalt group. Production terrain and vegetation are unchanged.

## Shrub visibility

In Shrubs choose Boxwood, ×100, Auto and Rotate. Zoom into the row and orbit through it.
The stand uses a conservative frustum test for drawing. Detail ranking estimates the nearest
crowns on a 9 × 5 screen grid, weights the centre and retains a small preference for the
current tier. In a group a rear centre cannot take an upgrade. Up to ten shrubs get upgrades,
including one Fine in the ×100 view. Crown bounds approximate coverage and individual leaves
can still overlap. No depth readback is needed.

## Checks

Run from the kit root in Bash.

```sh
node --test bench/scatter/*mjs bench/rocks/study/check.mjs tests/{vegetation,boundaries,trees,isolation,demo-diorama}/*.test.js
```

At 1050 × 670 CSS pixels the Rose bank test in software Chromium reported eight colour
draws with 101,558 triangles in Field and 198,762 in Fine. These are submitted geometry
counts, including turf blades before shader rejection and excluding the shadow pass.
Check the 30 FPS target on the Galaxy Tab A9 with motion enabled.

## T01 · Terrain and cost comparison

Open **Terrain** in Scatter Studio or visit `/bench/scatter/?family=terrain`. Build the offline
entry with `node scripts/build-scatter.mjs --terrain`. Open `dist/Scatter-T01.html` in a WebGL 2
browser. Moss trail, Dune crest and Dry creek are seeded 2.4 m soil samples. Tile, Path and Low
are camera bookmarks. Recenter, lighting, Relief, Save recipe and Open file all use Studio's owners.

Hybrid is the new default for Terrain. Mesh and Surface change independently. Auto switches a whole sample at a time with hysteresis.
For a fixed grid use Far, Field or Fine (32, 64 or 128 cells across). Terrain's
`createTerrainField` owns the grid and the height queries for both scatter batches.
Far uses the original ground plants. Field and Fine use the field botanical template and
different stone and terrain resolutions. No library or production world materials change.

| Surface | Soil | Plants and rocks |
| --- | --- | --- |
| Plain | Uniform standard material | Standard shading with existing tint or vertex colour |
| Live | Evaluate soil pigment and micro-height per fragment | Procedural tissue and mineral materials |
| Baked | One mipmapped RGBA8 colour and height map | Two PBR maps per template |
| Hybrid | Baked | Live |

Baked uses the Studio renderer once per requested map or map pair. The 1024² ground map costs about
5.33 MiB including mips. A B02 map pair adds 0.5, 2 or 8 MiB. The on-screen counter shows retained
texture bytes, excluding shadow maps and geometry. Reusing the ground map across LOD changes
avoids baking it again. Object atlases follow the active mesh level. Each triangle has its own
island with a padded border, so the vertex count grows even for the same triangle count.
There are no atlas mips. B02 stores relief and transmission data in the second map. Its finite resolution can soften detail. The bake contains no directional lighting. All three plant
materials continue to use Hedgerow's anchored vertex displacement in the single Studio loop.
As in the shrub study, wind alone does not refresh the shadow map.

### Measurement

1. Choose Scene, Soil, Plants or Rocks. Set Mesh, lighting and Breeze before starting.
2. With Relief on and wireframe off, press Compare. Orbit pauses. Each mode warms up for
   at least 850 ms and four frames, then samples at least four seconds and ten intervals.
   Scene includes Hybrid. Each isolated batch skips the redundant Hybrid measurement.
3. Save results writes JSON with the seed, camera, canvas, draw counts, frame distribution,
   CPU submission and GPU samples. Switching views, resizing or hiding the tab cancels the run.

Results exclude creation, shader warmup and the initial bake as far as the warmup allows.
The GPU timer and percentiles come from the existing browser performance tool. GPU time is
sampled every fourth measured frame when supported. A dash means no valid GPU data. CPU time
covers the Studio frame through render submission. `vertices` counts position entries times
instances, not measured GPU invocations. Compare at the same canvas size and repeat runs.
At 30 FPS the frame interval is 33.3 ms. Check the slow frames (p95) as well as mean FPS.
A refresh cap can hide differences. Software WebGL timings are not tablet results.

## C04 · Mediterranean Shallows

Use **Dioramas → Mediterranean Shallows**, `/bench/scatter/?preset=shallows`, or build the single file
with `node scripts/build-scatter.mjs --shallows`. Open `dist/Mediterranean-Shallows.html`.
The original offline options and Rose bank entry still work. The
[coastal workflow](baker/README.md#mediterranean-shallows--c01c05) describes the library,
placement units and water-host bindings.

This is a framed seabed. A seeded sand pocket uses the Dune crest heightfield.
The reef's sow function chooses ribbon roots. A downward ray seats the red and green
colonies on the actual slab triangles once per build. The foreground strand is laid out
independently of the mesh files. The shared stage lights the sample. Choose Blades,
Sea lettuce or Quartz to orbit a detail. Use Current for sway and to advance the wave
bank. Caustics uses the water channel's projection material on a 56 × 56 grid with a
192² half-float target, where supported. There is no ocean surface, wake or FFT.
The cut walls receive no projected light. Camera, light, wetness and caustics stay
outside the exported specimens.

Start with Field and Hybrid. Fine applies full specimen meshes even to the background.
Select a specimen in **Collections → Mediterranean Shallows** to inspect it separately. Isolate Plants or
Rocks and press Compare for the original timer and downloadable results. The caustic
pass is disabled in isolation. For Scene, counters include the projection pass when
active. Renderer submission fields describe the final colour render. The bytes field
tracks retained maps and activeBytes tracks maps sampled in the selected mode. Changing
quality or family releases the tile. The same transform buffers survive mode changes.

Run the additional checks with
`node --test bench/scatter/*mjs bench/rocks/study/check.mjs tests/vegetation/*.test.js tests/demo-diorama/*.test.js`.

## D03 · Blue Atlas cedar

Open `/bench/scatter/?family=trees` or run `node scripts/build-scatter.mjs --cedar`
and open `dist/Scatter-Blue-Cedar-D03.html`. Use Whole tree, Underneath,
Above or Bough, then drag or use Rotate. Lighting, Wireframe, New variation and
JSON file controls use the ordinary studio controls. Export GLB writes a static
mesh in metres, with its vertex tint, UVs and embedded sRGB bark and needle
atlas. Keep the JSON for editing. A GLB is for another viewer, not a
Scatter recipe or an opaque Baker asset.

Seed 041 uses 48 tapered limbs and 2023 cutout sprays in one mesh, 5016
triangles including the trunk. The new optional cards.onBranches profile
in leavedTreeGeometry places sprays along the centreline of each segment.
The trunk tapers above each joint. Limit the attachment ring to a share
of the inscribed polygon radius at the top of the joint. Tip rosettes sit
on the leader, with remaining secondary wood painted on each needle card.
The generated atlas keeps a transparent gap between needles and bark.
The family releases geometry, texture and material on rebuild or exit.

Run `node --test bench/scatter/check.mjs tests/trees/*.test.js tests/isolation/*.test.js`.
The joint test checks every branch base and spray anchor for twelve seeds.

## D04 · Green spruce

Select Green spruce in Trees or run `node scripts/build-scatter.mjs --spruce`
and open `dist/Scatter-Green-Spruce-D04.html`. The two trees use the same
bark and shoot atlas. The spruce has a slimmer profile with ten tiers and
downward-bending limbs. The green comes from vertex colours. At seed 041
it has 53 limbs, 1780 sprays and 4630 triangles in a single draw. The
Underneath and Bough viewpoints are framed for the smaller tree.

## D05 · Common oak

Open `/bench/scatter/?family=trees&preset=oak` or run
`node scripts/build-scatter.mjs --oak` and open `dist/Scatter-Oak-D05.1.html`.
The Trees library, inspection views, New variation, file controls, Rotate and GLB
export are shared with the two conifers. The recipe is editable. The GLB
contains one static mesh in metres with vertex shade, UVs and a _LEAF flag.

The oak uses the botany tube sweep for its curved trunk, 12 scaffold limbs
and 52 forks. Each fork carries 17 cards attached with branchCards along
the actual wood segments. Four procedural shoot cutouts carry lobed leaves,
twigs and veins on the same texture as the bark. The material uses a 0.42
alpha cutoff. The 884 cards and wood total 3513 triangles in one draw.

`node --test bench/scatter/check.mjs` checks the placement of every joint
and card against the generated mesh for twelve seeds, the triangle budget,
seed variation, recipe reload and resource disposal.

### D05.1 · Closed joints and smoother limbs

The leader and twelve main limbs end in triangle fans sharing the last
ring of vertices. These 43 triangles give the narrow continuations a
surface to meet even when their first ring fits inside the parent's rim.
A three-point smoothing pass rounds the main limbs and side forks using
the same ring count. The tips, 884 sprays and atlas remain unchanged.
The mesh test checks actual triangle contact at all 64 joints on twelve
seeds in addition to the centreline and card checks. Seed 041 has a
maximum successive main-limb turn of 22° after smoothing, down from 59°.

## D06 · Close bark and branch collars

Open `/bench/scatter/?family=trees&preset=oak&view=fork` or run
`node scripts/build-scatter.mjs --bark` and open `dist/Scatter-Bark-D06.html`.
The offline file starts at the lower fork of common oak 041. Select Trunk for a
straight section. Fork follows a low joint on the current seed. Select Raking,
toggle Relief and move Normals to compare the same grain in different light.

Species selects furrowed oak, plated cedar or scaly spruce. Each tree keeps its own Bark
choice. **Save recipe** keeps Bark and Normals in the existing
recipe. Older tree recipes default to Species and 100 percent strength.

The Studio tree uses a mipmapped sRGB shoot and bark atlas plus a linear
tangent-space normal tile on UV1. Both derive from the same periodic relief.
A seed change reuses the active bark pixels. The two textures occupy about
10.3 MiB including mips. Leaving Trees releases both. No wind or texture
generation runs per frame. The static tree shadow refreshes with the light
or model. One colour draw covers wood and foliage.

Each major limb meets the actual trunk triangles along a flared collar.
The collar interpolates the parent normals and samples both wood directions
in Studio. An unusually steep joint without enough space before the first
elbow keeps its connected base. The smaller oak twigs keep their old sweeps.
The GLB contains the shaped wood, both UV sets, colour and normal images,
normal scale and _COLLAR data. A standard GLB viewer does not run Studio's
custom crossfade. Use the JSON to recover the full Studio preview.

On seed 041 the oak has 5,234 triangles, cedar 10,094 and spruce 10,208.
Compare Rotate at Whole tree and Fork on the Galaxy Tab A9 against
the 30 FPS target. These counts do not measure frame time.

The Library filters items by collection. Biome and habitat queries are available
through `findTypes`. Trees export GLB.

## D07 · Silver birch (Bouleau)

Open `/bench/scatter/?family=trees&preset=birch` or build the offline file
with `node scripts/build-scatter.mjs --birch`. Open `dist/Scatter-Birch-D07.html`.
Select Trunk and Raking to see broken horizontal marks and raised papery edges.
Fork follows a low joint on each seed. Bough shows the drooping sprays.
Species selects Paper on birch. Pick Paper explicitly to try it on another tree.

The existing birch profile supplies crown and branch settings. Oak and birch
share the Botany sweep, closed ends, card placement, leaf rasterizer and atlas
layout in broadleaf.js and broadleaf-atlas.js. Each species defines its own
skeleton and leaf margins. The common bark generator derives paper colour and
normals from the same height field. Tree materials, controls, GLB export,
recipe loading and disposal remain shared.

Birch 041 has 22 scaffold limbs, 137 secondary shoots and 1,507 leaf cards.
The 9,748 triangles use one colour draw. At Whole tree, Fork and Trunk, check
Rotate on the tablet against 30 FPS. The standard GLB keeps the shaped
collars and normal map. The additional grain crossfade runs inside Studio.
