import {test} from 'node:test';
import assert from 'node:assert/strict';
import {flightMix} from '../../bench/demo-flyby/flight-mix.js';

function mix({
  rpm = 0.65,
  speed = 92,
  buffet = 0,
  altitude = 32,
  rough = 0,
  force = 0,
  rain = 0,
  wind = 9,
  combined = 2,
  nose = false,
} = {}) {
  return flightMix({rpm, speed, buffet, pos: {y: altitude}}, {rough, force}, {rain, wind}, {combined}, nose);
}

test('power changes engine pitch independently of airflow and camera position', () => {
  const idle = mix({rpm: 0}),
    full = mix({rpm: 1}),
    dive = mix({rpm: 0, speed: 138});
  assert.ok(idle.rate < full.rate && idle.engine < full.engine);
  assert.equal(idle.slipstream, full.slipstream);
  assert.equal(idle.rate, dive.rate);
  assert.ok(dive.slipstream > idle.slipstream);
  assert.ok(mix({nose: true}).engineHz < mix().engineHz);
});

test('gusts, stall buffet and rain follow distinct inputs', () => {
  assert.equal(mix().rain, 0);
  assert.equal(mix().buffet, 0);
  assert.ok(mix({buffet: 1}).buffet > 0.4);
  assert.ok(mix({rough: 0.8, force: -2}).buffet > 0);
  assert.ok(mix({wind: 20}).slipstream > mix().slipstream);
  assert.ok(mix({rain: 1}).rain > 0);
});

test('waves give way to breakers with height and fade on ascent', () => {
  const clear = mix({combined: 0.06}),
    rolling = mix(),
    storm = mix({combined: 11}),
    high = mix({combined: 11, altitude: 1460});
  assert.equal(clear.breakers, 0);
  assert.ok(clear.waves < rolling.waves);
  assert.equal(storm.waves, 0);
  assert.ok(storm.breakers > rolling.breakers);
  assert.ok(high.breakers < 0.00001);
});

test('the surf crossfade never dips when the sea grows rougher', () => {
  let previous = 0;
  for (let step = 0; step <= 120; step++) {
    const {waves, breakers} = mix({combined: step / 10});
    const power = waves ** 2 + breakers ** 2;
    assert.ok(power >= previous - 1e-10);
    previous = power;
  }
});

test('idle, cruise and nose view stay within five dB of engine gain', () => {
  const change = mix({rpm: 1, nose: true}).engine / mix({rpm: 0}).engine;
  assert.ok(20 * Math.log10(change) < 5);
});
