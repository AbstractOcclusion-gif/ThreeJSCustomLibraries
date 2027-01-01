# Stone R02 · Saved rock groups

This study now opens in [Scatter Studio](../../scatter/README.md). The measurements below describe the original study.

Open the offline Stone-R02.html or visit /bench/rocks/study/ under the kit dev server. The first view uses the three-pile basalt preset. No solver starts until you request a new drop. The existing kit rock tool, World, Drive and turf are unchanged.

## Try it

- **Groups** lets you orbit the saved formation. **×25** toggles the static field preview. It uses 25 scaled, rotated and jittered copies of the formation at 32 triangles per rock. The normal view uses automatic detail.
- **Drop** computes a fresh fall for the current seed. **Skip** skips playback once the worker finishes. **Seed** makes a different formation. Select one pile or three, change the count, or switch geology to generate a new arrangement.
- **Save group** downloads JSON after sleep. **Load group** restores a file, including its seed, profile, wetness, rock scales, rotations, positions, mineral offsets and tints. Loading replaces the current layout. Save anything you want to keep before changing it.
- **Stone** and **Scatter** retain the original close-up and static layout controls. Use Wireframe, Detail and Frame rocks to inspect the geometry.

## Place a group in a scene

From a module in bench/rocks/study/ with a Three.js scene and lights, using Vite's JSON import or a parsed recipe supplied by the host:

```js
import {createRockBatch} from './formation.js';
import basalt from './Basalt-041.json';

const batch = createRockBatch(basalt, [
  {x: 0, y: 0, z: 0},
  {x: 7, y: 0, z: -2, yaw: Math.PI / 3, scale: 0.8}
], 2);
scene.add(batch.mesh);
// When the host unloads the tile, call batch.dispose().
```

Group origins are on the horizontal floor at local y = 0. Yaw is in radians. Keep uniform scale positive. Batch placements by recipe, tile and fixed detail index (0 to 5). One batch makes one instanced colour draw. Set batch.water.value between 0 and 1 for shared wetness. The host chooses LOD and terrain anchors and owns collision. This preview supplies visual geometry only. It does not adapt individual rocks to an uneven surface. Use level ground or align the entire mesh to a local plane. Breaking up the poses can break contact between stacked stones.

The scene import has no worker or solver dependency. Only the authoring path uses Cannon, the kit fixed step and a six-sided prism fitted to the rock bounds. This approximation can leave small gaps or overlaps. A bounded worker job records the fall at 30 Hz, with 120 physics steps per second. A quiet displacement check supplements Cannon sleep for tiny pebbles. The worker terminates before playback. The recorded frames are released at the end. At 14 seconds of simulated time, unresolved groups are marked and cannot be saved. All eight example arrangements settled at both 36 and 120 rocks in local tests.

## Reproduce

Run from the checkout root with Node 22+ and the kit dependencies.

```sh
npm ci
node bench/rocks/study/check.mjs
node bench/rocks/study/bake.mjs
node bench/rocks/study/measure.mjs
node scripts/build-stone.mjs
```

The example generator produces eight JSON files under dist/groups. The HTML build writes dist/Stone-R02.html. The bundled copy of Basalt-041-3-piles.json is named Basalt-041.json in the source tree. Saved poses are authoritative. Fresh simulations can diverge across engines.

## Measurements

On the development host with Node 24.24, seed 41, coast, three piles, 36 stones, medians of five warm runs:

| CPU work | Median |
| --- | ---: |
| Original static layout alone | 16.51 ms |
| New layout, collision setup and drop with recorded poses | 193.93 ms |
| Parse, build and dispose a 36-stone static batch | 1.23 ms |
| Same path with 25 copies and 900 instances | 1.54 ms |

These operations cover different stages. They exclude worker startup, shader compilation, uploading, rendering and tablet performance. At 980 × 590 in Chromium software WebGL the opening Auto view submitted 5,088 rock triangles in three colour draws. The fixed field preview submitted 28,800 in one, with zero physics workers on both loading paths. Shadows, floor and contact shading are separate. The viewer redraws on demand.

## R01 surface and detail
The kit's createRocks and ROCK_PROFILES supply the source hull. A rounded intersection of its supporting planes defines the outline. The existing perlin3 function varies the surface. Nested indexed octahedra share vertices across subdivisions. Each edge midpoint interpolates from the previous surface and normal to the finer sample. Automatic detail uses the approximate projected diameter in CSS pixels. The two smallest levels use a cheaper shader. The near material adds object-space noise with analytic gradients, fractures and profile-specific mineral features to MeshStandardMaterial. Wetness modulates albedo and roughness.

| Diameter in CSS pixels | Rock triangles |
| --- | ---: |
| 0 to 2 | 0 |
| Over 2 to 18 | 8 |
| Over 18 to 44 | 32 |
| Over 44 to 90 | 128 |
| Over 90 to 160 | 512 |
| Over 160 to 230 | 2048 |
| Over 230 | 8192 |

Between 2 and 18 pixels the stone emerges at its ground anchor. The last refinement finishes at 320 pixels. Changing the blend does not change the triangle count within a level. The mesh levels are cached on demand. A seed or profile change disposes the previous set.

Scatter reuses one shape family per seed with different aspect, size, rotation, tint and mineral offsets. Secondary positions and dimensions come from kit scatter, with a centre specimen and spacing adjustments for inspection. Each occupied level uses one InstancedMesh. No geometry is regenerated per frame once the occupied levels are cached. Choosing a seed or entering scatter for the first time does build temporary source hulls. Production integration should take transforms from the host tile and reuse the kit's existing placement and collision owners.
