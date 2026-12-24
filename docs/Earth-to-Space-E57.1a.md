# E57.1a · Orbital weather playback

## Try it

At the initial whole-Earth view, tap the UTC clock and select Time-lapse · 1 day in 2 min. The preset sets Day duration to 120 seconds and turns on Advance time. The previous default remains 1,800 seconds. These durations are simulation targets. A heavily loaded device can advance more slowly.

For a closer look choose Flights → Lab → One sky · Mediterranean → Orbit, then use the UTC clock. Orbit resets the scene to 11 January 2024 at 15 UTC and holds the camera at 400 km. Advance time moves the archive, light and cloud field. Clear it to hold UTC, then use Resume flight and wind to dive. Launching a new view deliberately resets the route.

## What changed

In E57.1, the freeze switch zeroed the frame delta before the UTC controls saw it. With a held One Sky view and Advance time enabled, main.js now passes elapsed time to advanceUTC first and keeps the motion step at zero. controls.js carries the explicitly advanced seconds through the route so the Flyby volume, cloud grid and shadows have a common phase. The normal moving and still routes start with their previous timing.

At 12,100 km, the archived weather already advanced, but fine structure moved on a separate slow clock. weather/june.js now supplies two bounded wind offsets and a smooth blend derived from archive time. weather/globe.js transports the procedural grain in the local low-level wind. Adjacent hours share one texture origin and replace the other at zero weight. The offsets fade from 400 to 205 km. A tracked route uses its shared phase instead. At whole-disc resolution the shader skips the unresolved regional bank samples.

The larger low, middle and high patterns retain the existing two-ended archive sampling with their respective winds. Texture evolution is a visual approximation. The original archive still contains separate recorded days. Their midnight boundaries can change weather abruptly. The ordinary flight wind remains active when solar UTC is paused.

## Verification

The source reconstruction of E57.1 matched the reference HTML byte for byte. All 330 Earth tests passed for E57.1a. Both offline checks passed in Chromium WebGL 2 with SwiftShader, including Cube and NASA viewpoints, still and moving round trips and the offline Cessna fallback.

The normal /bench/demo-earth/?survey-test entry ran a 26-frame fixed-camera check at 12,100 km. It crossed 10 and 11 UTC with the 120-second day preset and a 0.5-second simulation step. The parked 400 km test verified 15:12 and 15:24 UTC with 720 and 1,440 seconds of wind, followed by a stable pause.

A disposable instrumented copy held camera, solar time, coverage and local flight time fixed. Advancing only the orbital detail changed the image. Across the simulated hour boundary, mean absolute channel differences were 0.046 and 0.054 of 255 for the adjacent one-second steps. Restoring the original phase reproduced the initial JPEG exactly. This checks one view and one boundary. Device frame time, long playback and the appearance of motion at tablet resolution remain to be checked.
