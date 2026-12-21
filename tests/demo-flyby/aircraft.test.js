import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {prepareCessna, propRPM} from '../../bench/demo-flyby/cessna.js';
import {glassFlow, createGlassRain} from '../../bench/demo-flyby/glass-rain.js';
import {createPrecipitation} from '../../src/weather/three/precipitation.js';

test('flight propeller spans idle to full power without speed overshoot', () => {
  assert.equal(propRPM(-1), 840);
  assert.equal(propRPM(1.1), 2700);
  assert.equal(propRPM(0.5), 1770);
});

test('the shipped airframe responds to the pilot and holds its pose when paused', async () => {
  const data = readFileSync(new URL('../../bench/demo-flyby/assets/cessna.glb', import.meta.url));
  const loader = new GLTFLoader();
  // Exercise the real nodes and index buffers without decoding browser textures.
  loader.register((parser) => ({
    name: 'geometryTest',
    loadMaterial(i) {
      const mat = new T.MeshStandardMaterial();
      mat.name = parser.json.materials[i].name;
      return Promise.resolve(mat);
    },
  }));
  const {scene} = await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');
  const plane = prepareCessna(scene);
  const part = (name) => plane.model.getObjectByName(name);
  assert.ok(plane.glass);
  assert.ok(new T.Box3().setFromObject(plane.model).getSize(new T.Vector3()).x > 12);
  const controls = {elevator: 1, aileron: 0.9, rudder: 1, rpm: 0.73};
  plane.update(1 / 60, controls, 1);
  assert.ok(part('haleror').rotation.x < 0);
  assert.ok(part('halerorvert').rotation.y < 0);
  assert.ok(part('Null_1').rotation.z < 0);
  const angle = part('propelting').rotation.z;
  assert.ok(angle < 0);
  plane.update(0, controls, 1);
  assert.equal(part('propelting').rotation.z, angle);
  plane.update(0.01, {elevator: -1, aileron: -0.9, rudder: -1, rpm: 0.73}, 1);
  assert.ok(part('haleror').rotation.x > 0);
  assert.ok(part('halerorvert').rotation.y > 0);
  assert.ok(part('Null_1').rotation.z > 0);
});

test('impact rate follows the camera and runoff follows bank and windscreen slope', () => {
  const velocity = new T.Vector3(0, -22, 92);
  const flow = (axis, angle, cabin = false) =>
    glassFlow({}, new T.Quaternion().setFromAxisAngle(axis, angle), velocity, cabin);
  const y = new T.Vector3(0, 1, 0),
    z = new T.Vector3(0, 0, 1);
  assert.ok(flow(y, 0).hits > 1);
  assert.equal(flow(y, Math.PI).hits, 0);
  assert.ok(flow(y, Math.PI / 2).hits < 0.001);
  assert.ok(flow(z, Math.PI / 2).x < 0);
  assert.ok(flow(z, -Math.PI / 2).x > 0);
  assert.ok(flow(y, 0, true).y > 0);
  assert.ok(glassFlow({}, new T.Quaternion(), new T.Vector3(0, -22, 0), true).y < 0);
});

test('rain stays bounded, freezes, dries out and can be disabled or disposed', () => {
  const scene = new T.Scene(),
    group = new T.Group();
  const precipitation = createPrecipitation(group);
  const glass = createGlassRain(scene, group.children);
  const rig = new T.Group(),
    camera = new T.PerspectiveCamera(60, 1.8);
  const step = (dt, amount, enabled = true) => {
    precipitation.update(dt, {wind: {x: 0, z: 0}, daylight: 1, rain: amount, snow: 0}, camera.position);
    glass.update(dt, camera, rig, true, amount, enabled, 1);
  };
  step(0.04, 0);
  assert.ok(!glass.visible);
  for (let i = 0; i < 60; i++) step(0.05, 1);
  const geometry = scene.children[0].geometry;
  assert.ok(glass.visible && geometry.instanceCount <= geometry.attributes.bead.count);
  const snapshot = geometry.attributes.bead.array.slice();
  step(0, 1);
  assert.deepEqual(geometry.attributes.bead.array, snapshot);
  for (let i = 0; i < 32; i++) step(0.05, 0);
  assert.ok(!glass.visible);
  step(0.08, 1);
  assert.ok(glass.visible);
  step(0, 1, false);
  assert.ok(!glass.visible);
  glass.dispose();
  precipitation.dispose();
  assert.equal(scene.children.length, 0);
});
