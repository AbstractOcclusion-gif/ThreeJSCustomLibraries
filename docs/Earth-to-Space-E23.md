# E23 · Near-field cloud reconstruction

## Fly the comparison

Open the standalone Earth-to-Space-E23.html or run npm run dev and open
/bench/demo-earth/. Choose Eco in Settings and try Cloud crossing. The flight
passes through an Atlantic bank at 2.2 km, covering 5.76 km in 36 seconds.
Approach edge, Inside cloud and Cloud exit freeze the replay at 5, 18 and
30 seconds. Each sets the same archived time, camera and wind as the route.
Use Planetary clouds to switch among E23, E22 and E21.2. Wait several frames
after switching. Clear Freeze flight and wind to continue. E22 depth history
is an older diagnostic available only on E22 in clipped flight.

For a more demanding comparison fly the Thoré Cessna toward the ridge and
select Showers or Morning mist. The 60 s cloud test measures wall time even
while the camera is frozen. Keep the tab visible and warm each variant before
starting. Compare with Auto after the fixed-quality run. For Fly World, verify
tile access separately before judging performance. Map streaming requires the
existing providers or cached coverage. Dedicated coastal and storm-cell
rendering still use their own paths.

## What changed

FlightBudget still sets seven tiers. For Eco a cloud image 42% of the main
width and height replaces E22's 59%. The near march gets 46 potential
intervals per ray, with 64 on Fine. This reduces the theoretical Eco pixel
times step budget by about 31%, before early exit, reconstruction and memory
traffic. Settings reports the actual cloud target dimensions and format.

The first interval for a long ray starting in the layer is 7 m. The
first density controls a smooth transition from a cubic to a fifth-power
schedule. A short linear allowance keeps close samples distinct. The schedule
still reaches the end of the chord. A ray that starts far from the cloud
uses the original planetary distribution. Lighting, wing probes and shadows
continue to sample the same advected field. Added near-camera optical effects
change light and extinction only. Distances on the ray stay in kilometres.

Flyby 17's local visibility setting of 105 m informs core extinction. The
shader blends toward it over dense regions, so the resulting visibility
depends on density. Two scales of interior folds modulate diffuse light.
Short-range peripheral wisps reuse the first three march samples. Camera
movement and wind vary the close sample phase with valid history. Static
views retain a stable phase.

The current pass writes light, opacity, shafts and terrain range, plus a
temporary image for log or linear distance and motion. The resolve keeps
the current terrain range and a separate opacity-weighted cloud distance.
It uses a depth-aware 3×3 neighbourhood, motion compensation, bounds on
historical colour and rejection for illumination changes. Old frames
contribute at most 78%. Cuts, replays, engine changes, tier changes and
rebases invalidate history. No synchronous readback was added to flight.

Where EXT_color_buffer_float is present, the two retained targets each use
RGBA16F + R16F. On other devices the packed path uses RGBA8 + R8 with
logarithmic range and signed motion. At 182×103, the temporary and two
retained FP16 targets total about 0.64 MiB. Including estimated terrain
colour/depth and a 152×152 light grid gives about 0.87 MiB, before driver
padding and unrelated resources. This compares with about 0.65 MiB for
the normal E22 set at 255×144. Packed E23 roughly halves the cloud
attachment storage. Target formats are selected at runtime.

## Evidence and limits

Use Python Playwright, set CHROMIUM to the browser binary if needed, and run
python scripts/earth/opacity.py dist/Earth-to-Space-E23.html near.
The diagnostic reads the resolved target outside the shipping loop and
quantizes floating-point opacity to 8 bits for the same threshold.
The prior E22 run used the same software renderer and a 432×243 canvas.
Across six adjacent pairs, count changes greater than 12/255 among pixels
with at least one sample of 4/255 or more. Movement uses 33 ms per frame.

| Eco | Cloud buffer | Both fixed | Thoré moving | Jet at 16 km moving |
| --- | --- | --- | --- | --- |
| E22 | 255×144 | 0% | 0.695% | 0.010% |
| E23 | 182×103 | 0% | 0.198% | 0.124% |

The valley improved, while the high flight regressed against E22. The
different sample grids limit the comparison. The fraction includes motion
of real edges. Fine detail is softer at Eco. Check the actual sky and
ridges as well as these numbers. No physical tablet timings are implied.
The comparison file includes the frozen-view timers. On the software
browser both FP16 and forced packed rendering reached the Atlantic bank.
The E22 and E21.2 selectable paths remain available for other conditions.

## Origin and credits

The local parent is 74f08154ed276d8c7916e630e53a35b3f068571e on
experiment/earth-to-space-e22. See RESTORE.txt in the cumulative delta
for the E23 ID, build commands, base and patch. The original Flyby 17
reference and all shared library code are unchanged. Existing asset
credits are in bench/demo-earth/maps/CREDITS.md and the in-game Sources.

The near-view study also consulted Felix Yang's
[Tailfin](https://github.com/felixpy/tailfin/tree/cedde5f986634fb6c9251998207904149fbed468/src/atmosphere/clouds)
under the MIT license. Its separate close wisps and lighting-aware
temporal confidence informed this GLSL implementation. No Tailfin code,
models or textures are bundled.
