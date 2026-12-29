import test from 'node:test';
import assert from 'node:assert/strict';
import {CAPS, flightBudget} from '../../bench/demo-flyby/performance.js';
import {shaftShare} from '../../bench/demo-flyby/light.js';
import {makeBands, tileSizes} from '../../bench/demo-flyby/spectrum.js';

function drive(b, hz, seconds) {
  let frames = 0,
    time = 0;
  for (let i = 0; i <= seconds * hz; i++) {
    const dt = b.tick((1000 * i) / hz);
    if (dt < 0) continue;
    frames++;
    time += dt;
    b.sample();
  }
  return {frames, time};
}
test('30 Hz pacing advances the full flight clock across refresh rates', () => {
  for (const hz of [30, 60, 90, 120]) {
    const b = flightBudget(),
      {frames, time} = drive(b, hz, 5);
    assert.equal(frames, 151);
    assert.ok(Math.abs(time - 5) < 1e-6);
    assert.ok(Math.abs(b.fps - 30) < 0.01);
    assert.ok(b.p90 < 34);
  }
});
test('Auto responds to sustained misses, preserves light shafts and honours manual settings', () => {
  const b = flightBudget();
  drive(b, 20, 5);
  assert.equal(b.level, 0);
  assert.ok(b.tier.airSteps >= 14);
  b.setMode('fine');
  drive(b, 20, 5);
  assert.equal(b.level, 6);
  b.setMode('auto');
  b.limit(0);
  assert.equal(drive(b, 60, 12).frames, 721);
  assert.ok(b.level > 3);
  b.reset();
  assert.equal(b.tick(30000), 0);
});
test('a 60 cap paces a fast display and leaves quality aiming for 30', () => {
  const b = flightBudget();
  b.limit(60);
  assert.equal(drive(b, 120, 5).frames, 301);
  b.reset();
  const level = b.level;
  drive(b, 40, 5);
  assert.ok(b.level >= level);
  assert.deepEqual(CAPS, [30, 60, 0]);
});
test('daylight shafts need cloud gaps, dusk keeps them in a clear sky', () => {
  assert.equal(shaftShare(0, 0), 0);
  assert.equal(shaftShare(0, 0.13), 0);
  assert.equal(shaftShare(0, 1), 1);
  assert.equal(shaftShare(1, 0), 1);
  assert.ok(shaftShare(0.17, 0) < 0.15);
});
test('wind and swell have independent unit significant height and dispersive phase speed', () => {
  const bands = makeBands();
  assert.equal(bands.length, 16);
  for (const group of ['wind', 'swell']) {
    const set = bands.filter((b) => b.group === group);
    assert.ok(Math.abs(4 * Math.sqrt(set.reduce((v, b) => v + 0.5 * b.gain ** 2, 0)) - 1) < 1e-7);
    for (const b of set) assert.ok(Math.abs(b.omega ** 2 / b.k - 9.81) < 1e-8);
  }
  assert.equal(tileSizes.length, 4);
  assert.ok(tileSizes[1] / tileSizes[0] > 4.2);
});
