# three-waterworks review

Date: 30 December 2026. Source: https://github.com/voyager-so/three-waterworks, v0.4.1 (commit 30473b0), MIT or Apache-2.0.
Compared with this kit (commit 1f0686c) and the Unity WebGpuWater package (unity6-webgpu-interactive-water, commit 4c04b99).
Method: source and docs read only. No demo was run and nothing was measured on our devices.

## Verdict

Useful as a source of techniques, not as a base or a dependency. The visuals and tests are strong, but most
features are tuned for one scene setup: one water level, a small active area, WebGPU only.

## Against our coding rules

| Rule | Result |
|---|---|
| No magic numbers | Fails. About 424 inline decimals per 1,000 lines, against 106 in this kit's water and 16 in WebGpuWater (approximate regex count, named constants excluded). |
| Self-explanatory names | Weak in shaders: many one-letter variables. |
| Single responsibility, no god classes | Mostly fine. 150 source files, the longest is 503 lines. Some shader functions are very dense. |
| Fail loudly | Good. Inputs are validated and errors name the bad value. |
| Clean up resources | Good in the modules read: they expose `dispose`. |
| Tests | Good. 173 test files. |

## Game edge cases

| Need | three-waterworks | WebGpuWater |
|---|---|---|
| Dry zones | A mask discards surface pixels. The built-in one fits one convex hull. No mask in the coast, river or underwater pass. | Up to 4 volumes (box, sphere or mesh), also applied to fog, god rays, caustics and particles. |
| Several water bodies | Ocean and coast assume mean level Y = 0. No connection system found. | Multiple bodies, with connections between them. |
| Large worlds | The wake patch can follow a boat, but a moving patch rejects static rocks, shorelines and shoaling. The coast is a fixed square, 64 to 192 m. | Not compared in detail. |
| Coast mass and overhangs | One water column per point. Its docs state there is no closed mass budget. | Not compared in detail. |
| Budget per body | Quality tiers and some indirect draws. No ranking between bodies found. | Bodies are ranked per camera, with budgets for simulation, reflections and caustics. |

## Performance

Their p95 GPU times are 3.6 to 14.9 ms at 1080p High on an Apple M5 Max. Their README says Android is untested.
This does not show that it is slow on a tablet, only that nobody has published a figure.

## Techniques worth porting

Rewrite them with named constants. Keep the licence notice if code is copied.

1. Wake foam that carries its texture offset (`src/foam-history.ts`). This kit has two free channels in its foam buffer. WebGpuWater uses
   both of its channels, so it needs two more.
2. Whitecap coverage that follows wind speed (`src/spectral/whitecaps.ts`, Callaghan et al. 2008).
3. Far-sea sun glitter widened by the slopes lost to filtering (`src/spectral/glints.ts`, `slopeLoss`).
4. Buoyancy from pressure on a closed low-poly hull (`src/hydrostatics.ts`).
5. Live shallow-water river with a sluice gate (`src/river-solver.ts`). Largest job.

Skip: the whole library, curling barrels, the 131,072-patch foam layer and the particle water.
