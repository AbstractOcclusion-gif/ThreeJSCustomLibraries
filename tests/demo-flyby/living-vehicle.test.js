import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import init from 'jolt-physics';
import {createJoltHost} from '../../src/core/index.js';
import {createVehicle} from '../../src/vehicle/index.js';
import {createRoadDriver, roadTune} from '../../bench/demo-flyby/drive-train.js';
import {driveInput} from '../../bench/demo-flyby/drive-input.js';
import {indicators} from '../../bench/demo-flyby/drive-console.js';
import {createWipers} from '../../bench/demo-flyby/gt-windscreen.js';
import {createGlassRain} from '../../bench/demo-flyby/glass-rain.js';
import {createPrecipitation} from '../../src/weather/three/precipitation.js';

test('partial pedal, braking against acceleration, cancellation and reset', () => {
  const input = driveInput();
  input.held.set(3, 'go');
  input.pressure.set(3, 0.34);
  assert.equal(input.read().throttle, 0.34);
  input.held.set(4, 'brake');
  assert.ok(input.read().handBrake);
  input.clear();
  assert.equal(input.pressure.size, 0);
  assert.equal(input.read().throttle, 0);
});
test('indicators self-cancel only after committing to the indicated turn', () => {
  const signals = indicators();
  signals.toggle(-1);
  assert.equal(signals.advance(0.2, 0, 2), -1);
  assert.equal(signals.advance(0.2, 0.8, 4), 0);
  signals.advance(0.4, 0, 2);
  assert.equal(signals.selection, -1);
  signals.advance(0.1, -0.7, 4);
  signals.advance(0.1, -0.01, 2);
  assert.equal(signals.selection, 0);
  signals.toggle(2);
  signals.advance(0.1, 1, 7);
  signals.advance(0.1, 0, 7);
  assert.equal(signals.selection, 2);
  signals.toggle(2);
  assert.equal(signals.selection, 0);
});
test('blades sweep actual drops on curved GT glass, then park and release the aircraft pool', () => {
  const group = new T.Group(),
    body = new T.Group(),
    rig = new T.Group(),
    camera = new T.PerspectiveCamera(),
    scene = new T.Scene();
  const res = new Set(),
    screen = createWipers(body, res);
  const blade = body.children[0].geometry.attributes.position;
  const parked = blade.array.slice();
  screen.advance(0.05, 0, 'auto');
  assert.deepEqual(parked, blade.array);
  let hit = false;
  for (let i = 0; i < 15; i++) {
    screen.advance(1 / 30, 1, 'auto');
    hit ||= screen.clears(0.35, 0.34);
  }
  assert.ok(hit);
  assert.ok(!screen.clears(0.58, 0.55));
  assert.notDeepEqual(parked, blade.array);
  for (let i = 0; i < 31; i++) screen.advance(1 / 30, 0, 'off');
  assert.deepEqual(parked, blade.array);
  const precipitation = createPrecipitation(group),
    rain = createGlassRain(scene, group.children);
  for (let n = 0; n < 60; n++) {
    precipitation.update(0.033, {wind: {x: 0, z: 0}, daylight: 1, rain: 1, snow: 0}, camera.position);
    rain.update(0.033, camera, rig, false, 1, true, 1, screen);
  }
  assert.equal(body.children.length, 2);
  assert.ok(rain.visible);
  assert.ok(body.children[1].geometry.instanceCount <= 1200);
  rain.update(0.033, camera, rig, false, 0, false, 1);
  assert.equal(body.children.length, 1);
  assert.equal(scene.children.length, 1);
  assert.ok(!rain.visible);
  rain.dispose();
  precipitation.dispose();
  for (const r of res) r.dispose();
});
test('30 Hz controls drive real automatic shifts, coast, stop, reverse and resume in manual', async () => {
  const J = await init(),
    host = createJoltHost(J);
  host.addBox({halfExtents: [200, 0.5, 500], position: [0, -0.5, 0]});
  const body = host.addBox({halfExtents: [0.82, 0.25, 2.1], position: [0, 0.9, 0], mass: 1050});
  const vehicle = createVehicle({
    J,
    jolt: host.jolt,
    body,
    layer: host.layers.moving,
    ...roadTune,
    engineTorque: 215,
    fourWheelDrive: 0,
    wheelRadius: 0.322,
    halfTrack: 0.63,
    suspensionMount: 0.15,
    suspensionMin: 0.15,
    suspensionMax: 0.4,
  });
  const driver = createRoadDriver(vehicle);
  const input = {steer: 0};
  function roll(frames, throttle) {
    for (let n = 0; n < frames; n++) {
      driver.apply(input, {throttle, handBrake: false}, 1 / 30);
      for (let i = 0; i < 4; i++) {
        vehicle.update(input);
        host.step(1 / 120);
      }
      vehicle.readWheels();
      driver.read();
    }
  }
  try {
    roll(30, 0);
    assert.equal(driver.data.rpm, 1000);
    driver.manual(true);
    roll(100, 0);
    assert.ok(Math.abs(vehicle.speed) < 0.08, 'No creep at rest');
    driver.manual(false);
    roll(200, 1);
    assert.equal(driver.data.gear, 2);
    assert.ok(vehicle.speed * 3.6 > 35 && vehicle.speed * 3.6 < 41);
    driver.limit = 60;
    roll(190, 1);
    assert.equal(driver.data.gear, 3);
    assert.ok(vehicle.speed * 3.6 > 53 && vehicle.speed * 3.6 < 61);
    const speed = vehicle.speed;
    roll(10, 0);
    assert.ok(vehicle.speed < speed);
    for (let n = 0; n < 120 && vehicle.speed > 0.35; n++) roll(1, -1);
    roll(5, -1);
    assert.equal(driver.data.brake, 1);
    assert.ok(vehicle.speed > -0.35);
    roll(55, -1);
    assert.equal(driver.data.gear, -1);
    assert.ok(vehicle.speed < -2);
    assert.ok(driver.manual(true));
    roll(65, 1);
    assert.ok(driver.data.manual && driver.data.gear === 1 && vehicle.speed > 0);
    assert.ok(driver.shift(1));
    roll(15, 1);
    assert.equal(driver.data.gear, 2);
    driver.reset();
    assert.equal(driver.data.gear, 1);
    driver.manual(false);
    assert.equal(driver.data.manual, false);
  } finally {
    vehicle.dispose();
    host.dispose();
  }
});
