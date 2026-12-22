import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {nav, HOME, ORBIT, cameraFrame} from '../../bench/demo-earth/navigation.js';
import {decodeCoast} from '../../bench/demo-flyby/coast.js';
import {cloudColumns} from '../../bench/demo-earth/flight/cover.js';
import {
  track,
  SKIM,
  LENGTH,
  atSite,
  zone,
  localPoint,
  localVector,
  weight,
  pilot,
  BASE,
  TOP,
} from '../../bench/demo-earth/flight/track.js';
import {measures, sector} from '../../bench/demo-earth/flight/recorder.js';
const terrain = decodeCoast(gunzipSync(readFileSync('bench/demo-flyby/assets/collioure.gz')).buffer);
const close = (a, b, e = 1e-8) => assert.ok(Math.abs(a - b) < e, a + ' ≠ ' + b);
test('full descent is continuous, clears actual terrain and ends offshore facing the bell tower', () => {
  const s = nav();
  let last = Infinity,
    mix = 0,
    previous;
  for (let i = 0; i <= LENGTH * 60; i++) {
    track(s, i / 60);
    if (!i) {
      close(s.km, ORBIT);
      close(s.up.distanceTo(HOME), 0);
    }
    assert.ok(s.km <= last);
    const position = localPoint(s);
    assert.ok(position.y > terrain.heightAt(position.x, position.z) + 5);
    const frame = cameraFrame(s, 1.6);
    close(localVector(frame.top).dot(localVector(frame.forward)), 0);
    close(frame.forward.clone().cross(frame.top).dot(frame.right), 1);
    if (previous) {
      assert.ok(previous.angleTo(frame.forward) < 0.01);
      assert.ok(last / s.km < 1.025);
    }
    assert.ok(weight(s) >= mix && weight(s) - mix < 0.02);
    previous = frame.forward;
    last = s.km;
    mix = weight(s);
  }
  close(s.km, SKIM);
  close(mix, 1);
  const p = localPoint(s);
  const angle = localVector(previous).angleTo(p.clone().set(124, 13, 369).sub(p));
  assert.ok(angle < 0.15);
  assert.ok(terrain.heightAt(p.x, p.z) < -4);
});
test('local coordinates round trip and edge weights fade before the pack boundary', () => {
  const s = nav();
  for (const x of [0, 300, 6400, 8200, 10000, 16000]) {
    atSite(s, x, 0, BASE, 0.8, 1.5);
    close(localPoint(s).x, x);
    close(localPoint(s).z, 0);
    close(localPoint(s).y, BASE * 1000);
    close(weight(s), x <= 6400 ? 1 : x >= 10000 ? 0 : 0.5);
    s.km = TOP;
    close(weight(s), 0);
  }
  s.up.copy(HOME).negate();
  close(zone(s), 0);
});
test('pause, reversal, return and manual takeover retain the active position', () => {
  const s = nav(),
    p = pilot(s);
  p.begin(1);
  for (let i = 0; i < 510; i++) p.advance(1 / 30);
  const at = s.km,
    up = s.up.clone();
  p.begin(1);
  p.advance(0.5);
  close(s.km, at);
  assert.ok(p.paused);
  p.begin(1);
  p.advance(0.02);
  assert.ok(s.km < at);
  p.begin(-1);
  p.advance(0.02);
  close(s.km, at);
  close(up.distanceTo(s.up), 0);
  for (let i = 0; i < 530; i++) p.advance(1 / 30);
  close(s.km, ORBIT);
  assert.equal(p.active, 0);
  track(s, LENGTH);
  p.begin(-1);
  for (let i = 0; i < 200; i++) p.advance(1 / 30);
  const h = s.km;
  p.cancel();
  p.advance(5);
  close(s.km, h);
  assert.ok(!s.guided);
});
test('orbital column projection uses the same opaque and clear areas as the Flyby volume', () => {
  const data = gunzipSync(readFileSync('bench/demo-flyby/assets/ranks.gz'));
  const map = cloudColumns({data, width: 224, height: 224, depth: 72});
  const bytes = map.image.data;
  let clear = 0,
    dense = 0;
  for (let i = 0; i < bytes.length; i += 4) {
    if (bytes[i] === 0) clear++;
    if (bytes[i] > 230) dense++;
  }
  assert.ok(clear > 5000 && dense > 5000);
  assert.ok(bytes[(112 * 224 + 112) * 4] > 230);
  map.dispose();
});
test('flight report uses actual intervals, including stalls, and separates the handoff', () => {
  assert.deepEqual([12100, 6, 2, 0.2, 0.002].map(sector), ['Planet', 'Blend', 'Clouds', 'Bay', 'Waves']);
  const m = measures([20, 20, 20, 40].map((interval) => ({interval})));
  assert.deepEqual(m, {
    frames: 4,
    fps: 40,
    median: 20,
    p95: 40,
    p99: 40,
    over33: 1,
    over50: 0,
    p90: 40,
    worst: 40,
    over35: 1,
  });
});
