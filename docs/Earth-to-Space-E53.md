# E53 · Seasons in flight

## Tablet check

Start with the E53.0 build at `51e231d` for the performance comparison. E52 and the unified branch were at `41c9e41` when work began. The calendar branch adds E53.1 on top. Neither experiment requires a merge. Return to the performance commit to remove the calendar, or the E52 commit to remove both.

In E53.1 open the UTC clock. Choose 21 December, then Tilted orbit. Reopen the clock and switch to 20 March and 21 June. Earth stays in its geographic frame and the orbital camera holds ecliptic north at the top. The solar declination, lit hemisphere, apparent pole angle and atmospheric fields should change together.

Try 18 September and View Moon ×14. For a low pass select 11 January and Views → Church & bridge. Check the foggy river, then launch the Cessna. Switch from Weather archive to one of the five authored weather mixes to isolate the effect of precipitation. Returning to Weather archive keeps the chosen date. June loop explicitly decouples the weather record from the sky again.

## Ownership and limits

- The clock in `weather/source-time.js` selects one of five global days. Other UTC dates use the nearest month and day and display the actual weather date. The daily cycle repeats. A saved replay holds at the end of the record. The original June replay format stays valid.
- `sky.js` computes approximate Sun and Moon directions, observer parallax and lunar illumination. Longitude distinguishes waxing from waning. The camera uses the ecliptic pole, so the terrain and navigation coordinates remain stable. Eclipses and atmospheric refraction are outside this model.
- `weather/june.js` owns the shared CPU and GPU fields. January, March, September and December use 97×97 cloud and air faces and 96×96 wind faces. June retains the original resolution. Upper winds in the four new records interpolate 00, 12 and 24 UTC fields. Sea currents use June 2020. Source details are in the map credits.
- `weather/ground.js` uses two spare channels for NASA monthly colour gains and one for snow water equivalent. Orbital and survey materials use these values. Streamed French photos retain their finer seasonal bake. Snow and vegetation remain regional approximations. The sign of the existing tree form distinguishes conifer silhouettes. No species map or leafless branch geometry is included.
- `weather/mixtures.js` blends existing profiles for drizzle, sun showers, flurries, mixed rain and snow, and squalls. Scripted weather missions can override the calendar. No live forecast is bundled.
- The standalone builds embed the surveys, weather records and private aircraft. World tile downloads still need connectivity. The weather additions cost about 28 MB of HTML. Only one weather texture is active. The archive data and precomputed classifications also require CPU memory.

## Reproducing the weather data

The committed maps are sufficient for normal builds. To regenerate them, install NumPy, SciPy, Pillow and numcodecs. From the repository root, use a scratch folder outside Git and run the following in order.

```sh
python3 scripts/earth/fetch_calendar.py ../weather-cache
python3 scripts/earth/calendar_wind.py ../weather-cache
python3 scripts/earth/bake_calendar.py ../weather-cache
node scripts/earth/calendar-clouds.mjs
```

Update the blob IDs for any changed maps in the replay manifest, then run `npm run test:earth`. The classifier uses the live rules when an editor changes them. Regenerate the default classifications after editing the rules in source.

## Evidence and remaining checks

The offline browser flight covered Cube, NASA, the bridge, the valley departure and the new weather controls. Unit checks cover observed lunar phase times, annual boundaries, all four dated records, the date line, Sydney, the Amazon, high latitudes, replay identity and byte-for-byte restoration of the June texture. A scripted 180-frame turn over 28 Thoré pages reduced tree bytes marked for update from 21,547,656 to 6,605,928. This is a CPU-side counter. It does not measure tablet FPS.

These are experimental builds. Still measure sustained frame rate, peak memory, date-switch stalls and touch response on the SM-X115. Long crossings with a live provider change, actual snow lines, wet-road continuity and audio through all aircraft transitions need field testing.
