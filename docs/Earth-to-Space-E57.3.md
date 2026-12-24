# Earth E57.3 · One Sky

## Blue squares over the North Atlantic

Open /bench/demo-earth/, choose Flights → Lab and the Atlantic view at 3,500 km. Pause at 09 UTC on 21 June 2020 and hide clouds. Look around Iceland and toward Greenland. Repeat in Cube and NASA.

Each square terrain patch has 24 × 24 cells, two triangles per cell. See terrain/projection.js, terrain/patch.js and terrain/render.js under bench/demo-earth. With clouds hidden the E57.2 lattice was still visible. Hiding terrain, disabling atmospheric scattering or using the analytical sea intersection each removed the lines in separate diagnostic runs. The flat triangles cut through the spherical ocean. At a grazing angle even small differences in distance make the air look much bluer inside a cell.

The terrain shader now limits the distance to the nearer of the mesh and the sea sphere where the ray hits the sphere. The correction fades in from 16 to 80 km, leaving close flight and raised terrain intact. Both terrain engines showed clean water in the orbital test.

## Cloud detail and midnight

Settings → Ocean & light → Smooth orbital clouds is on by default. Compare the same front with the switch off and on at 3,500 and 12,100 km. In weather/globe.js the filter uses the pixel footprint for both noise scales, bends the repeating pattern and fades out unresolved relief earlier. The orbital adjustments ramp up from 205 km. FXAA remains independent.

In weather/june.js the June loop now traces from 18 UTC toward the opening 00 UTC over six hours. This changes the evening in loop mode. Dated replay retains the measured next midnight. Calendar follow still selects the nearest archived day and can jump when that selection changes.

The sky-loop test samples the last second of the day on a 5° grid from 75° S to 75° N across three decks using a fixed wind of 22 m/s east and 7 m/s south. The mean absolute change across 6,696 cloud fractions fell from 0.250411 to 0.00003183. This measures the CPU coverage sampler. Fine detail and lighting can still vary.

## A year from orbit

Choose Flights → Lab → A year from orbit, or start it from the UTC panel. One westward circuit at 13,600 km samples daylight on all 365 dates of 2025, between 41° N and 19° S. Choose three minutes per year, one day per second (default) or two seconds per day. Scrubbing pauses playback. Exit restores the manual view, clock and cloud settings. Starting the tour ends any guided mission. Normal flight speed is unchanged.

flight/year.js controls the camera and timeline. weather/year.js builds five seasonal templates from 11 January, 20 March, 18 September and 21 December 2024 plus 21 June 2020. Cover weights for 06, 12 and 18 UTC are 25%, 50% and 25%. June has neutral seasonal surface colour and no extra snow. The globe blends adjacent templates and adds scripted tropical easterlies, midlatitude westerlies, travelling waves and faster high clouds. The motion closes after an integer number of turns. This is an orbital illustration only. It cannot reconstruct 2025 weather or provide a climatology. Local weather and replay stay parked during the tour.

Five extra 193 × 193 RGBA slices reserve 744,980 CPU bytes and an estimated 990,700 GPU bytes including mip levels. The first launch fills them synchronously with a temporary decode buffer and refreshes the texture, which may cause a hitch. There is no new sampler or data download. The private HTML grew by 8,467 bytes from the delivered E57.2 build.

## Checks

341 Node tests passed. scripts/earth/check_year.py exercised the normal Vite entry at /bench/demo-earth/?survey-test in Chromium. The standalone HTML also completed a scripted year including the January wrap and exit, check_atlantic.py and check_one_sky.py with the still and moving Mediterranean round trips. These WebGL checks used software rendering. Tablet performance, first-launch delay and sustained thermal behaviour still need measurement on the SM-X115. Check Eco and Auto during the ocean comparison, the first year launch and the dive. Aim for 33.3 ms per frame.
