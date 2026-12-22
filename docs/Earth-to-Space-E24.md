# E24 · Flyby 17 near the aircraft

Open the single HTML file and tap Settings → Flyby edge · hold. Drag the sky,
switch between E23.2 · Detail and E24 · Flyby 17 + Earth, and give each
version a few frames to settle. Try Flyby pass · 36 s to move through the
bank. This Atlantic route starts 3.06 km south of the reference origin
at 2 km ASL, looking north at 160 m/s. The hold is six seconds in.
Approach edge, Inside cloud and Cloud exit still use the E23 Atlantic
crossing. The Thoré Cessna works offline. Fly World needs cached data or
access to the providers. Eco fixes the minimum quality and Fine fixes
the maximum. Auto adapts to frame time.

## What runs

The Earth demo takes a snapshot of the Flyby shader after makeWeather
and createFog and before the Collioure extensions in flight/shore.js.
It borrows the same ranked field, curl texture, weather map and cached
directional light. The march source captured from WebGL was identical to
the saved Flyby-17-Collioure.html fragment from its screenUV declaration
through the final zone hook. The reference file has SHA-256
7bdb41a1218e55105c2b8ea632ccf6397356538ef9abec39008936d48b7a6dd5.

The original createCloudFlight handles the near march, its R16F cloud
distance and the wind-aware history with a 3×3 clamp. The pass uses
Flyby's 520 m base, 2,304 m thickness, 105 m interior visibility, 0.016
density, 0.319 detail, 0.21 interior sunlight and 78% history. The held
Flyby route uses its 40% Cumulus coverage and −5.41 cut. Other flights
use the local weather preset or the low-deck archive. Earth supplies
the camera, sunlight, clock, wind, exposure, haze and valley fog. The
Atlantic view and the original Collioure camera are different.

Earth holds the dither offset at zero on this pass and applies a
depth-aware edge filter during packing. These host settings differ
from a stock Flyby launch. The adapter also supplies the offscreen
viewport when flying through the dedicated coastal transition. Shared
code, defaults, source textures and the original Flyby demo are untouched.

The Earth cloud pass reduces distant work to 22–38 samples. Along the
ray its optical weight ramps up from 8.4 to 11.9 km as Flyby's falls.
The host also fades the local contribution between 8 and 14.724 km ASL.
At 16 km the E23.2 path owns the view. Above 205 km the orbital model
continues as before. Dedicated storms and the local coastal scene keep
their existing paths. WebGL2 without renderable floating-point targets
falls back to E23.2. The settings readout shows the active budget.

The bridge transports east and south with the eye, independently of
aircraft roll and tile origin. A cut, replay, weather switch, rebase or
quality change invalidates history. The probe and the sun grid use the
same native lookup and curl code as the foreground. The shadow grid is
still an approximation with eight vertical samples. The aircraft reads
three samples asynchronously. Earth converts radial depth into Flyby's
perspective convention on the GPU. It packs both outputs side by side
to avoid an extra globe sampler. The globe, terrain, survey objects and
streamed tiles all use the same depth-aware reconstruction. Local RGB
is premultiplied and A stores remaining transmittance.

## What the comparison can show

The nearby grid repeats over 8.96 km. Planetary cells use a different
scale and regional distortion. The overlapping optical weights limit
double opacity but do not guarantee an identical outline during a
descent. A bank may change shape or repeat. Keep E23.2 available when
following a specific weather system from orbit. The two versions
preserve camera, time and underlying weather inputs while drawing
different nearby shapes.

[Tailfin's ray march](https://github.com/felixpy/tailfin/blob/cedde5f986634fb6c9251998207904149fbed468/src/atmosphere/clouds/cloud-raymarch-shader.ts)
uses a common moving field and a special dense-cloud loop with 18
samples across 210 m. It can stop early for opaque nearby cloud.
Its distant samples fade between 76 and 114 km. Its
[temporal resolve](https://github.com/felixpy/tailfin/blob/cedde5f986634fb6c9251998207904149fbed468/src/atmosphere/clouds/cloud-resolve-shader.ts)
uses distance to reconstruct moving clouds. E24 deliberately tests a
different compromise to keep the exact local Flyby march.

## Measurements

Chromium with SwiftShader, frozen Approach edge, Eco, 400×225 drawing
buffer and a 136×77 local grid. The external test reconstructed opacity
as 1 − local transmittance × (1 − distant opacity) before comparing
corresponding world rays. It excludes uncovered borders. Values are
percent of active samples changing more than 12/255.

| Variant | Hold | Pan | Turn | Fast turn |
| --- | ---: | ---: | ---: | ---: |
| Initial two layers | 5.99 | 6.08 | 6.10 | 6.38 |
| Fixed phase and corrected ocean depth | 0.63 | 5.74 | 5.68 | 6.12 |
| Plus depth-aware edge filter | 0.00 | 0.66 | 1.11 | 1.01 |

The filter also lowered mean horizontal opacity differences on a slow
pan from 9.55 to 7.67 out of 255. Some fine edges get softer. E23.2
had less shimmer on its own differently shaped bank. This measurement
cannot establish visual equivalence to Flyby or tablet performance.

With FP16, the near march and histories need about 26 bytes per cloud
pixel, the converted depth 2 and the packed pair 16. The distance pass
uses about 36 more for its inputs and histories. Together these targets
need about 80 bytes per cloud pixel before driver overhead, terrain
depth, shared textures and solar columns. Eco runs at 34% of drawing
buffer width and height with 34 + 22 possible steps. Fine uses 68%
with 64 + 38. Opaque samples end the native march early.

The separate E21.1-style diagnostic uses the offline Thoré Cessna
and the F-14 at 16 km. At 432×243 in Eco, the six measured intervals
averaged 0% over the threshold in both fixed views. At 33 ms simulation
steps the Cessna averaged 0.0381% and the jet 0.0083%. The 16 km result
measures the E23.2 altitude path. The original E21.2 standalone in this
workspace gave 0%, 0%, 0.1002% and 0.1476% respectively. Grid sizes,
active pixel counts and weather geometry differ.

## Reproduction

Use Node 24, npm ci, npm run test:earth, npm test, npm run build, then
npm run build:earth. The last build creates dist/Earth-to-Space-E24.html.
Use npm run dev for /bench/demo-earth/. For diagnostics install Python
Playwright with Chromium or set CHROMIUM to the browser executable.

```sh
python scripts/earth/motion.py dist/Earth-to-Space-E24.html hybrid
python scripts/earth/opacity.py dist/Earth-to-Space-E24.html hybrid
```

These diagnostics read GPU data and cannot measure speed. For timing,
select Eco, hold Approach edge, warm each version, and run the 60 s
cloud test. Repeat in Auto on the SM-X115. Record the active model
and tier, especially if E23.2 fallback appears. Separate network waits
from frame stalls on a streamed route.

The local parent is 18cee0ea87d6ad15e779e9c0dd383e76b88a9f9d. See
[asset credits](../bench/demo-earth/maps/CREDITS.md), the in-app Sources
and the archive's RESTORE.txt for provenance and recovery.
