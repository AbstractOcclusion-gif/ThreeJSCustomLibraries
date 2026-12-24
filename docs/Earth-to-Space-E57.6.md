# E57.6 · Following two lows

## How to see it

Open Flights → Lab → A year from orbit. The default remains the daylight tour. Choose 8 s/day and switch between N low and S low. Each follows a particular simulated low from 4,800 km above sea level with north up. Look for the cloud edges east of centre to move north around the northern low and south around the southern one. Wind strength, moisture and the dominant layer change over time. There is no permanent visible eye.

Pause and choose Orbit, 15 km or Ground to stay at the current footprint. Dragging during tracking returns to free rotation. For day and night, use 60 s/day or 180 s/day.

## Diagnosis and change

E57.5 had the intended wind in the map but the orbital forecast returned zero velocity during the year. Coarse seasonal strips moved primarily by longitude and fine structure shifted a little as cover changed. The previous circulation test observed the vector field alone.

The annual map now shares a second strip of signed east and north velocities with the renderer. Its lower and upper time samples match the six-hour intervals used by the cloud and lift channels. The RGBA8 map grows from 51,200 to 102,400 bytes. It still borrows the same orbital texture slot. The separate E57.5 map viewer uses the same weather model.

The CPU and GPU trace the two nearest twelve-hour template anchors with local wind. In weather/globe.js, the orbital grain uses the projected wind in metres per second and the existing two-trace blend. New texture origins enter at zero weight. The projection preserves east and north in both hemispheres. There is no global sign flip. High cirrus retains a strong jet component. The annual column drives the lower cameras as before, while the near-field detail still uses its own wind and clock. This is a visual approximation with scripted pressure tracks.

## Matched images

The separate replay contains ten centre crops per location per build, taken directly from the offline Earth canvas. The normal Orbit camera is fixed at 13,600 km, with north up and the daylight setting held at local noon. Each frame advances 0.05 simulated days. Compare the same pin and slider position across builds.

- Northern sample at 41° N, 0° E. Start the tour, pause immediately on 1 January and switch to Orbit.
- Southern sample at about 52.26° S, 29.97° E. From the first location, drag 116 pixels left and 361 pixels up at a 720 × 600 viewport.
- With the survey hooks, capture days 0.00 through 0.45 in both builds. A local least-squares image registration fit translation, rotation and uniform expansion around each low over successive frame pairs. The annulus spanned approximately 400 to 1,420 km from the estimated moving centre. The estimates include changing cloud shape, background and projection effects.

The fitted rotations over 10 h 48 min were below 0.2° in magnitude for both E57.5 views. In E57.6 they were about 19° counterclockwise in the north and 33° clockwise in the south. The sign was consistent on all nine increments for each new sequence. These two examples measure apparent rotation of visible patterns. They do not establish physical wind accuracy or uniform performance across the year.

## Checks

351 Node tests passed with the Earth suite and Flyby post tests. The normal Vite entry passed scripts/earth/check_year.py with the new cameras, pause, clock changes, rollover and exit. The standalone build and comparison were exercised offline in desktop Chromium. The shader does extra texture reads on the orbital path. Frame timing and thermal behaviour on the Samsung SM-X115 remain unmeasured.

Build the private standalone with the existing assets and node scripts/build-earth.mjs --living. The optional weather viewer can still be rebuilt with node scripts/earth/build-fluid.mjs. Its output retains the E57.5 filename. Keep private data outside source control.
