# WaterKit V6.9P2 and P3 validation

Use the experimental World Creator with Refined rest and Worker on. The renderer still uses one XY cut and the existing XZ waves and reflections. There is no new GPU pass. The main and worker share the same fixed-step pressure solver.

## Tablet checks

- Start with Wall fall at 0.20 and 0.40 m³/s. Look for individual beads between short sheets and a dry gap beside the wall. A gap between successive packets can be physical.
- Compare Sharp lip and Round lip at 0.40 and 0.80. Look at the underside as the flow detaches. Check the bank immediately after digging.
- In Pockets, watch the left shelf during the first two seconds. Dig below the centre notch after sleep.
- Try Deep ports with matching rates, then choose a 0.02 drain, reload and close the spring. The meter shows achieved rates over two seconds. The volume quantum is 0.02 m³. A rate crossing can land one simulation tick after an exact second.
- Linked and Backflow start closed with opposite heads. Plug has a solid divider between the two submerged passage ends. Tap the middle of the divider at passage height with Dig. Reload to restore the plug.

## Numerical checks

From the repository root with the usual Three.js dependencies installed, run the following commands.

```sh
node bench/world-creator/check-contact.mjs
node bench/world-creator/check-fall-surface.mjs --shift
node bench/world-creator/check-hydraulics.mjs
for name in flight puddles rest-policy flow-course fluid-thread pool-rest free-surface surface-history surface-continuity display-motion waterkit-v6 xz-waves hybrid surface-handoff
do
  node "bench/world-creator/check-$name.mjs" || exit 1
done
```

The P2 sweep used both directions, 0, 5, 10 and 15 cm shifts, four rates and three profiles. It sampled the descending band every six ticks for six seconds. All 321,703 sampled particle centres had a wet nearest field node or a bead. Of 627,633 contour vertices in the test window, none failed the 1 mm horizontal rock tolerance. There were 1,022 near-wall vertices without a particle centre within 0.55 cells. This is a proximity diagnostic, not proof of contact. The half-cell display lattice can still misrepresent sub-grid ventilation.

| Unshifted at 0.40 m³/s | O2 mean clearance mm | P1 and P2 mm | P1 missing samples | P2 missing samples |
| --- | ---: | ---: | ---: | ---: |
| Wall fall | 244 | 243 | 512 | 0 |
| Sharp lip | 269 | 388 | 401 | 0 |
| Round lip | 213 | 225 | 63 | 0 |

Clearances are particle-weighted and use every solver tick. Surface coverage uses the 20 Hz sample set. A mesh intersection or an occlusion between samples can escape both checks. On the cave replay, O2, P1 and P2 had 165, 172 and 153 mm of settling travel and worst calming steps of 2, 6 and 2 mm. Pockets slept after 12.27 seconds, with a constant sampled left shelf centre from second two.

P3 moved 4.22 m³ each way in separate mirrored head tests. The dug plug released 4.04 m³. The test-only retracting shutter held a pressure difference of about 13.8 kPa, then released 4.20 m³. This is a prescribed obstruction test. A moving creature with two-way momentum exchange remains future work.

## Standalone verification limits

The offline files use the existing P1 shell and assets with updated source modules and the inline worker checked against the branch. A Node harness with a stub DOM and host renderer exercised preset loading and digs. It compared particle states, front triangles and edges to the source and ran the embedded worker in a real Node thread. The Three.js CPU checks cover cut and shell uploads, interpolation, handoff and swimming. GPU rendering, Android frame rate and visual acceptance remain open. No merge or deployment.
