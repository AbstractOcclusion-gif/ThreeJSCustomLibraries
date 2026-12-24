# E55.0 · Speed Flight

This experiment follows the E54.3 merge at `9128214` on `experiment/earth-to-space-unified`. Use Classic to compare framing in flight or revert the E55.0 camera commit to remove the experiment.

## Tablet flight

Open Settings → Fly F-14 offline. This switches Fly World to cached only, Keep detail and Auto flight at 1,800 km/h, starting at 6,100 m above the current Fly World location. High fallback allows a flight with no terrain in the cache. To compare closer terrain, fly the built-in Thoré Cessna route. To resume live streaming, clear Cached only in Fly World.

Tap the camera mode on the flight deck to cycle between three views without restarting. Classic uses the E54 boom and field of view. Chase increases the distance and narrows the lens. Speed adds peripheral blur, initially at 70%. Settings includes the same mode selector and a strength slider. Cockpit keeps its own field of view. No new effects apply to orbit or the map. The original forest controls and quality defaults stay available.

## Implementation and checks

- The camera responds to simulated velocity in metres per second. It smooths acceleration and braking independently of frame rate. The landscape jet goes from 32 m and 52° to 43.84 m and 42°. A pitch correction keeps the projected vertical position steady. No flight physics, steering curves or streaming limits change.
- The Earth shader samples three positions towards the image centre near the edges. This adds texture reads to the final composite. It uses no extra render target or pass. The Flyby post factory accepts an optional filter. Its standalone caller supplies none. The world aircraft and HUD draw separately.
- The test suite checks framing at three aspect ratios, 30 and 60 Hz response, cockpit and orbit exclusions, practice profiles and the unchanged draw count. Offline Chromium checks cover the F-14 launch, flight deck controls, cockpit, zero blur and both renderers. An independent WebGL pattern test compares motion off, on and off again.
- Software rendering cannot measure the Galaxy Tab A9 frame budget. Compare the three modes at the same altitude and thrust. Watch for edge softness during fast rolls, cloud streaks, low passes near trees and the transition to cockpit. Uncached live scenery and the full practice fleet still need device playtesting.
