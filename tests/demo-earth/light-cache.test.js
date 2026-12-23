import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector2, Vector4} from 'three';
import {RADIUS, direction, eastAt, northAt} from '../../bench/demo-earth/navigation.js';
import {lightCache} from '../../bench/demo-earth/weather/light-cache.js';
import {SIDE_KM} from '../../bench/demo-earth/weather/transmission.js';
import {earthResolution} from '../../bench/demo-earth/resolution.js';
import {flightBudget} from '../../bench/demo-flyby/performance.js';

function flight(lat, lon) {
  const centre = direction(lat, lon);
  const u = {
    vertical: {value: centre.clone()}, sun: {value: centre.clone()},
    heightKm: {value: .48}, clockSeconds: {value: 1}, weatherTime: {value: new Vector4(2, 3, .25, 3600)},
    homeCover: {value: .4}, fly17: {value: true}, amount: {value: .35},
    unified22: {value: true}, grouped: {value: true}, cloudLift: {value: 0},
    formation: {value: new Vector4()}, formationFrame: {value: new Vector4(1, 0, 0, 1)},
  };
  const shift = new Vector2(), cache = lightCache(shift);
  function move(e, n) {
    u.vertical.value.copy(centre).addScaledVector(eastAt(centre), e / RADIUS)
      .addScaledVector(northAt(centre), n / RADIUS).normalize();
  }
  return {u, cache, shift, move};
}

test('Shadow UV tracks camera movement across the date line and in both hemispheres', () => {
  for (const [lat, lon] of [[43.47, 2.58], [-33.87, 151.2], [71, 179.99999]]) {
    const {u, cache, shift, move} = flight(lat, lon);
    assert.ok(cache.refresh(u, 152, 1, 0));
    move(.01, -.004);
    assert.equal(cache.refresh(u, 152, 1, .03), false);
    assert.ok(Math.abs(shift.x * SIDE_KM - .01) < 1e-7);
    assert.ok(Math.abs(shift.y * SIDE_KM + .004) < 1e-7);
    move(.08, 0);
    assert.ok(cache.refresh(u, 152, 1, .03));
    assert.equal(shift.lengthSq(), 0);
  }
});

test('Weather jumps, replay, projection changes and context loss refresh before sampling', () => {
  const {u, cache, shift, move} = flight(35, -101);
  let size = 152, replay = 1;
  const draw = (dt = 0) => cache.refresh(u, size, replay, dt);
  assert.ok(draw());
  for (const change of [
    () => u.clockSeconds.value--, () => u.clockSeconds.value++,
    () => u.weatherTime.value.w += 10, () => u.weatherTime.value.x++,
    () => u.amount.value += .01, () => u.homeCover.value = -1,
    () => u.formationFrame.value.x = -.3, () => u.heightKm.value += .1,
    () => u.cloudLift.value -= .2, () => u.sun.value = direction(37, -101),
    () => replay++, () => size = 112, () => cache.invalidate(),
  ]) {
    move(.001, .001);
    assert.equal(draw(), false);
    change();
    assert.ok(draw());
    assert.equal(shift.lengthSq(), 0);
  }
  assert.equal(draw(.09), false);
  assert.equal(draw(.09), true);
});

test('Moving weather reuse stays bounded with the fivefold valley clock', () => {
  const {u, cache, move} = flight(44, 2);
  let updates = 0;
  for (let i = 0; i < 30; i++) {
    move(i * .002, 0);
    u.clockSeconds.value += 5 / 30;
    updates += Number(cache.refresh(u, 152, 1, 1 / 30));
  }
  assert.equal(updates, 8);
});

test('Only sustained low Auto changes cloud resolution, with gradual recovery', () => {
  for (const mode of ['eco', 'auto', 'fine']) {
    const b = flightBudget(), r = earthResolution();
    b.setMode(mode);
    const scales = new Set();
    function frame(ms) {
      if (b.tick(ms) < 0) return;
      r.pixels(b);
      scales.add(r.cloudScale);
      b.sample(null, r.active);
      r.sample(ms, b, false);
    }
    for (let i = 0; i < 23 * 16; i++) frame(Math.round(i * 60 / 23) * 1000 / 60);
    assert.deepEqual([...scales], mode === 'auto' ? [1, .86, .74] : [1]);
    for (let i = 0; i < 900; i++) frame(16000 + i * 1000 / 30);
    assert.equal(r.cloudScale, 1);
    r.pixels(b, true);
    assert.equal(r.active, false);
  }
});
