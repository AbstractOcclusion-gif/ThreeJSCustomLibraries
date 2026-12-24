# E57.4 · A year from three heights

Open /bench/demo-earth/ or the standalone HTML and choose Flights → Lab → A year from orbit. The same tour is in the UTC panel.

- **Tour** keeps the original daylight circuit and timeline. Switch back to Tour to rejoin it at the current date.
- **Orbit** holds the centre of the globe. Drag Earth or tap a point on the visible disc to select a new location. A ring marks the centre. The daylight clock follows longitude, so a change of place can change UTC within the day.
- **15 km** uses altitude above sea level. **Ground** starts 25 m above the sampled terrain or ocean. Local obstacle protection can raise the camera. Each view automatically pins the current location. Drag to look around without moving the observer.
- Pause before changing height for a comparison at the same instant. Play follows the seasons at the pin. The scrubber pauses, and Exit restores the parked manual view. The camera buttons render one view at a time.

## Suggested comparison

Select Tour, scrub to 28 May, then switch to Orbit, 15 km and Ground. Look across the Pacific toward the horizon, then tilt up. Play at two seconds per day. Return to Orbit, drag over a continent and repeat. Check 1 January over Spain and the turn of the year. After Exit try the original Atlantic and Mediterranean flights.

## What is shared

The sky still uses the five archived templates described in Earth-to-Space-E57.3.md. The location, calendar, sun and three broad cloud fractions agree across the views. weather/year.js samples the same packed data and seasonal blend for the local column and orbital shader. weather/june.js hands the annual fractions to the close cloud layers. The E23.2 volume above the deck, Flyby near field, sunlight and ocean all use that selection. The underlying replay remains parked. Small-scale motion runs for 30 seconds per simulated day and continues across New Year. Scrubbing uses the first cycle's phase.

The tour is simulated. The annual fractions constrain procedural local detail, so individual towers and tiny openings can differ between heights. Local detail still uses the bench's regional patterns and wind data. This does not create daily historical winds, precipitation, ground surveys or a new live weather source. Outside the surveyed areas, coarse terrain and imagery are especially visible near the surface. The animated camera and the guard for normal flight are separate. New controls are restricted to the annual lab.

## Checks

Run the Earth and Flyby post tests, then run scripts/earth/check_year.py and scripts/earth/check_year_views.py with the standalone file or the Vite bench URL. The latter uses Playwright touch taps and pointer drags, tests pinning, checks matching coordinates, UTC and cover at all three heights, changes seasons, resumes playback, rejoins the route and exits. Set CHROMIUM to the browser executable if needed.

Desktop software WebGL tests check interaction and shader output. Measure frame rate, first camera-switch delay and sustained temperature separately on the SM-X115. No private assets are included in this source update.
