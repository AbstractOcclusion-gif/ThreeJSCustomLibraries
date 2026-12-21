# WaterKit V6.1a hydraulic bench

Run `node bench/water-section/v6/build.mjs` to produce the offline page in the current directory. Run `node bench/water-section/v6/verify.mjs` for the CPU regression suite. No dependency installation required. This isolated diagnostic uses existing Fluid, FluidDomain, FluidEffects, FluidParticleIndex, createSoil and reconstructSurface. It does not import World Creator or replace shared tools.

Open the tunnel at 0.16 m spacing. Slow the clock, switch to particle view, pause and step. Arrival measures first particle past the marked x threshold relative to the preset breach (or first brush stroke). Left and right split at x=6 m, not hydraulic components. The pressure maximum rescales the existing projection accumulator using density 1000 kg/m³ and cell size squared. It is an estimate, not calibrated hydrostatic pressure. The wall clock may slow under load. Viscosity is a local pairwise approximation.

## Dig audit against 47d55a0

* soil.js outline pairs bottom-right and top-left crossings in every four-crossing cell. For corners (bottom left, bottom right, top right, top left) = (1,-2,1,-2) that connects the wrong phase. The centre is negative. contour.mjs tests the sign of a*c-b*d and clips both faces and tunnel edges from the same triangles. Exact ties use the BD diagonal. Mesh mode marks these cells orange.
* ground.js readField truncates 128+64*field/cell into bytes before interpolation. A corner at zero passes the alpha threshold while soil.isGround requires strictly positive values. A -0.5 to +3 cell-unit edge crosses at 1/7 in floating point and about 0.201 after saturation. Even with perfect precision, a bilinear mask can curve away from the straight wall edge. The lab uses one geometric contour instead. No original screenshot was available to attribute a specific flash.
* The front plane extends a half-cell beyond the field and the lower band shares its Z plane. Check for depth fighting at the bottom seam separately from cave roof defects. The static back band uses original land height. Inspect sky openings at oblique angles. Replacing the complete outline geometry per edit also creates allocation pressure.
* soil.dig can change a node exactly to zero while returning false if that is the only modified sample. Regression fixture below. Domain.syncSoil centre sampling can disagree with narrow visible openings. WorldKit's candidate field copy, full mask and particle check repeat for each stamp.
* The bench patches only affected nodes and mask cells, checks all particles on fill, and uses domain.terrainVersion for invalidation. It owns a private soil instance and directly patches its field. This deliberately does not maintain soil.version, update WorldKit colliders or implement a production brush API. Before integration add a shared transactional soil edit with dirty bounds, one version increment and collider updates. Canvas paths still rebuild after each changed frame.
* The projected cutaway is diagnostic only. The ceiling occlusion check samples a few offsets. It is not a depth buffer, 3D fluid or production optical renderer. Recheck using the canonical shader, terrain materials, collider outlines and camera before changing Creator.

## V6.1b and V6.2

The V6.1b build is at 56bc98d. For V6.2 use the current build script. Run node cuts.mjs, node verify.mjs and node bench.mjs tank vessels from this directory. The profile columns are fixture, tick, RMS speed, median of column particle tops left and right, pressure MAE relative to a 3.2 m surface (meaningful only in the default tank), bulk density relative MAE, sweeps, unweighted maximum divergence and mean step ms. Vessel runs use 0.45/s linear damping. The pressure projection hook is opt-in. The lab displays the aperture weighted residual, not the legacy maximum divergence.

At 0.16 m spacing after 20 s the V6.1b vessel gap was 0.018 m. V6.2 had a 0.138 m gap and 0.00080 m/s RMS. This fits one cell, but the particle surface estimate and binary active cells need improvement. Volume accounting alone cannot establish geometric accuracy. Particle seeding differs because V6.2 also checks the signed field. Face weights are partially open lengths with binary cell centres, not full cut-cell volumes.

Drill grows the passage from left to right with the selected radius. Open tunnel applies the preset immediately. Raise floor in the closed tank grows a plug. Grow plug accepts a tap in any fixture. Incremental displacement searches at most 1.18 grid cells with sampled path checks and rolls back if local capacity is unavailable. This is a local approximation, not coupled rigid-body pressure. The original dry fill and shared WorldKit terrain remain unchanged. No mobile performance claims.

