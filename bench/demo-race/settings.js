// What the race demo's own parts share: the car as it is set up for racing, the drivers, the view and the race.
// Everything here is the demo's; the tools keep their own defaults.

// The SUV as a race car. chassis: a low, flat physics box as wide and long as the model (halfHeight m, mass kg), so it
// resists tipping. suspension (m): mounts above the chassis centre, travel, and the length it settles at under this
// mass, as measured for this model by the vehicle page. drop: m above the road a car is set down from.
export const CAR = Object.freeze({
 chassis: {halfHeight: .25, mass: 1500},
 suspension: {mount: .15, min: .15, max: .4, rest: .33},
 drop: .6,
 // The vehicle tool's options: arcade handling. Wide tyres' worth of grip, a strong engine, firm springs and bars, full
 // lock kept longer at speed, and little engine braking so a lifted throttle coasts.
 drive: {grip: 2.6, engineTorque: 1150, brakeTorque: 4200, handBrakeTorque: 6000, maxSteerDegrees: 30, steerFadeSpeed: 26,
  suspensionFrequency: 2.3, suspensionDamping: .75, antiRollStiffness: 9000, coastBrake: .03, fourWheelDrive: 1},
 transmission: {upRPM: 5400, downRPM: 2900, switchTime: .12},   // quick shifts, held gears
 downforce: 2.6,   // N per (m/s)^2 pressing a car with a wheel on the ground into the road: it holds the banked curves
 // Paint of each car on the grid, multiplied into the model's colours: the player's first.
 tints: [0xffffff, 0xff9a82, 0x8ec5ff, 0xffe08a],
});
// The other drivers, in grid order (the player starts behind them). pace: the share of the speed the road allows that
// each one drives at. lane: its line, as a share of the road's usable half width to the left of the centre: the side
// of the grid it starts on.
export const RIVALS = Object.freeze([
 {lane: .35, pace: 1},
 {lane: -.35, pace: .96},
 {lane: .35, pace: .92},
]);
// What every rival's driver is told about this car: the grip and braking it can count on (m/s2) and its top speed (m/s).
export const RIVAL_CAR = Object.freeze({cornerGrip: 15, braking: 9, topSpeed: 52, lookAhead: 8, lookAheadTime: .4});
// A rival that has not moved this far (m) in this long (s) is put back on the road.
export const STUCK = Object.freeze({distance: 3, seconds: 4});
// Chase camera: arm (m), angle above the car (rad), look-at height (m), how fast it swings behind the car (1/s), and
// how much longer the arm is at `fastSpeed` m/s.
export const VIEW = Object.freeze({distance: 7.5, pitch: .26, height: 1.3, fov: 58, follow: 4.5, near: .3, far: 20000, stretch: .25, fastSpeed: 50});
export const COUNTDOWN = 3;          // s before the lights go out
export const STEER_RATE = 3.2;       // 1/s: how fast a held key turns the wheel from straight to full lock
export const SHADOW_SCAN_SECONDS = 2; // how often new materials are given the sun's shadows
export const MS_TO_KMH = 3.6;
