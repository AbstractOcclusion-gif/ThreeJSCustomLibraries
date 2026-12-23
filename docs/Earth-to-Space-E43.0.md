# E43.0 · Weather replay

Built on unified E42.3 at `bbca7772f6125cf5a125a8b45bd766eb884f4f4b`. Continue on unified and leave the historical experiments pinned. Follow the [worldwide release checklist](Earth-release-checklist.md).

## Tablet check

1. Keep Auto quality and the 30 FPS cap. Import the same scenery pack before comparing low flights offline. Pick a helicopter, heading 270°, 160 m. Leave monitoring off for the first flight.
2. Open the clock, clear **Advance time** and set 09 UTC. Tap the wind icon and choose **June 2020 archive**. Tap **Save weather**. Keep the downloaded JSON private. Wet tile identifiers can identify an area. There is no track, GPS request, camera, imagery, audio or aircraft data in the file.
3. Set 18 UTC, select Snow and switch Cube or NASA. Tap **Restore replay**. The clock and source return immediately. Allow six simulation seconds for the sky blend. Check for a camera jump, a change in heading, an interrupted soundtrack, an unexpected contact or a terrain reload. Try **Instant restore** for a frozen comparison. Pausing UTC alone lets wind and flight continue.
4. Close the file, disable networking, reopen it and use **Open replay**. Import scenery separately. Try a broken JSON file and confirm the last good replay remains usable. A scripted storm must be off to save. Leave the weather file active through practice, Retry and a return to orbit.
5. Compare December light with the June weather date. Seek through midnight on an active replay. It holds the final 22 June 00 UTC record. **June loop** returns to the repeating archive. In another region the same replay samples the data under the aircraft.

## Ownership and limits

The existing controls own astronomical UTC. The June adapter resolves the valid UTC via `weather/source-time.js`. It keeps the historic June forcing and quarter-second sky cadence. The Weather pane and lab use the same labels. The six-slot embedded reanalysis remains the only archive. The simulation keeps its existing treatment of wind, moisture and clouds. No live forecast, seasonal recolouring, icing or extra rendering pass was introduced.

The Earth host owns the checkpoint. `weather/replay.js` validates version 1 and the exact five archive revisions, seed, units, time, locks, rules, editable fog, layers, preset transitions, phase and wetness before installation. Unknown run and retrieval timestamps are null. Locks take precedence over a preset. The archive remains available beneath it. Invalid or late imports cannot replace a valid replay. An inactive shoreline preset left by shader warmup must never become part of a June checkpoint. Tracks, practice scripts, physics state, quality and in-flight scenery stay under their original owners. Practice keeps its existing time handling. A weather checkpoint cannot reproduce individual raindrops or GPU history.

## Regression and rollback

Run the standard release checks and the following browser tests with Python Playwright and Chromium. Set CHROMIUM to the local executable if needed.

```sh
node --test tests/demo-earth/replay.test.js
npm run build:earth
python scripts/earth/check_replay.py dist/Earth-to-Space-E43.0.html
python scripts/earth/check_world.py dist/Earth-to-Space-E43.0.html
```

With local aircraft and the authorized recording, run `node scripts/build-earth.mjs --living` and repeat against `dist/Earth-E43.0-Valley-Flight.html`. Use a separate 20-minute SM-X115 run for actual sustained performance. Hold release for new stalls, missing terrain, a change in contact or a reset of camera, aircraft or sound. The immediate fallback is the saved E42.3 flight. To restore the original tree on a separate branch, use the verified E42.3 commit. Revert the E43.0 group newest first if a shared history must be retained. Do not remove the clock or validation underneath an active panel.

| Change | Regression |
|---|---|
| 5a1e56f, 02d327c | June and December light, endpoint and daily loop |
| 408c445 | Pinned revisions, missing and zero rain, stale reads and wetness age |
| e3e86d5, 07a830d | Cold import, engine swap, smooth return and release labels |
| d55188c | Near wind, fog, phase and inactive local preset at practice entry |
| c64fcf9 | 359° to 1° wind interpolation at the date line |
