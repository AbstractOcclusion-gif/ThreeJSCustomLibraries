import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Color, Vector4} from 'three';
import {DayCycle, createWeatherSystem} from '../../src/weather/index.js';
import {CUMULUS_LIGHTS} from '../../src/weather/three/cumulus.js';
import {updateFlightLight} from '../../bench/demo-flyby/clock.js';

test('Flyby blends the lighting cache continuously through midnight and preserves the sunset view', () => {
  const day = new DayCycle(CUMULUS_LIGHTS.sunset);
  const weights = new Vector4();
  const volume = {uniforms: {flightLight: {value: weights}, dusk: {}}, horizon: {value: new Color()}};
  updateFlightLight(day, volume);
  assert.deepEqual(weights.toArray(), [0, 0, 1, 1]);
  assert.equal(volume.uniforms.dusk.value, 1);
  let previous;
  for (let m = 0; m <= 1440; m++) {
    day.setHour(m / 60);
    updateFlightLight(day, volume);
    assert.ok(weights.toArray().every((n) => n >= 0 && n <= 1));
    assert.ok(Math.abs(weights.x + weights.y + weights.z - 1) < 1e-8);
    if (previous) assert.ok(weights.clone().sub(previous).length() < 0.05);
    if (m === 0 || m === 1440) assert.equal(weights.w, 0);
    if (m === 720) assert.equal(weights.w, 1);
    previous = weights.clone();
  }
});

test('Time and weather automation are independent and pause together', () => {
  const system = createWeatherSystem({day: {hour: 23, cycleSeconds: 24}, weather: {seed: 17}});
  const {day, weather} = system;
  const start = weather.target;
  day.configure({auto: true});
  system.update(2);
  assert.equal(day.hour, 1);
  assert.equal(weather.target, start);
  day.configure({auto: false});
  weather.setAuto(true, {holdSeconds: [1, 1], transitionSeconds: [0.5, 0.5]});
  system.update(1.25);
  assert.ok(weather.transitioning);
  assert.equal(day.hour, 1);
  day.configure({auto: true});
  system.update(0.125);
  assert.equal(day.hour, 1.125);
  assert.equal(weather.elapsed, 0.375);
  system.update(0);
  assert.equal(weather.elapsed, 0.375);
  assert.equal(day.hour, 1.125);
});
