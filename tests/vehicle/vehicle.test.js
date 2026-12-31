// The vehicle tool on the core Jolt host: it settles on its wheels, drives under throttle, slows when let go, and its
// hook tells where its wheels roll.
import test from 'node:test';
import assert from 'node:assert/strict';
import initJolt from 'jolt-physics';
import {createJoltHost} from '../../src/core/index.js';
import {createVehicle} from '../../src/vehicle/index.js';

const J = await initJolt();
const STEP = 1 / 60;
const FLOOR = {halfExtents: [200, .5, 200], position: [0, -.5, 0]};   // top at y = 0
const CHASSIS = {halfExtents: [.9, .25, 2.1], mass: 1500, drop: 1.2};   // m, kg, m above the floor
function world() {
  const host = createJoltHost(J);
  host.addBox(FLOOR);
  const body = host.addBox({halfExtents: CHASSIS.halfExtents, position: [0, CHASSIS.drop, 0], mass: CHASSIS.mass});
  const vehicle = createVehicle({J, jolt: host.jolt, body, layer: host.layers.moving});
  const position = {}, quaternion = {};
  const run = (seconds, input = {}) => {
    for (let t = 0; t < seconds; t += STEP) {
      vehicle.update(input);
      host.step(STEP);
      vehicle.readWheels();
    }
    host.readPose(body, position, quaternion);
    return position;
  };
  return {vehicle, run, dispose() { vehicle.dispose(); host.dispose(); }};
}

test('it settles on its four wheels', () => {
  const {vehicle, run, dispose} = world();
  const at = run(3);
  assert.equal(vehicle.wheels.length, 4);
  assert.ok(vehicle.wheels.every(wheel => wheel.grounded), 'all four wheels on the ground');
  assert.ok(at.y > 0 && at.y < CHASSIS.drop, `chassis held above the floor: ${at.y}`);
  assert.ok(Math.abs(vehicle.speed) < .1, 'at rest');
  dispose();
});

test('it drives under throttle, slows when let go, and tells its wheel tracks', () => {
  const {vehicle, run, dispose} = world();
  let tracks = 0;
  const stop = vehicle.subscribe(event => { if (event.type === 'vehicle:track') tracks++; });
  run(2);
  const start = {...run(0)};
  run(4, {throttle: 1});
  const fast = vehicle.speed, moved = run(0);
  assert.ok(fast > 5, `speed after 4 s: ${fast} m/s`);
  assert.ok(Math.hypot(moved.x - start.x, moved.z - start.z) > 8, 'it moved');
  assert.ok(tracks > 10, `track events: ${tracks}`);
  run(4);
  assert.ok(vehicle.speed < fast * .7, `coasting slows it: ${vehicle.speed} from ${fast}`);
  stop();
  dispose();
});

test('Jolt reports real revs, handles sequential shifts and accepts an independent service brake', () => {
  const {vehicle, run, dispose} = world();
  try {
    run(1);
    const out = {};
    assert.equal(vehicle.readDrivetrain(out), out);
    assert.equal(out.manual, false);
    assert.ok(vehicle.selectGear(1));
    run(2, {throttle: 1});
    vehicle.readDrivetrain(out);
    assert.equal(out.gear, 1);
    assert.ok(out.rpm > 1000 && out.manual);
    assert.equal(vehicle.selectGear(-1), false);
    assert.equal(vehicle.selectGear(99), false);
    assert.ok(vehicle.selectGear(2));
    run(.4, {throttle: .6});
    assert.equal(vehicle.readDrivetrain(out).gear, 2);
    const speed = vehicle.speed;
    run(.45, {brake: .55, throttle: 1});
    vehicle.readDrivetrain(out);
    assert.ok(vehicle.speed < speed && out.throttle === 0 && Math.abs(out.brake - .55) < .001);
    run(2, {brake: 1});
    assert.ok(vehicle.selectGear(-1));
    run(1, {throttle: -1});
    assert.ok(vehicle.speed < -1);
    assert.ok(vehicle.selectGear(null));
    assert.equal(vehicle.readDrivetrain(out).manual, false);
  } finally { dispose(); }
  assert.throws(() => vehicle.readDrivetrain(), /disposed/);
});

// ---- Steering, aids, pedals and presets
import {createPedals, VEHICLE_PRESETS} from '../../src/vehicle/index.js';
import {createSteering} from '../../src/vehicle/steering.js';

