import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  nav,
  HOME,
  MIN_KM,
  ORBIT,
  MAX_KM,
  direction,
  cameraFrame,
  projectHome,
} from '../../bench/demo-earth/navigation.js';
import {skyAt} from '../../bench/demo-earth/sky.js';
import {transmittance} from '../../bench/demo-earth/atmosphere.js';
import {layers} from '../../bench/demo-earth/approach.js';

const close = (a, b, tolerance = 1e-8) => assert.ok(Math.abs(a - b) < tolerance, a + ' ≠ ' + b);
test('polar and antimeridian travel preserve orientation over repeated orbits', () => {
  const state = nav();
  for (let i = 0; i < 12000; i++) state.move(0, Math.PI / 300);
  close(state.up.distanceTo(HOME), 0);
  for (let i = 0; i < 600; i++) state.move(Math.PI / 300, 0);
  close(state.up.distanceTo(HOME), 0);
  close(state.up.dot(state.east), 0);
  close(state.up.dot(state.north), 0);
  close(state.east.dot(state.north), 0);
  close(state.north.clone().cross(state.up).dot(state.east), 1);
});
test('Collioure marker is centred at all altitudes, hidden behind Earth', () => {
  const s = nav();
  for (const a of [0.48, 1, 1.67])
    for (const km of [MIN_KM, ORBIT, MAX_KM]) {
      s.km = km;
      for (const v of projectHome(s, cameraFrame(s, a), a)) close(v, 0.5);
    }
  s.move(Math.PI, 0);
  assert.equal(projectHome(s, cameraFrame(s, 1), 1), null);
  s.fly(MIN_KM);
  for (let i = 0; i < 520; i++) s.advance(1 / 30);
  close(s.km, MIN_KM);
  close(s.up.distanceTo(HOME), 0);
  assert.equal(s.goal, null);
});
test('return flight is monotone from the bay and the pilot can aim at either body', () => {
  const s = nav();
  s.km = MIN_KM;
  s.fly(ORBIT);
  for (let i = 0; i < 660; i++) {
    const before = s.km;
    s.advance(1 / 60);
    assert.ok(s.km >= before && s.km <= ORBIT + 1e-6);
  }
  close(s.km, ORBIT);
  const sky = skyAt(Date.UTC(2026, 8, 22, 16), s.up, s.km);
  for (const body of [sky.moon, sky.sun]) {
    s.aim(body);
    close(cameraFrame(s, 1).forward.dot(body), 1);
  }
});
test('UTC Sun at Greenwich, solstices and lunar phase at April 2024 eclipse', () => {
  const equator = direction(0, 0);
  const pos = (...args) => skyAt(Date.UTC(...args), equator, 0);
  assert.ok(pos(2026, 2, 20, 12).sun.x > 0.997);
  assert.ok(pos(2026, 2, 20, 0).sun.x < -0.997);
  close(pos(2026, 5, 21, 12).sun.z, 0.398, 0.002);
  close(pos(2026, 11, 21, 12).sun.z, -0.398, 0.002);
  const eclipse = skyAt(Date.UTC(2024, 3, 8, 18, 42), direction(32.78, -96.8), 0);
  assert.ok(eclipse.sun.angleTo(eclipse.moon) < 0.012);
  assert.ok(eclipse.moonSize > 0.004 && eclipse.moonSize < 0.0055);
});
test('atmosphere attenuates grazing light and preferentially removes blue', () => {
  const t = transmittance();
  const data = t.image.data,
    noon = (t.image.width - 1) * 4;
  assert.equal(data[0], 0);
  assert.ok(data[noon] > data[noon + 2]);
  assert.ok(data[noon] > data[51 * 4]);
  assert.equal(data.at(-2), 255);
  t.dispose();
});
test('both NASA parent levels have nine independently decodable WebP payloads', () => {
  for (const [, url] of layers.slice(0, 2)) {
    const bytes = readFileSync(url);
    let at = 36;
    for (let i = 0; i < 9; i++) {
      const n = bytes.readUInt32LE(4 * i);
      assert.equal(bytes.toString('ascii', at + 8, at + 12), 'WEBP');
      assert.equal(bytes.readUInt32LE(at + 4) + 8, n);
      at += n;
    }
    assert.equal(at, bytes.length);
  }
});
