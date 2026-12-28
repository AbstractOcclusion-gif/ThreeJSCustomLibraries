import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as T from 'three';
import {observerAt, localSky, sunHour, illuminateDay} from '../../bench/demo-flyby/observer.js';
import {DayCycle} from '../../src/weather/day.js';
import {decodeSky, figures, count, named} from '../../bench/demo-flyby/star-field.js';
import {createLocalLight} from '../../bench/demo-flyby/direct-light.js';
import {createSeaLight} from '../../bench/demo-flyby/sea-light.js';

const stars = Uint8Array.from(
  gunzipSync(readFileSync(new URL('../../bench/demo-flyby/assets/sky.gz', import.meta.url))),
);
const at = Date.UTC(2026, 11, 28, 22);
test('catalogue and figure endpoints share the same star indices and north faces negative Z', () => {
  assert.throws(() => decodeSky(stars.buffer.slice(10)), /Invalid/);
  const {directions, stars: photometry, glow} = decodeSky(stars.buffer);
  assert.equal(glow.image.data.length, 512 * 256 * 4);
  assert.equal(count, 8920);
  assert.equal(figures.length, 89);
  assert.equal(figures.flatMap((f) => f.joins).length, 743 * 2);
  assert.ok(figures.every((f) => f.joins.every((i) => i >= 0 && i < count)));
  for (let i = 0; i < count; i++) {
    const dir = new T.Vector3().fromArray(directions, i * 3);
    assert.ok(Math.abs(dir.length() - 1) < 1e-6);
    assert.ok(photometry[i * 4 + 3] <= 6.5);
  }
  const polaris = new T.Vector3().fromArray(directions, 3 * named.Polaris);
  for (let i = 0; i < 24; i++) {
    const m = observerAt(at + i * 3600000);
    assert.ok(Math.abs(m.determinant() - 1) < 1e-8);
    const p = polaris.clone().applyMatrix3(m);
    assert.ok(p.z < -0.72 && Math.abs(p.x) < 0.02);
    assert.ok(Math.abs((Math.asin(p.y) * 180) / Math.PI - 42.526) < 1);
  }
  glow.dispose();
});
test('sky turns once per sidereal day, phase and the solar clock remain distinct', () => {
  const v = new T.Vector3(1, 0, 0),
    now = v.clone().applyMatrix3(observerAt(at));
  const angle = (ms) => (now.angleTo(v.clone().applyMatrix3(observerAt(at + ms))) * 180) / Math.PI;
  assert.ok(angle(86164091) < 0.00001);
  assert.ok(Math.abs(angle(86400000) - 0.985647) < 1e-4);
  const day = new DayCycle({moonLight: true});
  const noon = localSky(Date.UTC(2026, 5, 21, 12));
  assert.ok(noon.sun.y > 0.93 && noon.sun.z > 0);
  const night = localSky(at);
  illuminateDay(day, night);
  assert.ok(day.isNight && day.sunDir.y < -0.6 && day.moonPhase > 0 && day.moonPhase < 1);
  assert.ok(night.radius > 0.004 && night.radius < 0.0055);
  for (const month of [0, 5, 11]) {
    const start = Date.UTC(2026, month, 21);
    for (const evening of [true, false]) {
      const h = sunHour(start, evening);
      assert.equal(h > 12, evening);
      assert.ok(Math.abs(localSky(start + h * 3600000).sun.y) < 0.0002);
    }
  }
});
test('Earth filter preserves a small cloud opening and switching back restores N11', () => {
  const bytes = new Uint8Array(32 * 32 * 4).fill(255);
  bytes[1] = 0;
  const light = createSeaLight({data: bytes, width: 32});
  light.update(0, false);
  const before = light.texture.image.data.slice();
  light.update(0, true);
  assert.ok(light.texture.image.data[1] > before[1] + 150);
  const version = light.texture.version;
  light.update(0, true);
  assert.equal(light.texture.version, version);
  light.update(0, false);
  assert.deepEqual(light.texture.image.data, before);
  light.texture.dispose();
});
test('shadow tiles stay fixed through a camera turn and invalidate on movement, switch, relief or light changes', () => {
  const passes = [];
  const renderer = new Proxy(
    {
      render(scene, cam) {
        passes.push(scene.children.map((g) => g.visible));
        assert.ok(cam.isOrthographicCamera);
      },
    },
    {get: (obj, key) => obj[key] ?? (() => 0)},
  );
  const light = createLocalLight(renderer);
  const camera = new T.PerspectiveCamera(),
    geometry = new T.BoxGeometry();
  const water = {
    flightLight: {value: new T.Vector4(0, 0, 0, 1)},
    uSkySun: {value: new T.Vector3(0, 1, 0)},
    uMoonDir: {value: new T.Vector3(0, -1, 0)},
  };
  const terrain = {heightAt: () => 0, buildings: {version: 0}},
    detail = {relief: {version: 0}};
  const village = {
    castInto() {
      return {update() {}, dispose() {}};
    },
  };
  light.attach({rings: []}, village, {mesh: {geometry}});
  const run = () => light.update(camera, water, terrain, detail);
  run();
  camera.rotation.y = 1.6;
  run();
  assert.equal(passes.length, 2);
  light.options.terrainShadows.value = false;
  run();
  assert.deepEqual(passes.at(-1), [false, true]);
  detail.relief.version++;
  run();
  camera.position.z = 65;
  run();
  water.uSkySun.value.set(0.6, 0.8, 0);
  run();
  assert.equal(passes.length, 10);
  light.options.buildingShadows.value = false;
  run();
  assert.ok(!light.uniforms.localShadows.value);
  light.options.terrainShadows.value = true;
  run();
  assert.deepEqual(passes.at(-1), [true, false]);
  camera.position.y = 2000;
  run();
  assert.ok(!light.uniforms.localShadows.value);
  light.dispose();
  geometry.dispose();
});
