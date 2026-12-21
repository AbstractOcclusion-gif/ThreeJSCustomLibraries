import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector2, Vector3, Vector4} from 'three';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {column, SIZE} from '../../bench/demo-flyby/bank-field.js';
import {createFog, BANKS, automatic} from '../../bench/demo-flyby/fog.js';
import {summary} from '../../bench/demo-flyby/fog-lab.js';
import {track, place, DURATION} from '../../bench/demo-flyby/fog-route.js';
import {Biplane} from '../../bench/demo-flyby/physics.mjs';
import {decodeCoast} from '../../bench/demo-flyby/coast.js';
import {flightBudget} from '../../bench/demo-flyby/performance.js';
import {resolveVisualConfig} from '../../src/weather/three/settings.js';

const day = {sunDir: new Vector3(1, 0.12, 0)};
const w = {stormy: 0, rainy: 0, foggy: 0, overcast: 0};
function fixture() {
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
    fragmentShader: 'float dist=mix(visible,',
  };
  const wind = new Vector2(1, 2);
  return {fog: createFog(view, volume, wind), changes, sky, volume, wind};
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