## V6.3a and V6.3b

Build with node bench/water-section/v6/build.mjs and open WaterKit-V6.3b.html offline. From the bench directory run node verify.mjs, node cuts.mjs, node check-volume.mjs and node gate-check.mjs.

Water lab / Hanging reservoir / Drill now descends through the tunnel floor. V6.2 recorded a crossing of x=7 even when water had no path into the lower basin. Arrival now requires x>6.6 and y<2. The nominal drill advance is 3.6 m/s with discrete clock rounding. At 0.46 m radius observed arrival was 1.93, 1.93 and 1.84 s on 60×40, 75×50 and 96×64. The three resolutions still differ in downstream quantity and small openings.

Volume view samples a clipped density field across 8 or 16 display slices. The motion-dependent transverse kernel is visual. The solver remains XY PIC/FLIP with constant physical thickness. Visual m³ is a threshold-fitted occupancy estimate, not an independent test of incompressibility. Projected depth samples stop at the first terrain hit. Front cut changes the viewer only. CPU Canvas prototype, no production material or WebGL dependency. The V6.2 view remains selectable.

Depth challenge uses a separate closed 48×14×N cellular flume. Head-driven local transfers in X, Y and Z are bounded by donor mass and receiver capacity. No momentum transport. Single-layer apertures average both gate positions. With offset gates and cross-flow disabled the averaged run delivered 0.249 m³ in 8 seconds, whereas 4 and 8 layers both delivered zero. Re-enabling cross-flow gave 0.183 and 0.157 m³. These are topology tests. They do not measure narrow 3D FLIP performance. Prefer a local multi-layer model for depth-dependent puzzles and keep the XY solver for full-width excavation pending validation. No Creator integration.

## V6.4 · Living water

Run node bench/water-section/v6/build.mjs and open WaterKit-V6.4.html. The Cascade scene starts paused. Run releases the upper reservoir into a filled pool. Feed on requests 2 m³/s at both boundaries. Feed off closes them, and Reset keeps slider settings. Actual input and output can differ because of local capacity and water availability.

Volume view offers foam, spray and bubbles, wet rock and flow trails. Use Step or Pause to compare the same state. The visual switches change rendering only. Whitewater extends the existing FluidEffects. It samples downward velocity loss near a receiving bed or pool, transports foam in the existing field and adds bounded spray, entrained air and small surface glints. Particle density support stretches with velocity. A screen-space approximation handles light distortion and depth attenuation. Wetness comes from the first terrain hit.

Run node check-living.mjs for the still tank, closed cascade, fed cascade and solver-only replay. Additional tests are verify.mjs, cuts.mjs, check-volume.mjs and gate-check.mjs. Spray and air are visual tracers and have no independent liquid mass. Ripple highlights do not create extra waves in the solver. Depth remains reconstructed from XY. This is a standalone diagnostic, with mobile performance and real browser playtesting outstanding.

## V6.5 · Buoyancy and pressure

Use node bench/water-section/v6/build.mjs for WaterKit-V6.5.html. In the snail chamber press Build pressure to request 3 m³/s until the rail latch releases. The pressure difference is a hydrostatic estimate based on median column particle tops and gate centre height. Latch off bypasses the threshold. A low gravity or high threshold can make the requested pressure unreachable. Reset closes the boundaries. The illustrated snail rides a guided cylinder with a pressure-driven exit, then drag, buoyancy and constrained travel in the lower basin.

In Buoyancy select Run, drag the drums vertically or hold A submerged using Push A down and then Release A. Change A density to cross the 1000 kg/m³ neutral point. The full-depth circular cross sections match the slab model. The wet fraction comes from the exact circular segment below the measured bulk waterline. The solver excludes occupied cells and sweeps displaced particles locally. Interior density relaxation is enabled only for these fixtures. No angular dynamics, articulated creature physics or exact momentum coupling. Body scenes lock out terrain editing to keep the independent terrain mask stable. The front caps approximate the bodies visually. The darker region behind a submerged cap is the excluded volume.

