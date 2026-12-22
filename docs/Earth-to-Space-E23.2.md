# E23.2 · Detail

Settings → Planetary clouds includes E23.2 · Detail and E23.1 · Motion.
The new file opens in Detail with Auto quality. The existing Approach edge,
Inside cloud and Cloud exit controls freeze the same Atlantic crossing at
5, 18 and 30 seconds. Drag to turn while frozen. Switch versions without
moving, allow a few frames for history to converge and try Cloud crossing
to add flight and wind.

## Where the softness comes from

Flyby 17 uses the local flight march, whose base grid spans 8.96 km. Its
host replaces the default cloud budget with the tiers in demo-flyby/performance.js.
Eco uses 22% of display-buffer width and height, Fine uses 62%. E23.1
already used 42% and 71%. The same base grid spans a nominal 19.7 km in
Earth before regional warp and projection. Earth also distributes samples
over longer paths. On a near, high-contrast ray its spatial resolve can
mix in up to 91% of the weighted neighbourhood average. Bilinear history
resampling during a turn can smooth the image further.

The saved Flyby and the Earth demo use different scenes, exposures and
flight cameras. There is no matched score against Flyby. The
[Tailfin cloud resolve](https://github.com/felixpy/tailfin/blob/cedde5f986634fb6c9251998207904149fbed468/src/atmosphere/clouds/cloud-resolve-shader.ts)
also addresses loss of fine detail during reprojection with cubic filtering
and combines samples with similar depth. This experiment retains Earth's
depth-aware reconstruction. It does not import Tailfin code or assets.

## Changes

- At a sunlit sample, compare the warped field with another point about
  95 m toward the sun. Modulate local direct light with that slope and the
  existing fine curls. Fade out over 8–16 km of ray distance. The longer
  sunward sample and shadow columns still provide the larger shadows.
- Inside dense cloud, reuse the advected fold coordinates to add a finer
  lighting scale of about 59 m. Fade this contribution over 55–185 m
  of viewing distance. The extinction, regional weather, aircraft probes
  and shadow receivers are unchanged.
- Measure the light gradient in the existing depth-compatible 3×3
  neighbourhood. Keep more centre radiance where adjacent samples support
  a slope and opacity is continuous. Isolated hot pixels receive the
  original spatial filter. In high-contrast turns allow up to 82.5%
  history for radiance only. Keep the 78% opacity cap, wind reprojection,
  motion rejection, terrain-depth tests and history clamp from E23.1.
  A selector change invalidates history even at matching resolution.
- Keep the Eco cloud grid. Auto starts at 59% per axis, up from 53%, and
  can fall to Eco. Fine rises from 71% to 84%, about 40% more cloud
  pixels. The number of potential steps stays at 46–64. Both volume
  targets and the matching occlusion buffer grow with the grid.
  No new render pass or attachment is allocated. Extra lighting samples
  can still cost time on Eco.

At a 900,000-pixel primary budget the Fine cloud grid has approximately
635,000 pixels. FP16 raw plus two retained cloud targets use 36 bytes per
cloud pixel, roughly 21.8 MiB versus 15.6 MiB in E23.1. Packed targets
use half as much. These estimates exclude terrain, driver padding, the
light grid and other effects. Dedicated coastal and storm paths and the
orbital representation are unchanged.

## Measurements

Run each comparison in a fresh Python Playwright process. Set CHROMIUM to
the browser binary if needed. The scripts use readback only outside flight.

```sh
python scripts/earth/motion.py dist/Earth-to-Space-E23.2.html steady edge eco
python scripts/earth/motion.py dist/Earth-to-Space-E23.2.html detail edge eco
python scripts/earth/motion.py dist/Earth-to-Space-E23.2.html detail core eco
python scripts/earth/motion.py dist/Earth-to-Space-E23.2.html detail edge fine
python scripts/earth/opacity.py dist/Earth-to-Space-E23.2.html detail
```

On Chromium SwiftShader the frozen 400×225 Atlantic view used an Eco
168×95 FP16 cloud grid. After aligning consecutive camera rays, the
following percentages of active pixels changed by more than 12/255
opacity or 0.04 radiance. See Earth-to-Space-E23.1.md for the method.

| Movement | E23.1 opacity | E23.2 opacity | E23.1 radiance | E23.2 radiance |
| --- | ---: | ---: | ---: | ---: |
| Slow pan | 0.057% | 0.057% | 0.117% | 0.105% |
| Turn | 0.093% | 0.093% | 0.180% | 0.148% |
| Fast sweep | 0.067% | 0.067% | 0.084% | 0.086% |
| Just stopped | 0.003% | 0.003% | 0.006% | 0.020% |

The first two trials raised slow-pan radiance outliers to 0.246% and
0.288%. They were discarded. Fine in the final build used 336×189
and gave 0.010% opacity and 0.027% radiance outliers in a slow pan.
Different grids limit comparisons. Both Eco core runs stayed below
both thresholds on every measured pair. The average horizontal core
radiance gradient, scaled by 255, went from 0.70 to 1.24 in motion.
This measures local contrast, which includes noise. Some horizontal
banding remains on the bright face, especially on Fine. The comparison
viewer contains 512×288 JPEG captures for visual inspection.

The separate 432×243 Eco opacity test used the same six-pair protocol
as E23.1. Both fixed views measured 0%. At 33 ms steps, Thoré changed
from 0.119% to 0.102% above threshold. The offline jet at 16 km changed
from 0.008% to 0.013%. This includes real cloud and camera movement.
The flight loop has no new readback.

## Fixed-quality timing

Chromium SwiftShader, frozen Approach edge, Eco 432×243, 182×103 FP16
cloud grid, 46 steps maximum. The standalone ran each variant in the
same session, first E23.1 then E23.2. After ten warm-up frames, the
in-game meter recorded 60 seconds per version. No network holds occurred.
The GPU query covers the weather pass on a software renderer. These
numbers are unsuitable for predicting Samsung GPU frame times.

| Mode | Median FPS | p95 frame ms | Worst ms | Frames over 250 ms | Median cloud query ms | Queries |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| E23.1 | 4.29 | 483.3 | 1316.6 | 77 | 55.76 | 11 |
| E23.2 | 4.61 | 483.3 | 733.4 | 79 | 55.07 | 11 |

## Build and verification

Node 24.24.0, 129 Earth tests and 574 repository tests passed. Both Vite
and the single-file build succeeded. The normal /bench/demo-earth/ and
standalone entries switched through all five models, including a change
between Eco and Fine while frozen. The offline file launched the Thoré
Cessna. The E23.2 test did not cover physical tablet performance, live
streaming, a fresh forced byte-target flight or every weather and roll
combination. Use the existing 60 s cloud test on the tablet with Eco,
then Auto. The online map providers still require internet or cached data.

The local parent is 9a053ba30bca9bd47efe790dee407c942e68a76a.
The cumulative ZIP's RESTORE.txt records the E23.2 commit and recovery
instructions. Existing asset credits are in bench/demo-earth/maps/CREDITS.md
and the in-game Sources. Flyby 17 and shared library defaults are unchanged.
