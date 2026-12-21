# WaterKit V6.9N2 · Spill edges and paired flow

## Tablet checks

Select a rate and tap any preset to reload. Spring and Drain switch independently. The meter uses actual port volumes over roughly two seconds of simulation. Δ tracks cumulative input minus output since loading. Particle quanta are 0.02 m³, so individual readings can differ slightly from the requested rate.

| Preset | What to try | What to watch |
| --- | --- | --- |
| Steady | Leave both open at 0.40 for a minute, then stop Spring and later Drain | Look for a local XZ wake, steady distant reflections and a falling level after shutoff. Airborne water counts as stored. |
| At rim | Wait three seconds, then turn on Spring only | Check both contacts at maximum zoom. The upper pool should spill to the right once enough water arrives. |
| At rim | Reload, dig through the middle crest, then try filling the occupied outlet | Look for immediate transport, no old surface across the gap and rejection of occupied soil. |
| Cascade | Run both ports, pause, reopen, then turn off Drain | The lower basin can fall while water travels. Equal flow holds total storage, not each individual level. |
| Dry start | Run both, close Spring, wait until Drain is uncovered | Outflow starts only when particles reach the sink. There is no stored credit for dry time. |
| Steady | Repeat at 0.20, 0.60 and 0.80 | Higher rates can sustain a fully moving pool. Watch for double surfaces, stutters and holes. |
| Fluid cave | Swim with the ball, open tunnel and skylight, test two regions and stop all ports | Check sleep, droplet impacts, ripple interference, digging and distant bank stability. |

## Why the clearance is local

A universal height reduction would move unrelated pools and could mask an overflow. The refined fit finds local high points on the oriented floor outline. It confirms the bank just under the crest and limits the visual offset to the lesser of 4% of a terrain cell and one particle's area divided by the measured width. The test sill leaves about 2 mm. The optical depth bias uses at most half the available gap. Capacity failure releases the fit and the old rim ribbon. The particle solver, transfer rates and ledger stay authoritative.

The jet can arrive during the original 1.2 s handover. A quiet receiver can now respond during that transition. Local measured drainage contributes to the arrival estimate when net volume stays constant. A brief velocity spike has a 0.10 s tolerance. Violent motion and overtopping can release the fit immediately. No new wave solver or extra reflection pass is used.

## Numerical replay

Run `node bench/world-creator/check-flow-course.mjs` with the existing WaterKit checks. Physics used 120 Hz. The comparison below used 20 surface samples per second for 12 seconds from cold start with both ports at 0.40 m³/s. Waterline measurements use the reconstructed front cut at x = −1.5 m from seconds 2–12, before the separate XZ displacement. Velocity and acceleration use successive finite differences.

| Steady | N1 at 49168da | N2 |
| --- | ---: | ---: |
| Samples with fitted upper pool | 16 / 240 | 240 / 240 |
| Waterline range | 83.47 mm | 4.54 mm |
| RMS velocity | 146.24 mm/s | 5.14 mm/s |
| RMS acceleration | 3320.27 mm/s² | 53.90 mm/s² |
| Total stored | 7.76 m³ | 7.76 m³ |

The closed rim already showed zero motion after two seconds in both versions. Its fitted coverage changed from 0/100 to 100/100. N2 also kept 1440/1440 steady fits over 60 seconds at 24 Hz, moving 23.98 m³ each way. A 15 Hz replay retained 180/180. Cascade moved 9.98 m³ each way in 25 seconds. Dry start took in 4.78 m³ and discharged 3.04 m³ over 12 seconds.

The packaged script and inline Worker were exercised in Node with a stand-in renderer. The original cave and four flow scenes ran, including toggles and terrain edits. These tests do not establish browser rendering quality or Android frame rate.
