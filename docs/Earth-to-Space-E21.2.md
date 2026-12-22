# E21.2 · Manual rolls and cloud turbulence

This build includes E21.1's cloud stability changes. The Flyby 17 reference is unchanged.

## Flying

Open Earth-to-Space-E21.2.html. For the F-14 choose Fly World, From Lacabarède. Use Wi-Fi for live terrain. The Thoré Cessna survey works offline.

- Move the joystick to take over. Use the inner half for ordinary turns. Hold it near the left or right edge to roll continuously. Centre it near wings level to settle. The chase camera follows a fraction of bank and the nose or cockpit camera follows the full roll.
- Leave room above terrain. For a barrel roll, pitch up first, then hold the stick diagonally up and sideways. Up-stick increases lift along the rotating wing normal. Release near upright. Airspeed, pitch and entry angle affect the exit height. Keyboard controls use the arrows or WASD.
- Rejoin returns to guided flight. Terrain clearance, missing elevation holds, altitude limits and route safeguards remain active. At 16 km the jet is well above the turbulent cumulus layer.
- Try Showers in Simulated sky. Cross a cloud at roughly 1–2 km above sea level. The flight label shows the simulated cloud density at the fuselage. Toggle Cloud turbulence under Settings to compare. Terrain-aware clouds controls visual clipping separately.

## Implementation and limits

The Cessna passes aileron and elevator commands into Flyby's fixed-step rigid body solver during rolls. The F-14 uses an assisted model with bounded pitch, controlled speed, rotating lift and roll rate. It does not model a real Tomcat's full flight envelope. The joystick blends into roll control between 48% and 68% lateral displacement. Auto retains its tuned bank response. Chase camera roll and terrain prediction remain continuous through inversion.

The visible cumulus pass and the aircraft probe share density evaluation. A three-pixel target samples the fuselage and wing positions at most 12 times per simulated second, with a single asynchronous read outstanding. These values drive Flyby's Atmosphere gusts, updrafts, cloud entry and wing shear in the 120 Hz flight loop. Samples expire if late. The probe uses local wind at the aircraft, so shape and visible cloud edges may differ slightly. The effect applies to simulated low 3D cumulus between approximately 620 and 4,100 m above sea level. High decks, fog and clear sky do not produce this turbulence.

Test with npm run test:earth. The aerobatics tests cover both directions, inverted attitude, path deflection, recovery, cloud entry and decay on both aircraft. See Earth-to-Space-E21.1.md for the engine comparison and cloud stability measurements. Real tablet performance and the preferred strength of turbulence still need a device playtest.
