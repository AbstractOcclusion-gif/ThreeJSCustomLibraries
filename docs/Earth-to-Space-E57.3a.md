# Earth E57.3a · Annual cloud detail

From /bench/demo-earth/ choose Flights → Lab → A year from orbit. Pause on 28 May and look at the bright banks to the right of the Pacific sun glint. Repeat around 12 June. The normal view and the private offline build use the same shader. See Earth-to-Space-E57.3.md for the tour and its limitations.

## Isolation

The May view in E57.3 showed regularly spaced dark holes. At the same time and camera, drawing just the wide grain left the front intact without the grid. Drawing just the 397 km grain reproduced the dots. Removing both left the large openings intact.

In bench/demo-earth/weather/globe.js, bankGrain now rotates and warps a 1,327 km sample using the broad field during the tour. It uses the finer three channels of the existing noise texture. cloudDetail adjusts its mip level for the larger span and increasing pixel footprint near the limb. This uses the same number of texture reads and no new textures. The ordinary flight, archive and Atlantic views retain the previous sampling path. The private HTML grew by 634 bytes.

## Matched captures

Chromium WebGL 2 with SwiftShader, Cube, Fine, FXAA off, orbital smoothing on, 797 × 498 pixels. Compare lossless canvas captures at zero-based day offsets 0, 90, 147.01, 162.22, 215 and 350 using yearScrub and its input event. Use the same coordinates on both builds.

For a reproducible indicator, take mean RGB on a 0–255 scale. Blur with a Gaussian of sigma frame height / 200. Count pixels inside a centred radius of 0.345 times the frame height where the blurred mean exceeds 155, the original is more than 40 levels darker and is a minimum within 5 × 5 pixels. This is sensitive to small real openings as well as artifacts.

| Date | E57.3 | E57.3a |
| --- | ---: | ---: |
| 1 January | 38 | 4 |
| 1 April | 39 | 7 |
| 28 May | 99 | 2 |
| 12 June | 92 | 8 |
| 4 August | 39 | 5 |
| 17 December | 20 | 5 |

The regular pattern disappeared in the Pacific test. The larger breaks and front shapes remained. The annual camera, timeline and weather templates are unchanged. Run scripts/earth/check_year.py with the bench URL or standalone HTML to check the year wrap, speed, pause, exit and Atlantic handoff. The 341 Earth and Flyby post tests passed. Device performance and appearance remain to be checked on the Galaxy Tab A9.
