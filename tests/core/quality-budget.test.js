import test from 'node:test';
import assert from 'node:assert/strict';
import {createQualityBudget} from '../../src/core/index.js';
import {createWaterQuality, WATER_QUALITY_LEVELS} from '../../src/water/index.js';

// Runs `seconds` of a device whose frame takes `fixed` ms plus `perMegapixel` ms, on a 60 Hz screen. Returns the levels it went through.
function play(quality, seconds, {fixed, perMegapixel}, clock) {
  const levels = [quality.level], end = clock.now + seconds * 1000;
  while (clock.now < end) {
    clock.now += Math.max(1000 / 60, fixed + perMegapixel * WATER_QUALITY_LEVELS[quality.level].pixels / 1e6);
    if (quality.tick(clock.now)) levels.push(quality.level);
  }
  return levels;
}

test('water quality settles at the target on slow and fast devices, without bouncing', () => {
  for (const [name, device] of Object.entries({tablet: {fixed: 13, perMegapixel: 80}, phone: {fixed: 8, perMegapixel: 40}, between: {fixed: 15, perMegapixel: 12}})) {
    const quality = createWaterQuality({ocean: {caustics: {settings: {}}}}), clock = {now: 0};
    play(quality, 60, device, clock);
    const settled = play(quality, 60, device, clock);
    assert.ok(settled.length <= 5, `${name} changed level ${settled.length - 1} times in a minute`);
    assert.ok(quality.fps >= 36, `${name} holds ${quality.fps.toFixed(0)} fps`);
  }
  const quality = createWaterQuality({ocean: {caustics: null}});
  play(quality, 60, {fixed: 2, perMegapixel: 1}, {now: 0});
  assert.equal(quality.level, WATER_QUALITY_LEVELS.length - 1);
});

test('a hidden page does not count as slow, and a mode other than auto holds its level', () => {
  const ocean = {caustics: {settings: {}}}, quality = createWaterQuality({ocean}), clock = {now: 0}, steady = {fixed: 21, perMegapixel: 0};
  play(quality, 5, steady, clock);
  const {level} = quality;
  for (let i = 0; i < 10; i++) { clock.now += 60000; play(quality, .5, steady, clock); }
  assert.equal(quality.level, level);
  quality.mode = 'eco';
  assert.equal(ocean.caustics.settings.every, WATER_QUALITY_LEVELS[0].causticsEvery);
  play(quality, 20, {fixed: 2, perMegapixel: 0}, clock);
  assert.equal(quality.level, 0);
  assert.throws(() => { quality.mode = 'other'; }, /Unknown water quality mode/);
  assert.throws(() => { quality.targetFps = 0; }, RangeError);
});

test('each climb that does not hold makes the next one wait longer, a real slowdown resets the wait', () => {
  const budget = createQualityBudget({levels: ['a', 'b', 'c'], modes: {auto: 1}, fps: {urgent: 10, low: 30, high: 50, slowWindows: 1, fastWindows: 2, maxFastWindows: 8}});
  const climb = () => { let n = 0; do n++; while (!budget.sample(60)); return n; }, drop = () => { while (!budget.sample(20)); };
  assert.equal(climb(), 3); drop();     // one measure is left out after each change
  assert.equal(climb(), 5); drop();
  assert.equal(climb(), 9); drop(); drop();
  assert.equal(budget.tier, 'a');
  assert.equal(climb(), 3);
});
