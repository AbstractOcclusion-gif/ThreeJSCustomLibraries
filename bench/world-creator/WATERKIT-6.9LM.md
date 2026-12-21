# WaterKit V6.9L and V6.9M

The comparison baseline is 2ce2807 on experiment/waterkit-v6. These changes apply to the experimental fluid view. They leave the canonical World Creator branch, particle solver, pressure, sleep, camera, adaptive resolution, material settings and optical captures alone.

## What moved

- The solver retains real surface velocity through a dam break. Pool drag and group sleep eventually stop particle motion. An air-facing crossing can move as density support changes, even for small particle displacements. The volume threshold is shared across the domain, and the surface uses the first of four depth slices. Crossing a grid diagonal also changes which triangles and normals are present. The benchmark measures the combined effect. It does not isolate a causal percentage for each of these factors.
- L relaxes neighbouring air-facing heads by equal and opposite transfers before triangulation. Support depth, component labels, slope and terrain samples limit the stencil. The integrated sampled heads are conserved up to floating point error. Clipping and triangulation still approximate display area. The particle ledger remains authoritative. The existing 16 samples per cell, pinhole limits, bank fit, separate inlet column and droplet handling remain intact.
- Nearest-cell motion and quantized wave samples previously produced abrupt depth shifts and changing normals. L interpolates the motion envelope and floating-point wave modes and includes the end taper derivative. Shared XY endpoints remain coincident at each depth. Fitted strips retain zero wave displacement here.
- The worker serializes complete fixed-step batches with one request in flight. Its cosmetic grids update less often during sleep. The Creator rebuilds active meshes at most 24 times per second, with no fractional carry in the refresh timer. At a fixed 40 Hz this yields 20 Hz during active flow. Temporal screen blending has depth and camera rejection and cannot reconstruct intermediate geometry. No worker timing fault was required to reproduce stepping.
- M uses the previous dynamic mesh and field for one refresh interval. It samples upward strips at the new world X, tests support and distance, then interpolates Y and shell normals using reusable index and delta buffers. Triangle area under vertical motion is linear, so checking the earlier endpoint protects intermediate cap frames. Fast changes have reduced history weight. Large changes, unsupported water, edits, gaps over 100 ms and sleep bypass history. The effect can lag by part of one refresh. No extrapolation or additional scene pass is used.
- The interactive ball samples the current solver, and the impact emitter reads the current field. Neither waits for presentation. Fitted basins follow their existing volume filter. Resting ribbons remain separate and blend on top of the shell. Their own reconciliation clock, stale layers during misses, and independent normals can still cause visible transitions. Reflection and adaptive-resolution changes were not tested on a GPU.

## Replay

Run from the repository root with the usual dependencies installed.

```sh
node bench/world-creator/check-free-surface.mjs
node bench/world-creator/check-surface-history.mjs
node bench/world-creator/check-pool-rest.mjs
node bench/world-creator/check-fluid-thread.mjs
node bench/world-creator/check-waterkit-v6.mjs
node bench/world-creator/check-surface-continuity.mjs
node bench/world-creator/check-display-motion.mjs 40
node bench/world-creator/check-display-motion.mjs 60
```

For baseline comparison run the two measurement scripts unchanged with the 2ce2807 source. The display replay advances at 120 solver ticks per second, opens the tunnel after 1.5 s, and records the next 16 s. It samples the front edge of the uploaded shell at 24 fixed X coordinates in the lower pond. It excludes missing crossings, heights above the pond window and jumps of 10 cm or more. Sample counts vary slightly between meshes. This is an interior smoothness metric, not a measure of every shoreline or breakup event. Genuine waves contribute to acceleration too.

| Measured at a simulated 40 Hz | 6.9k | 6.9M |
|---|---:|---:|
| RMS displacement per update, mm | 6.61 | 5.36 |
| RMS vertical velocity, m/s | 0.2645 | 0.2143 |
| RMS acceleration, m/s² | 14.977 | 9.908 |
| RMS adjacent slope angle change, rad | 0.06946 | 0.05294 |
| RMS frame-to-frame normal angle change in XY, rad | 0.03185 | 0.02863 |
| First solver sleep after opening, s | 11.375 | 11.375 |
| Inverted front triangles detected | 0 | 0 |
| Final ledger error, m³ | 0 | 0 |

At 60 Hz the acceleration metric changed from 27.50 to 17.96 m/s². Compare runs at the same frequency. Separate CPU replays using the standalone Three.js code and pool updates took approximately 1.71 and 1.87 ms per displayed update at 40 Hz. In a Node worker thread the embedded worker processed three ticks in about 0.94 and 0.96 ms on average, excluding messaging. Timings vary with host load. These are CPU measurements without WebGL draws, not device FPS. The lower fitted level and endpoints were bit-stable for a further 15 s of simulation in the reconstruction test. The stream check retained the receiving fit on all 110 samples and produced 19 contacts. The single-particle and three-particle cases raised the fitted level by 2.10 and 6.28 mm. Front-face projections at 2, 4, 7 and 16 seconds were inspected without shader rendering.

## Tablet checks

1. Open each standalone build in the same orientation. The Fluid cave starts automatically. Leave Worker, Temporal + adaptive and Hybrid pools enabled. Log FPS, resolution scale and pool count. Keep the camera fixed for the initial comparison.
2. Open the tunnel. Watch the far bank on first contact, then the lower line as the last surge recedes. Check the join between the front face and upper surface at an oblique angle. Look for holes or seams. Leave it asleep for at least 15 seconds.
3. Swim across the reservoir and lower pond. Try one ripple, then several close together. Watch for glints that move ahead of the crest. Open the spring with the tunnel connected and then close it. The automated test also injects a controlled vertical jet directly over the settled lower pond.
4. Toggle the drain. Dig through a bank, then fill a dry part of that cut. Wet fills should be rejected. Check for any one-frame ghost of the old edge. Compare two separated puddles while only one receives a stream.
5. Repeat with Temporal + adaptive off to isolate resolution and screen history. Switch Hybrid pools off separately to check the effect of the ribbon transition. Do not merge before tablet validation.

## Follow-up

The existing section already owns a signed XZ ripple simulation. The hybrid view advances that simulation but passes zero geometric ripple strength, then uses a separate positive-only radial crest for displacement. For N, evaluate that existing field as the displacement and normal source with a bank mask and edge taper. Check trough visibility against the underlying flat shell before increasing strength. For O, give the moving and resting surface a single owner at the overlap, keeping the cap and fit at the same level through the handoff. No new wave solver or renderer handoff is included here.
