import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as T from 'three';
import {attachCityGlow, bindGlow, glowSize} from '../../bench/demo-flyby/city-glow.js';
import {createStreets} from '../../bench/demo-flyby/street-lights.js';
import {BAY, SOUTH} from '../../bench/demo-flyby/coast.js';
import {landscapeViews} from '../../bench/demo-flyby/landscape-panel.js';

const packed = readFileSync(new URL('../../bench/demo-flyby/assets/uplight.gz', import.meta.url));
test('two levels of fixed, north-first light cover Collioure and Port-Vendres, with dark offshore water', () => {
  const map = gunzipSync(packed);
  assert.equal(map.length, glowSize ** 2 * 2);
  function at(x, z, band) {
    const u = Math.floor((0.5 + x / BAY) * glowSize),
      v = Math.floor((0.5 + (z - SOUTH) / BAY) * glowSize);
    return map[(v * glowSize + u) * 2 + band];
  }
  for (const [x, z] of [
    [-300, 520],
    [2000, 1500],
  ]) {
    assert.ok(at(x, z, 0) > 160);
    assert.ok(at(x, z, 1) > 75 && at(x, z, 1) < at(x, z, 0));
  }
  assert.ok(at(1600, 0, 0) < 5 && at(1600, 0, 1) > 20);
  assert.ok(at(3500, -1800, 0) < 3);
});
test('cloud contribution follows the weighted world location and never samples inside the march', async (t) => {
  const end = 'gl_FragColor=vec4(mix(lit,overcast,veil),trans*(1.-veil));';
  const volume = {uniforms: {}, fragmentShader: 'varying vec2 screenUV; void main(){' + end + '}'};
  t.mock.method(globalThis, 'fetch', async () => new Response(packed));
  const texture = await attachCityGlow(volume);
  assert.equal(texture.format, T.RGFormat);
  assert.equal(texture.wrapS, T.ClampToEdgeWrapping);
  const shader = volume.fragmentShader;
  assert.match(shader, /cameraWorld\[3\].xyz\+dir\*massDistance/);
  assert.equal((shader.match(/textureLod\(townUplight/g) ?? []).length, 1);
  assert.ok(!shader.includes('uCloudOffset'));
  assert.match(shader, /cityGlow>0\. && flightLight.w<.999 && trans<.996/);
  assert.ok(shader.indexOf('lit+=underCloud') < shader.indexOf(end));
  texture.dispose();
  await assert.rejects(attachCityGlow({fragmentShader: ''}), /hook/);
});
test('comparison preserves glow strength and resets temporal history', () => {
  const controls = {
    cityGlow: {checked: true},
    glowPower: {valueAsNumber: 135, value: '135'},
    compareGlow: {},
    glowReadout: {},
  };
  let resets = 0;
  const value = {};
  bindGlow((id) => controls[id], {
    uniforms: {cityGlow: value},
    resetHistory() {
      resets++;
    },
  });
  assert.equal(value.value, 1.35);
  controls.compareGlow.onclick();
  assert.equal(value.value, 0);
  assert.ok(controls.glowPower.disabled);
  controls.compareGlow.onclick();
  assert.equal(value.value, 1.35);
  assert.ok(!controls.glowPower.disabled);
  assert.equal(resets, 3);
});
test('grid selects exactly the lamp tips inside each sphere, including across bucket and relief changes', () => {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(),
    relief = {version: 0};
  const streets = createStreets(
    scene,
    {shared: {}, illumination: '', heightAt: () => relief.version * 20},
    relief,
  );
  const posts = scene.children.find((m) => m.isInstancedMesh);
  const points = scene.children.find((m) => m.isPoints).geometry.attributes.position;
  const p = new T.Vector3(),
    mat = new T.Matrix4();
  for (const [x, z, h] of [
    landscapeViews.lanterns,
    [-236, 470, 80],
    [0, 705, 7],
    [2020, 1640, 55],
    [3400, -2400, 15],
  ]) {
    camera.position.set(x, h, z);
    for (const v of [0, 1]) {
      relief.version = v;
      streets.update(camera, -1, 3, 640);
      const expected = [],
        actual = [];
      for (let i = 0; i < points.count; i++) {
        p.fromBufferAttribute(points, i);
        if (p.distanceTo(camera.position) <= 235) expected.push(p.clone());
      }
      for (let j = 0; j < posts.count; j++) {
        posts.getMatrixAt(j, mat);
        actual.push(new T.Vector3(1.35, 6, 0).applyMatrix4(mat));
      }
      // Float32 matrix and point attributes round independently at kilometre scale.
      assert.equal(actual.length, expected.length);
      for (const tip of expected) {
        const index = actual.findIndex((candidate) => tip.distanceTo(candidate) < 0.001);
        assert.ok(index >= 0);
        actual.splice(index, 1);
      }
    }
  }
  streets.dispose();
});
