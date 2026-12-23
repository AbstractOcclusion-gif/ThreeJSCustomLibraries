# E42.3 · Valley Flight maintenance

Start at unified E42.2, commit 2f3970adb3354aa1ded3ff999ff80086c53e6550. Keep historical experiments pinned. For E43, continue on unified with the maintenance changes applied. Use the [Earth release checklist](Earth-release-checklist.md) for every new study and release.

## What to check

- Change Roads or Rivers & lakes in Fly World. Switch engine, open Living Coast and pick Roads. The pressed buttons must agree with the valley and Fly World checkboxes. Changing either valley checkbox must work in the other direction. Imported transport paint reads the same road setting. Painted water visibility still leaves the physical water surface in place.
- Hold the clock and move it between 09 and 18 UTC. The June sky samples the selected hour before the shader receives its cover. A large seek resets advection as before. Small clock changes while paused also refresh sky inputs. Normal motion retains damping. Presets update their weights every frame and now refresh the underlying archive at the existing quarter-second interval, on a seek, on selection and after a large relocation.
- Near the coast, evict or replace a diagonal during a worker bake. The old result must reach neither the page nor the return cache. A surviving centre keeps its last valid shelf until a new one is ready. This changes no DEM, encoding, cache file, network limit or upload budget.
- Start a one-minute Fly World test. The export now counts passes through the aircraft overlay. Earlier exports could measure only the final two-triangle quad. Draw counts across this change are not comparable. The results schema stays at version 42. Check the release field for the patch revision.
- Separately fly with the timer off for manual impacts, landings and shore transfer. The timer deliberately changes those behaviours.

## Repeatable checks

From the repository root, run the focused shelf and sky tests, then the offline Playwright regression with Python and Chromium installed. CHROMIUM may point to a local Chromium executable. The last check uses the built-in high fallback and needs no map download.

```sh
node --test tests/demo-earth/world-shelf.test.js tests/demo-earth/sky-state.test.js
npm run build:earth
python scripts/earth/check_world.py dist/Earth-to-Space-E42.3.html
```

For the authorized local edition run `node scripts/build-earth.mjs --living` and repeat with `dist/Earth-E42.3-Valley-Flight.html`. Use the [E42 flight notes](Earth-to-Space-E42.md) for the routes. Compare a real cached departure against a cold one on the tablet before making performance claims.
