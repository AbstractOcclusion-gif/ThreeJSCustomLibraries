import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector2, Vector3, Vector4} from 'three';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {column, SIZE} from '../../bench/demo-flyby/bank-field.js';
import {createFog, BANKS, automatic} from '../../bench/demo-flyby/fog.js';
import {bakeZones, SIDE, LEFT, NORTH, CELL, ZONES, zoneStrength} from '../../bench/demo-flyby/fog-zones.js';
import {summary} from '../../bench/demo-flyby/fog-lab.js';
import {track, place, DURATION} from '../../bench/demo-flyby/fog-route.js';
import {Biplane} from '../../bench/demo-flyby/physics.mjs';
import {decodeCoast} from '../../bench/demo-flyby/coast.js';
import {flightBudget} from '../../bench/demo-flyby/performance.js';
import {resolveVisualConfig} from '../../src/weather/three/settings.js';

const day = {sunDir: new Vector3(1, 0.12, 0)};
const w = {stormy: 0, rainy: 0, foggy: 0, overcast: 0};
function fixture(weather) {
  const sky = {
    renderOrder: -1000,
    material: {uniforms: {uHorizonHaze: {}}, fragmentShader: '#include <tonemapping_fragment>'},
  };
  const changes = [];
  const view = {group: {children: [sky]}, configure: (cfg) => changes.push(cfg.appearance)};
  const volume = {
    resets: 0,
    resetHistory() {
      this.resets++;
    },
    uniforms: {dusk: {value: 1}, flightLight: {value: new Vector4(1, 0, 0, 1)}},
    fragmentShader: 'void main(){ vec3 dir=normalize(ray); float dist=mix(visible,',
  };
  const wind = new Vector2(1, 2);
  return {fog: createFog(view, volume, wind, weather), changes, sky, volume, wind};
}
test('Soft cap agrees with 65,536 numerical slices in both directions and at grazing incidence', () => {
  const base = 7,
    H = 120;
  for (const [a, b] of [
    [1130, 0],
    [0, 1130],
    [83, 83],
    [83, 83.0000001],
    [3, 7],
    [7, 7],
    [7, 127],
    [32, 222],
    [300, 1000],
    [-1000, 1000],
    [130, 127],
    [128, 126.999],
  ]) {
    const n = 65536;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const y = a + ((b - a) * (i + 0.5)) / n;
      sum += Math.min(1, Math.max(0, 1 - (y - base) / H)) ** 2;
    }
    const result = column(a, b, 1, base, H);
    assert.ok(Math.abs(result - sum / n) < 1e-7, a + ' to ' + b);
    assert.equal(result, column(b, a, 1, base, H));
  }
});
test('Empty intervals, monotonic extinction and split-ray transmission', () => {
  assert.equal(column(0, 12, 0, 7, 120), 0);
  assert.equal(column(130, 1000, 12000, 7, 120), 0);
  const t = (a, b, d) => Math.exp(-0.004 * column(a, b, d, 7, 120));
  assert.ok(t(11, 11, 22000) < t(11, 11, 50));
  assert.ok(Math.abs(t(220, 0, 900) - t(220, 110, 450) * t(110, 0, 450)) < 1e-10);
});
test('Off restores reference state, original dome order, veil ownership and skips the cache', () => {
  const {fog, sky, changes, volume} = fixture();
  fog.mode = 'Off';
  assert.equal(fog.prepare(w, day), false);
  fog.update();
  assert.equal(fog.uniforms.fogField.value, null);
  assert.equal(changes.length, 0);
  fog.mode = 'Manual';
  fog.path = 'A';
  assert.equal(fog.prepare(w, day), false);
  assert.equal(changes[0].bankSteps, 16);
  fog.path = 'B';
  assert.equal(fog.prepare(w, day), true);
  assert.equal(changes[1].heightFog, false);
  fog.mode = 'Off';
  fog.prepare(w, day);
  const before = volume.resets;
  fog.prepare(w, day);
  fog.update();
  assert.equal(volume.resets, before);
  assert.equal(sky.renderOrder, -1000);
  assert.equal(fog.uniforms.fogProfile.value.x, 0);
  assert.equal(fog.near, 0);
});
test('Stationary cache stays bounded, is allocated once and disposes with the demo', () => {
  const {fog, wind} = fixture();
  let calls = 0;
  const update = () =>
    fog.update(
      {
        ground: () => {
          calls++;
          return 60;
        },
      },
      {region: () => [0.4]},
      new Vector3(0, 45, 0),
      0,
      0,
      0,
    );
  fog.prepare(w, day);
  update();
  const map = fog.uniforms.fogField.value,
    total = calls;
  assert.equal(map.image.data.length, SIZE * SIZE * 4);
  assert.ok(map.generateMipmaps);
  assert.ok(map.image.data.every((v) => Number.isFinite(v) && v >= 0 && v <= 255));
  const old = fog.uniforms.fogOffset.value.clone();
  wind.x += 120;
  update();
  assert.notDeepEqual(old, fog.uniforms.fogOffset.value);
  assert.equal(calls, total);
  assert.equal(map, fog.uniforms.fogField.value);
  let disposed = false;
  map.addEventListener('dispose', () => (disposed = true));
  fog.dispose();
  assert.ok(disposed);
});
test('Presets fit the shared appearance schema and Auto does not read cloud cover', () => {
  for (const p of [...Object.values(BANKS), automatic({...w, foggy: 1}, 1, 1)]) resolveVisualConfig({appearance: p});
  assert.deepEqual(automatic({...w, coverage: 0}, 1, 1), automatic({...w, coverage: 1}, 1, 1));
});
test('Budget drops detail before display quality, respects a lock and makes recovery slow', () => {
  const {fog} = fixture();
  fog.prepare(w, day);
  const budget = flightBudget();
  for (let i = 0; i <= 22; i++) {
    budget.tick(i * 50);
    budget.sample(fog);
  }
  assert.equal(fog.detail, 1);
  assert.equal(budget.level, 3);
  for (let i = 0; i < 9; i++) fog.adapt(false, true);
  assert.equal(fog.detail, 1);
  fog.adapt(false, true);
  assert.equal(fog.detail, 2);
  for (let i = 23; i < 100; i++) {
    budget.tick(i * 50);
    budget.sample(fog, true);
  }
  assert.equal(fog.detail, 2);
  assert.equal(budget.level, 3);
});
test('Harbour pass clears the terrain and returns a finite, level aircraft', () => {
  const raw = gunzipSync(readFileSync(new URL('../../bench/demo-flyby/assets/collioure.gz', import.meta.url)));
  const world = decodeCoast(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  const sim = new Biplane();
  for (let i = 0; i <= DURATION * 120; i++) {
    place(sim, i / 120);
    const {x, y, z} = sim.pos;
    assert.ok(y > Math.max(0, world.heightAt(x, z)) + 25);
    assert.ok(Math.abs(sim.q.length() - 1) < 1e-6);
  }
  assert.equal(track(14).y, 32);
  assert.equal(sim.pos.y, 380);
  assert.ok(Math.abs(sim.vel.y) < 1e-10);
});
test('Bench reports nearest ranks and keeps unsupported GPU timing empty', () => {
  const s = summary({frames: [101, 12, 11, 27, 17], gpu: [], draws: [44, 45, 44], sizes: new Set(['a'])}, 16.67);
  assert.deepEqual(s.ms, [17, 101, 101]);
  assert.equal(s.draws, 44);
  assert.equal(s.stalls, 1);
  assert.equal(s.missed, 2);
  assert.equal(s.gpu, null);
});

test('A ridge blocks the connected basin even when the far side is below the waterline', () => {
  const seed = ZONES[0],
    x0 = seed.x + 100;
  const wall = bakeZones((x) => (x > x0 && x < x0 + 2 * CELL ? 220 : 0));
  const open = bakeZones(() => 0);
  const near = (map, x) => zoneStrength(map, new Vector3(x, 23, seed.z), new Vector3(1, 0, 0), 7, 48);
  assert.ok(near(wall, seed.x) > 0.6);
  assert.equal(near(wall, x0 + 150), 0);
  assert.ok(near(open, x0 + 150) > 0.6);
  assert.equal(near(open, LEFT - 1), 0);
  assert.equal(near(open, LEFT + CELL * SIDE), 0);
});
test('Collioure has three live catchments and excludes high terrain', () => {
  const raw = gunzipSync(readFileSync(new URL('../../bench/demo-flyby/assets/collioure.gz', import.meta.url)));
  const world = decodeCoast(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  const map = bakeZones(world.heightAt);
  assert.equal(map.image.data.byteLength, 256 * 1024);
  const area = [0, 0, 0];
  for (let i = 0; i < SIDE * SIDE; i++) {
    const x = ((i % SIDE) + 0.5) * CELL + LEFT,
      z = (Math.floor(i / SIDE) + 0.5) * CELL + NORTH;
    for (let c = 0; c < 3; c++) {
      if (map.image.data[4 * i + c]) {
        assert.ok(world.heightAt(x, z) < ZONES[c].level);
        area[c]++;
      }
    }
  }
  assert.ok(area.every((n) => n > 3000 && n < 7500));
  const eye = new Vector3(track(14).x, 32, track(14).z);
  assert.ok(zoneStrength(map, eye, new Vector3(0, 0, 1), 7, 48) > 0.5);
  assert.equal(zoneStrength(map, eye, new Vector3(1, 1, 0), 7, 48), 0);
  eye.y = 350;
  assert.equal(zoneStrength(map, eye, new Vector3(1, 1, 1), 7, 48), 0);
});
test('D reuses its terrain map, sheds steps first, and exits without residual fog', () => {
  const {fog, volume} = fixture();
  fog.path = 'D';
  const eye = new Vector3(760, 28, -170);
  let calls = 0;
  const scene = {
    ground: () => {
      calls++;
      return 0;
    },
  };
  assert.ok(fog.prepare(w, day));
  fog.update(scene, null, eye, 0, 0, 0);
  const first = calls;
  assert.ok(first > 0 && fog.near > 0);
  assert.equal(fog.uniforms.fogProfile.value.x, 0);
  assert.equal(fog.uniforms.fogField.value, null);
  assert.equal(fog.zones.zoneSteps.value, 20);
  fog.adapt(true, false);
  fog.prepare(w, day);
  fog.update(scene, null, eye, 0, 0, 0);
  assert.equal(calls, first);
  assert.equal(fog.zones.zoneSteps.value, 12);
  const resets = volume.resets;
  fog.mode = 'Off';
  assert.equal(fog.prepare(w, day), false);
  fog.update();
  assert.equal(fog.near, 0);
  assert.equal(fog.zones.zoneSteps.value, 0);
  assert.equal(volume.resets, resets + 1);
  let disposed = false;
  fog.zones.zoneMap.value.addEventListener('dispose', () => (disposed = true));
  fog.dispose();
  assert.ok(disposed);
});

test('E shares the cloud pass, reuses its terrain map and disables marching in dry air', () => {
  const weather = {temperature: 16, weightsByName: {'cloudy 1': 1}, wind: 7};
  const {fog} = fixture(weather);
  const eye = new Vector3(0, 40, 0);
  const sunrise = {hour: 6.45, sunDir: new Vector3(0.54, 0.13, 0.83)};
  let calls = 0;
  const scene = {
    ground: (x) => {
      calls++;
      return Math.min(200, 0.3 * Math.abs(x));
    },
  };
  function render(path) {
    fog.path = path;
    fog.prepare(w, sunrise);
    fog.update(scene, null, eye, 0, 0, 0);
    return fog.zones.zoneMap.value;
  }
  const valley = render('E');
  assert.ok(fog.near > 0);
  assert.equal(fog.uniforms.fogProfile.value.x, 0);
  assert.equal(fog.zones.zoneSteps.value, 20);
  const fixed = render('D');
  assert.notEqual(fixed, valley);
  const old = calls;
  assert.equal(render('E'), valley);
  fog.climate.humidity = 35;
  render('E');
  assert.equal(fog.zones.zoneSteps.value, 0);
  assert.equal(fog.near, 0);
  fog.climate.humidity = null;
  render('E');
  assert.equal(fog.zones.zoneSteps.value, 20);
  assert.equal(calls, old);
  let disposed = 0;
  for (const tex of [fixed, valley]) tex.addEventListener('dispose', () => disposed++);
  fog.dispose();
  assert.equal(disposed, 2);
});