Run node check-bodies.mjs and node stress.mjs here. At 0.16 m spacing after settling, A averaged 45.98% immersion at 460 kg/m³. Bulk rise averaged 0.222 m versus 0.208 m predicted from displaced volume. At 0.20 m and 0.125 m the rise errors were 0.052 m and 0.032 m for different densities. Tests also cover closed gate retention, release, particle exclusion and ledger conservation. Browser and mobile validation remain open.

## V6.5b · Free bodies and the creature pool

Baseline WaterKit 6a74f49. WaterKit remains the only repository changed. The optional external character-lab dependency is from AbstractOcclusion-gif/Unity-unveil at c02e1d3757bbd5c05f3110690866814cd058b2e4 on experiment/worldkit-integration. The bridge imports the Creator factory family DNA, createCreatureRig, createCreatureHead, head sculpt, facial expressions, eyes, appendages, antennae and organs. It uses seededRandom from three-kit. No compiled Creator or creature assets are checked in.

To build from source, make three@0.180.0 and esbuild available to Node and set WORMER_LAB to the absolute path of Unity-unveil/tools/character-lab. Run node bench/water-section/v6/build.mjs and node bench/water-section/v6/run-free.mjs. A build without the optional dependency keeps the physical fixtures and disables the creature menu. WORMER_BRIDGE optionally names a trusted prebuilt local JS bundle providing Wormer.factory and Wormer.mountWormer. The delivered offline research file used this route with the r180 dependency recovered from Creator-E03a3.html and the current source modules. The esbuild path was not exercised here.

Creator mesh buffers are posed from the water spine and rasterized with a software triangle depth buffer, eye UVs and simplified lighting. Use Show physical hulls to compare. The lab uses four factory families, with an extra dorsal load for the snail. It does not import user-edited DNA, Creator materials, ground gait, controls, complete limb collisions or gameplay. The physics proxies are full-depth disks. Weighted rigid projection, seven-link constraints, distributed buoyancy, sampled current drag, optional body wave, a spring grip and bounded particle sweeps are bench policies. Submersion uses median surface estimates. Overlapping hulls approximate displaced volume and fluid feedback is not an exact momentum solve. Terrain editing remains isolated from moving-body tests.

Replay fixture: 0.16 m cells, 1/120 s, 480 steps per run, seed 17. Spin on step 90, grab last spine node on step 220, release on step 320 (zero based). All six fixtures passed mass, collision, rotation, immersion and stretch checks without motion rollback. Packaged JS and frames tested in Node with Canvas. Browser, touch performance and parity with the full Creator renderer remain unverified.

## V6.6 mobile profiling

Run node check-mobile.mjs for pacing and reconstruction checks. Auto starts on Mobile and adapts volume rendering only. Eco, Mobile and Full use 4, 6 and 8 or 16 slices. All retain the chosen grid, 120 Hz physics and six-step catch-up cap. Excess wall time is discarded when overloaded.

For repeatability reset the creature pool before each Test 10 s. Use a fixed profile, record orientation, browser, grid and device. The test locks the tier, warms for one second and measures frame intervals for ten seconds. Compare p95, mean physics and drawing time per frame and achieved versus requested time scale. Repeat after five minutes to check thermal slowdown. Test the cascade and drilled cave too. Changing settings or hiding the tab interrupts sampling.

Local Node Canvas proxy, 390 × 255 CSS pixels at DPR 2, 0.16 m grid, three ticks per draw, 20 warmup and 80 timed frames. Median milliseconds for physics / drawing, V6.5b 8 slices → Mobile → Eco.

- Caterpillar 26.69 / 50.44 → 15.51 / 18.79 → 15.76 / 12.74
- Cascade 10.85 / 31.91 → 8.65 / 13.56 → 6.68 / 6.15
- Drilled cave 7.22 / 43.11 → 4.14 / 16.98 → 4.09 / 10.20

These numbers exclude browser layout and compositing. Android hardware validation remains open. Particle state matched c9946ec at 30-tick intervals through 300 ticks in ten scenes. Keep World Creator integration separate.