test('the steering shapes the stick, turns over time and takes lock away with speed', () => {
  const settings = {maxSteerDegrees: 30, steerFadeSpeed: 12, cornerGrip: 0, steerCurve: 1, steerRate: 0, steerReturn: 0}, steering = createSteering(settings, 2.6);
  assert.equal(steering.update(1, 0, STEP), 1, 'full lock at rest');
  assert.ok(Math.abs(steering.update(1, 12, STEP) - .5) < 1e-9, 'the plain fade: half lock at its speed');
  // Limited to what the tyres hold: at 40 m/s a 2.6 m wheelbase turning at 12 m/s2 needs atan(2.6 x 12 / 1600).
  settings.cornerGrip = 12;
  assert.ok(Math.abs(steering.update(1, 40, STEP) * 30 * Math.PI / 180 - Math.atan(2.6 * 12 / 1600)) < 1e-9);
  assert.equal(steering.limit(3), 1, 'all of it at low speed');
  settings.steerCurve = 2;
  assert.ok(Math.abs(steering.update(.5, 0, STEP) - .25) < 1e-9, 'the curve makes the middle of the stick finer');
  settings.steerCurve = 1; settings.steerRate = 2; settings.steerReturn = 6; steering.reset();
  assert.ok(Math.abs(steering.update(1, 0, .1) - .2) < 1e-9, 'it turns at its rate');
  assert.ok(Math.abs(steering.update(0, 0, .01) - .14) < 1e-9, 'and comes back faster');
});

test('the race set-up holds its line: full stick at speed is a steady curve, not a spin', () => {
  const host = createJoltHost(J);
  host.addBox({halfExtents: [3000, .5, 3000], position: [0, -.5, 0]});
  const body = host.addBox({halfExtents: [.97, .25, 2.2], position: [0, .8, 0], mass: 1300});
  const vehicle = createVehicle({J, jolt: host.jolt, body, layer: host.layers.moving, ...VEHICLE_PRESETS.race});
  const FAST = 40, position = {}, quaternion = {};   // m/s
  const step = input => { vehicle.update(input, STEP); host.step(STEP); };
  for (let t = 0; t < 25; t += STEP) step({throttle: vehicle.speed < FAST ? 1 : 0});
  assert.ok(vehicle.speed > FAST - 2, `it reaches ${FAST} m/s: ${vehicle.speed.toFixed(1)}`);
  let worst = 0, sideways = 0;
  for (let t = 0; t < 4; t += STEP) {
    step({throttle: vehicle.speed < FAST ? .6 : 0, steer: 1});
    host.readPose(body, position, quaternion);
    const {x, y, z, w} = quaternion, heading = Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)), velocity = body.GetLinearVelocity();
    const along = velocity.GetX() * Math.sin(heading) + velocity.GetZ() * Math.cos(heading), across = velocity.GetX() * Math.cos(heading) - velocity.GetZ() * Math.sin(heading);
    worst = Math.max(worst, Math.abs(Math.atan2(across, along)));
    if (t > 2) sideways = Math.max(sideways, Math.abs(body.GetAngularVelocity().GetY() * vehicle.speed));
  }
  assert.ok(worst < .14, `the body stays within 8 degrees of its path: ${(worst * 180 / Math.PI).toFixed(1)}`);
  assert.ok(sideways > 9 && sideways < 17, `it corners near the grip it is set for: ${sideways.toFixed(1)} m/s2`);
  assert.ok(vehicle.wheels.every(wheel => Number.isFinite(wheel.slip.across)), 'the tyres tell their slip');
  vehicle.set('yawAssist', 0);
  assert.equal(vehicle.settings.yawAssist, 0);
  assert.throws(() => vehicle.set('grip', 2), /Not a live vehicle setting/);
  assert.throws(() => vehicle.set('drag', -1), /must be within/);
  vehicle.dispose(); host.dispose();
});

test('the pedals bring the throttle on progressively and stop the car before they reverse it', () => {
  const {vehicle, run, dispose} = world(), pedals = createPedals(vehicle, {topSpeed: 10});
  run(2);
  const first = pedals.apply({throttle: 1}, STEP).throttle;
  assert.ok(first > 0 && first < .2, `a pressed pedal comes on over time: ${first}`);
  for (let t = 0; t < 8; t += STEP) run(STEP, pedals.apply({throttle: 1}, STEP));
  assert.ok(vehicle.speed > 8 && vehicle.speed < 11, `held under its top speed: ${vehicle.speed.toFixed(1)} m/s`);
  const braking = pedals.apply({throttle: -1}, STEP);
  assert.ok(braking.brake === 1 && braking.throttle === 0, 'the brake pedal brakes a moving car');
  for (let t = 0; t < 6 && vehicle.speed > .3; t += STEP) run(STEP, pedals.apply({throttle: -1}, STEP));
  let reversing = false;
  for (let t = 0; t < 3; t += STEP) { const input = pedals.apply({throttle: -1}, STEP); run(STEP, input); reversing ||= input.throttle < 0; }
  assert.ok(reversing && vehicle.speed < -.5, `held at rest, it reverses: ${vehicle.speed.toFixed(1)} m/s`);
  assert.throws(() => createPedals(vehicle, {gear: 2}), /Unknown pedal option/);
  dispose();
});
