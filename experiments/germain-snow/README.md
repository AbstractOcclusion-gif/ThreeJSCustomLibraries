# Germain on snow

This experiment preserves two offline drives from a single frozen Snow Tracks input.
It runs outside the bench. There are no changes to the shared tools or the live site.

## Reproduce the tested exports

Keep the original private `Germain-Snow-Tracks.html` outside this directory.
It contains the vehicle, driver, runtime, weather, wipers, controls and credits.
The builder checks the input hash before editing because the snippets depend on
identifiers in that specific bundle. A fresh export of the kit can have different
identifiers. The two PNGs are original generated scenery for the mountain skyline
and supermarket interior.

From this directory, run Python 3.9 or later with no additional packages.

```sh
python3 build.py /path/to/Germain-Snow-Tracks.html --verify
```

Open either file in `out/` locally. Keep both exports private. Model redistribution
rights have not been established. The builder checks both SHA-256 digests before
writing verified results. When editing a scene, omit `--verify` to preview changes.

## Drive checks

- **Snow Meadow** — Cross the road edge in chase view. Check the snow transition,
  front and rear grooves, and dense grass. Revisit the tracks in the cockpit.
- **Blue Hour** — Start in snow at 17:54. Check the 36 parked vehicles and lit
  shop. Run Auto twice around the 161 m figure eight. Reload in the same browser
  with local storage enabled to verify the tracks. Each scene uses its own keys.
- **Parking** — Select Parking in the weather menu. Stop squarely in either
  blue bay for a second. Use Start to return to the loop.
- **Wet dusk** — Check wipers in cockpit view and wet reflections in chase view.

The tablet target is a stable 30 FPS. The Galaxy Tab A9 playtest reported
61 FPS on Ultra in Blue Hour. This is one observation with no frame-time trace.
Parked cars are static and pavement reflections are approximated in the shader.

## Source map

`build.py` applies Snow Meadow first, then Blue Hour in memory.
`footprint.js` writes tyre depth and tread. `surface.js` draws meadow snow.
`lot.js` builds the parking route, geometry, lighting and colliders.
`lotground.js` renders snow, slush and wet pavement. `parking.js` and
`lot.css` provide the bay guide and controls.
