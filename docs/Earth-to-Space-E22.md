# E22 · Unified Planetary Clouds

## Reproduce the flight

Use Node 24, npm ci, npm run test:earth, npm test, npm run build and finally npm run build:earth.
The last step emits dist/Earth-to-Space-E22.html with the offline survey embedded.
For development run npm run dev and open /bench/demo-earth/.
The source delta includes RESTORE.txt, two local commits as a bundle, a patch for E21.2
and a cumulative overlay on 521577d19c305521039add41cd53551921b412f2.
The original local 79f19f9 was unavailable. The verified E21.2 source delta
recreated the baseline at 43cc893c77271c46cf9ab29195373ea98211c90c.
The baseline passed 122 Earth tests and 567 total tests. Its packed media
and application matched after accounting for asset index order. The E22
packer fixes the order for reproducible restoration.

1. Choose Eco. In Views select Silver lining, then freeze flight and wind in Settings.
   Switch Planetary clouds between E21.2 and E22. Allow a few frames after switching.
   Repeat with Cumulus tops. Auto stays at its current tier while frozen.
2. Run Cloud run or Orbit to bank from Settings. They reset wind phase and use
   a deterministic camera path. The latter follows an Atlantic bank from about
   670 km to 2.04 km and climbs above it. Repeat from the start after switching.
3. For the tablet timer, warm each variant, start the same guided Thoré flight
   and use the 60 s cloud test with the tab visible. Compare Eco first, then Auto.
   Report the cloud resolution and max steps shown in Settings. The timer
   separates frames over 250 ms from flight holds and samples the weather pass
   with a nonblocking GPU timer where available. Repeat with identical cached
   tiles for Fly World. For planetary coverage choose June atlas in Views.
   Broken cumulus and Showers deliberately force local conditions.

## Why the reference looks different

Flyby's weather.js, performance.js and air.mjs integrate the local cloud flight,
mist and sunlight with a short view volume and a dedicated exposure. In
src/weather/three, cumulus.js, cloud-flight.js and cumulus-march.js concentrate
34–64 potential samples into roughly 11.9 km. A local cache supplies distance,
sky obstruction and directional light. Several scales of erosion, skipping,
depth reprojection and a neighbourhood clamp let a bright, thin edge sit
against a darker core. Collioure's local path in flight/shore.js already uses
these components. flight/bridge.js blends the coastal region. Fly World's
streamed terrain and the Thoré survey both draw weather/puffs.js through
renderer.js on NASA and Cube. E21.2 spreads 25–41 steps across much longer
chords and estimates self-shadow using two samples.

Flyby 17 was checked paused and moving in Cumulus, Approach cloud edge,
Cloud core, Dawn pass and Sunset. Ridges hid the background bank. The core
turned pale and visibility fell. Sunset put warm light on the crown above
a cool base. Dawn pass retained the daytime clock in this sequence. These
are reference views with different exposure, sun, location and camera.
No Flyby source, shared library defaults or reference HTML were edited.

## Integration and limits

- One selected march per view. E22 keeps the planetary wind, regional warp,
  weather clock, tower cache and upper decks. The near march uses 34–64
  potential samples depending on tier. The chord budget falls by up to 24%
  for a distant entry. Curved intervals concentrate work near the eye.
  Empty intervals can advance an extra 155 m without shifting all subsequent
  boundaries. Stable screen phase avoids injecting noise every frame.
- weather/volume.js uses 1.48, 0.54 and 0.177 km advected scales. The finest
  fades between 0.85 and 3.7 km, medium detail between 8 and 16 km and coarse
  detail between 15 and 42 km along the ray. Both the shell entry and the
  clear part of the ray count. The low deck blends toward the orbital map
  over 44–200 km using a representative intersection. The terrain-clipped
  front and atmospheric back shares exchange over 18–31 km altitude with
  opacity compensation. This approximates the same weather system at distance.
  Individual tower silhouettes cannot be resolved from orbit. Long grazing
  rays, cloud banding near ridges and sparse low-sun samples remain limitations.
- The four-channel solar grid projects the current field sunward at eight
  heights. A 290 m contact sample supplies finer occlusion. Rebuilding in
  the current tangent frame avoids carrying a stale volume through a turn or
  rebase. Low sun, night and regions outside the grid have reduced support.
  The three-point aircraft probe uses the same near density and one outstanding
  asynchronous read at most 12 times per simulated second. The GPU driver can
  return late. Stale samples are discarded.
- The normal path retains separate terrain occlusion, mist, shafts and the
  inexpensive colour history. Changes to model, tier, pose, weather, engine,
  cabin, origin or replay reject incompatible history. The optional cloud
  depth mode stores log range and projected motion, compares old depth and
  clamps to 3×3 current neighbours. It costs two additional pairs of RGBA8
  attachments and a resolve. Leave it off by default. At 255×144 this adds
  0.56 MiB to roughly 0.65 MiB for colour history, terrain colour/depth
  and a 152² solar grid, excluding assets, other passes and driver padding.
- Dedicated coastal and storm-cell sequences retain their own renderers.
  The June archive is historical. Live map downloads do not deliver live weather.
  See bench/demo-earth/maps/CREDITS.md and the in-app sources for imagery,
  weather, terrain and aircraft attribution.

## Evidence

Chromium with SwiftShader, 432×243, Eco, depth enabled. For the external
diagnostic install Python Playwright, then run scripts/earth/opacity.py
with the saved E21.2 HTML and base, or the new file and new. Set CHROMIUM
to a browser binary if needed. The diagnostic reads the puff target only
in a test page. Across six adjacent pairs it counts opacity changes above
12/255 where either sample is at least 4/255. All fixed views scored 0%.

| Moving at 33 ms per frame | E21.2 saved | E22 | Depth lab |
| --- | ---: | ---: | ---: |
| Thoré | 0.100% | 0.695% | 1.572% |
| F-14 at 16 km | 0.148% | 0.010% | 0.024% |

The lab sequence followed the standard pass. The original E21.1 figures were
about 0.095% and 0.146%. In Thoré, E22 changed about 23 of 3332 active pixels
per pair and mean horizontal opacity difference fell from 20.12 to 16.68 bytes.
At altitude that difference rose from 22.39 to 23.00. This metric includes
motion of real edges and cannot establish absence of blur, grain or ghosting.

One frozen Silver lining frame at 213×120 was replayed with individual shader
terms disabled. The reference had 469 thin pixels and mean light 56.46 bytes.
The two-byte delta is mean absolute light plus opacity change per pixel.
These are image changes, not isolated GPU timings.

| Variant | Thin pixels | Mean light | Two-byte delta |
| --- | ---: | ---: | ---: |
| No advected detail | 384 | 55.88 | 4.765 |
| No finest scale | 484 | 56.38 | 0.592 |
| Second light tap instead of grid | 469 | 48.62 | 5.275 |
| No extra empty step | 469 | 56.46 | 0.0015 |
| Uniform spacing | 441 | 56.58 | 7.976 |
| No interior term | 469 | 52.85 | 1.803 |

Checked the Vite entry and standalone, both engines, the Atlantic descent,
night, storm views, cockpit and chase. The test network returned no live
tiles from IGN and fallback providers. Both descents stopped at DEM gap.
A controlled 200 m ground fixture exercised the jet roll, recovery and rebase.
A separate scripted Showers transect at 1450 m measured centre/left/right
density of 0.196/0.212/0.157, then zeros on exit and with gusts disabled.
Neither substitute validates uninterrupted live flight. See the accompanying
comparison for the timed software runs. SM-X115 frame rates remain unverified.
