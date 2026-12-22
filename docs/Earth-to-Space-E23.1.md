# E23.1 · Cloud stability during camera motion

Open Settings, use Eco, select Approach edge and drag the sky. The aircraft
and wind stay frozen. Switch Planetary clouds between E23 and E23.1 at the
same angle and allow a few frames to settle. Try Cloud crossing next to
add translation. Use Auto after the fixed-quality comparison.

## What moved

The saved Flyby-17-Collioure.html matched SHA-256
7bdb41a1218e55105c2b8ea632ccf6397356538ef9abec39008936d48b7a6dd5.
Its Cumulus pass uses the directional march in cumulus-march.js and
the history pass in src/weather/three/cloud-flight.js. The latter projects
a wind-corrected distance into the previous view, clamps colour to nearby
values and kept 78% history during a paused drag in the saved demo.
Flyby Auto resized from 144×81 to 106×59 in that check. The weather, camera,
exposure and resolution differ from the Atlantic test, so there is no
matched Flyby score.

In Fly World and the offline survey, puffs.js and resolve-flight.js render
the planetary bank. E23 dropped valid history when either motion component
reached 15.8 cloud pixels. It also rejected old radiance, opacity and mean
range independently, even during a rotation in place. The mean range can
jump between layers although the camera still sees the same ray. This
explains why removing the large-motion cutoff alone cannot fix slow pans.

E23.1 uses all in-view coordinates on FP16 targets. Packed targets keep
eighth-pixel precision to 12 pixels, then use whole pixels below 43 pixels.
Close to pure rotation it relaxes range rejection and uses simultaneous
light and opacity changes to reject history. Travel relative to the cloud
distance reduces confidence. The travel estimate includes a representative
12 m/s for wind. Actual reprojection still uses the local flow. An almost
clear ray uses a provisional range to keep the retreating fringe stable.
Nearby samples use less screen-space jitter. The per-pixel neighbourhood
clamp, terrain-depth rejection, cut checks and 78% limit remain. Switching
modes resets the history. No extra pass or target was added. More transparent
rays do work at the edge, so equal buffer sizes do not imply equal GPU time.

The motion logic is confined to the Earth demo. The original observation
tools, Flyby, dedicated coastal and storm paths, orbital layer, flight
controls, wind field, light cache, terrain and async probes are unchanged.
The reactive test was informed by the MIT-licensed
[Tailfin cloud resolve](https://github.com/felixpy/tailfin/blob/cedde5f986634fb6c9251998207904149fbed468/src/atmosphere/clouds/cloud-resolve-shader.ts).
No external code or assets were added. See Earth-to-Space-E23.md and
bench/demo-earth/maps/CREDITS.md for existing credits.

## Measurements

Use Node 24 and the build steps in RESTORE.txt. For Python Playwright set
CHROMIUM if needed. Run each mode in a fresh process.

```sh
python scripts/earth/motion.py dist/Earth-to-Space-E23.1.html near
python scripts/earth/motion.py dist/Earth-to-Space-E23.1.html steady
python scripts/earth/opacity.py dist/Earth-to-Space-E23.1.html near
python scripts/earth/opacity.py dist/Earth-to-Space-E23.1.html steady
```

Chromium SwiftShader, Eco, 400×225 output, 168×95 FP16 cloud grid, 46
potential intervals per ray. The camera test drags the frozen Atlantic
view using pointer events between frames. It projects each current ray
into the preceding image and samples that image bilinearly. Exclude the
border and rays with opacity below 0.035 in both frames. The table gives
mean percentages of active rays above each threshold. The original E23
standalone was used as the control.

| Camera | Pairs | E23 opacity >12/255 | E23.1 opacity >12/255 | E23 light >0.04 | E23.1 light >0.04 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Still | 3 | 0% | 0% | 0% | 0% |
| Pan | 16 | 0.763% | 0.057% | 0.941% | 0.117% |
| Turn | 8 | 0.852% | 0.093% | 1.027% | 0.180% |
| Fast sweep | 4 | 1.226% | 0.067% | 1.311% | 0.084% |
| Just stopped | 3 | 0% | 0.003% | 0% | 0.006% |

A preliminary 1.13% E23 pan result was discarded because pointer input
arrived before the previous camera transform had been stored. A repeat
of the final pan measured 0.056%. Moving detail is slightly softer.
The slow-pan horizontal radiance gradient on a 255 scale was 2.61 in E23,
2.16 with an experimental 89% history limit and 2.47 in the shipped version.
The 78% trial without the nearby dither reduction and with more centre
weight measured 0.100% above the opacity threshold and a gradient of 2.53.
Gradients include noise. The first, softest trial had the lowest opacity
error at 0.010%. The chosen version retains more structure.

The separate E21.1-style test uses a 432×243 canvas, a 182×103 cloud grid,
six consecutive pairs and a 4/255 activity floor. It includes real motion.
Both fixed views measured 0% in both versions. At 33 ms simulation steps
the Thoré result went from 0.198% to 0.119% and the offline jet at 16 km
from 0.124% to 0.008%. The latter also had more active pixels, about 10,090
versus 8,208, including more low-opacity edges. Treat it as a different
coverage distribution. These readback tests cannot measure frame time.

## Verification and limits

The Vite /bench/demo-earth/ entry and standalone ran the settings switch
and Atlantic crossing. The forced packed path reached the exit. Visual
checks included the NASA survey ridge, Cube mist and a Cube cockpit view
in Showers. The 39-frame comparison uses separate lossless captures at
the same frozen edge. The selectable replay rate has no connection to
render throughput. The direct pan result does not measure aircraft physics,
display pacing, network stalls, all rapid rolls or device-specific driver
behaviour. Neither the physical Galaxy Tab A9 nor live tile performance
was tested in this revision.

The local parent is 5006277486694b0c4a06312a83187d4cbf17e00b. RESTORE.txt
records the new commit and recovery paths. The experiment is local only.
