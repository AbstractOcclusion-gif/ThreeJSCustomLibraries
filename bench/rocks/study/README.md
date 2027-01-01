# Stone R01

A standalone, texture-free rock study using ThreeJSCustomLibraries at 3ff06e6.
Run these commands from the kit root with npm and Node 22+.

```sh
npm ci
node bench/rocks/study/check.mjs
node scripts/build-stone.mjs
```

Open dist/Stone-R01.html in WebGL 2. Use the finished single-file build for an offline tablet test. The dev server serves /bench/rocks/study/. This experiment leaves the shared rock module, turf, World and Drive untouched.

## Controls

In Stone mode, switch on Wireframe and drag Detail from zero to the right. Turn on Auto and pinch or scroll to zoom. Frame rocks resets the camera. Scatter starts in Auto. In Scatter mode the manual slider caps each stone's automatic level. Seed changes the source rock and layout. The environmental names describe artistic treatments, not geologically calibrated simulations.

## How it works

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

The counter covers the main rock colour pass. The studio ground, contact shading and shadow pass cost extra. At 980 by 590, Chrome software WebGL, seed 041 Coast, framed Auto scatter submitted 120 stones in 3 calls with 3456 triangles. Off submitted no rock draws. These are geometry measurements, not tablet FPS. The study redraws while controls change. It is not a continuous frame-rate benchmark.
