// What the race demo's own parts share: the car as it is set up for racing, the drivers, the view and the race.
// Everything here is the demo's; the tools keep their own defaults.
import {VEHICLE_PRESETS} from '../../src/vehicle/index.js';

// The car: the vehicle tool's race set-up, on a body of this mass (kg). chassis: a low, flat physics box as wide and
// long as the model (halfHeight m), so it resists tipping. suspension (m): mounts above the chassis centre and travel.
// drop: m above the road a car is set down from.
export const CAR = Object.freeze({
 mass: 1300,
 chassis: {halfHeight: .25},
 suspension: {mount: .1, min: .1, max: .28},
 drop: .5,
 setup: VEHICLE_PRESETS.race,
 transmission: {upRPM: 5600, downRPM: 3000, switchTime: .1},   // quick shifts, held gears
 // What changes for who drives. The player's stick is already progressive (drive-input.js): a gentler curve on top.
 // A rival's driver steers by small corrections: it gets a straight, quick wheel.
 player: {steerCurve: 1.2},
 rival: {steerCurve: 1, steerRate: 9, steerReturn: 12},
 // Paint of each car on the grid: the player's first.
 paints: [0xb5121b, 0x1456c8, 0xe2b007, 0x2a9d54, 0xe8e8ea, 0x18181a],
});
export const RIVAL_COUNT = 3;   // cars on the grid besides the player's: fewer on a device that struggles
// The other drivers, in grid order (the player starts behind them). pace: the share of the speed the road allows that
// each one drives at. lane: its line, as a share of the road's usable half width to the left of the centre: the side
// of the grid it starts on.
export const RIVALS = Object.freeze([
 {lane: .35, pace: 1},
 {lane: -.35, pace: .96},
 {lane: .35, pace: .92},
]);
// What every rival's driver is told about this car: the grip and braking it can count on (m/s2), its top speed (m/s),
// how far ahead it aims and how much it turns the wheel for an error (rad at which it is at full lock).
export const RIVAL_CAR = Object.freeze({cornerGrip: 11.5, braking: 9, topSpeed: 60, lookAhead: 8, lookAheadTime: .42, fullLock: .3});
// A rival that has not moved this far (m) in this long (s) is put back on the road.
export const STUCK = Object.freeze({distance: 3, seconds: 4});
// Chase camera: arm (m), angle above the car (rad), look-at height (m), how fast it swings behind the car (1/s), how
// much longer the arm is and how much wider the view (degrees) at `fastSpeed` m/s.
export const VIEW = Object.freeze({distance: 5.6, pitch: .2, height: 1.05, fov: 52, follow: 5, near: .3, far: 20000, stretch: .22, widen: 16, fastSpeed: 55});
// The finished frame, as the camera tool's post grades it: a little bloom on the bright (lamps, sun on steel and
// paint), contact shade under things, a filmic curve with some punch, darker corners.
export const LOOK = Object.freeze({enabled: true, antialias: true, ao: false, aoStrength: .8, aoRadius: .6, bloom: .26, bloomThreshold: 1.05, bloomRadius: .55,
 exposure: 1.08, contrast: 1.1, saturation: 1.1, vignette: .28});
export const COUNTDOWN = 3;          // s before the lights go out
export const SHADOW_SCAN_SECONDS = 2; // how often new materials are given the sun's shadows
export const MS_TO_KMH = 3.6;
