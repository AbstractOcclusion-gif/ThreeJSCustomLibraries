import {test} from 'node:test';
import assert from 'node:assert/strict';
import {seaTargets, advanceSea, CLEAR_WIND, HEIGHT_LIMITS} from '../../bench/demo-flyby/sea-state.js';
import {makeBands, waveGain} from '../../bench/demo-flyby/spectrum.js';

function snapshot(speed, mode = 'auto') {
  const waves = {},
    heights = {};
  seaTargets(mode, speed, waves);
  advanceSea(heights, waves, 0, true);
  return heights;
}

test('Auto ranges from glass to breaking seas while preserving the original Cumulus energy', () => {
  const clear = snapshot(CLEAR_WIND),
    cumulus = snapshot(9),
    storm = snapshot(20);
  assert.equal(snapshot(0).combined, 0);
  assert.ok(clear.combined > 0.6 && clear.combined < 0.8);
  assert.ok(clear.wind > 0.2 && clear.wind < 0.26); // visible ripples below the whitecap threshold
  assert.ok(clear.swell > 2 * clear.wind);
  assert.equal(clear.breakers, 0);
  assert.ok(Math.abs(cumulus.combined - 2.26) < 0.01);
  assert.equal(cumulus.longSwell, 0);
  assert.ok(storm.combined > 11 && storm.breakers > 0.99);
  assert.ok(storm.combined > snapshot(20, 'rough').combined);
  assert.equal(snapshot(45).combined, Math.hypot(HEIGHT_LIMITS.significantWaveHeight, HEIGHT_LIMITS.swellHeight));
});

test('Light wind adds swell without a height jump or a dip as the breeze builds', () => {
  let previous = snapshot(0);
  for (let step = 1; step <= 900; step++) {
    const next = snapshot(step / 100);
    for (const band of ['wind', 'swell']) {
      const rise = next[band] - previous[band];
      assert.ok(rise > 0 && rise < 0.01);
    }
    previous = next;
  }
  assert.equal(previous.wind, 1.23);
  assert.equal(previous.swell, 1.9);
});

test('Fixed and manual sea heights ignore wind until Auto resumes', () => {
  assert.equal(snapshot(20, 'calm').combined, 0);
  assert.deepEqual(snapshot(0, 'rough'), snapshot(20, 'rough'));
  const waves = {significantWaveHeight: 2, swellHeight: 3};
  seaTargets('manual', 0, waves);
  assert.deepEqual(waves, {significantWaveHeight: 2, swellHeight: 3});
  seaTargets('auto', 0, waves);
  assert.equal(waves.swellHeight, 0);
});

test('Swell settles slower than wind waves and damping is frame-rate independent', () => {
  function settle(fps) {
    const heights = snapshot(20),
      waves = {};
    seaTargets('auto', 0, waves);
    for (let i = 0; i < fps; i++) advanceSea(heights, waves, 1 / fps, false);
    return heights;
  }
  const sea = settle(30),
    initial = snapshot(20);
  assert.ok(sea.wind > 0 && sea.wind / initial.wind < sea.swell / initial.swell);
  assert.ok(sea.combined < initial.combined);
  assert.ok(Math.abs(sea.combined - settle(60).combined) < 1e-10);
});

test('16 continuous wave components shift energy to longer wavelengths at constant unit Hs', () => {
  const bands = makeBands();
  assert.equal(bands.length, 16);
  for (const group of ['wind', 'swell']) {
    const waves = bands.filter((b) => b.group === group);
    let previous = 0;
    for (const fraction of [0, 0.5, 1]) {
      const variance = waves.reduce((sum, w) => sum + waveGain(w, fraction) ** 2 / 2, 0);
      assert.ok(Math.abs(4 * Math.sqrt(variance) - 1) < 1e-10);
      const mean = waves.reduce((sum, w) => sum + (w.length * waveGain(w, fraction) ** 2) / 2, 0) / variance;
      assert.ok(mean > previous);
      previous = mean;
    }
  }
});
