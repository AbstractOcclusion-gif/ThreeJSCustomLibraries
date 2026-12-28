import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as T from 'three';
import {makeRoutes} from '../../bench/demo-flyby/boat-routes.js';
import {anchorage} from '../../bench/demo-flyby/moorings.js';
import {shoreDistance} from '../../bench/demo-flyby/waterline.js';
import {createQuayside, pier} from '../../bench/demo-flyby/quayside.js';
import {makeWakes, wakeLife} from '../../bench/demo-flyby/wakes.js';
import {movingBoats} from '../../bench/demo-flyby/traffic.js';

test('closed launch paths avoid beach damping, fixed boats and each other even at different phases', () => {
  const bytes = gunzipSync(readFileSync(new URL('../../bench/demo-flyby/assets/surf.gz', import.meta.url)));
  const map = (data) => ({value: {image: {data, width: 1024}}});
  const u = {wideShelf: map(bytes), bayShelf: map(bytes.subarray(bytes.length / 2))};
  const paths = [];
  for (const route of makeRoutes()) {
    const start = route.body.position.clone(),
      fwd = route.direction.clone();
    route.at(route.period);
    assert.ok(route.body.position.distanceTo(start) < 1e-5);
    route.at(-0.001);
    assert.ok(route.direction.dot(fwd) > 0.999);
    const points = [];
    for (let i = 0; i < 2048; i++) {
      route.at((route.period * i) / 2048);
      const p = route.body.position;
      assert.ok(shoreDistance(u, p.x, p.z) > 55);
      for (const [x, z, , len] of anchorage)
        assert.ok(Math.hypot(x - p.x, z - p.z) > len * 0.72 + route.length * 0.5 + 9);
      for (const path of paths)
        for (const other of path) if (p.distanceToSquared(other) < 85 ** 2) assert.fail('routes too close');
      points.push(p.clone());
    }
    paths.push(points);
  }
  assert.equal(paths.length, 2);
});
function fixture() {
  const water = {
    uSkySun: {value: new T.Vector3(0, 1, 0)},
    lace: {value: new T.Texture()},
    flightLight: {value: new T.Vector4(0, 0, 0, 1)},
  };
  const field = {
    trailSurface: {uniforms: {}, glsl: 'float surfaceHeightAt(vec2 xz){return 0.;}'},
    height: () => 0.12,
  };
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera();
  camera.position.set(390, 20, 440);
  const terrain = {
    shared: {},
    illumination: '',
    seabed: {exposeBed: {value: false}, boatMotion: {value: true}},
  };
  return {scene, water, field, camera, terrain};
}
test('wake sheets share one texture, pause cleanly and rebuild a bounded recent curve after culling', () => {
  const {scene, water, field, camera} = fixture();
  const boats = makeRoutes();
  const wakes = makeWakes(null, scene, water, field, boats);
  const [trail, other] = wakes.trails;
  const sheet = (t) => t.mesh.material.uniforms.tSheet.value;
  assert.equal(sheet(trail), sheet(other));
  assert.equal(sheet(trail).image.width, 256);
  function update(t, dt, on = true, opacity = 0.95) {
    for (const boat of boats) boat.at(t);
    const p = boats[0].body.position.clone();
    wakes.update(t, dt, camera, on, opacity);
    assert.deepEqual(boats[0].body.position, p);
  }
  function checkHistory() {
    assert.ok(trail.mesh.visible && trail.count > 70);
    assert.equal(trail.mesh.geometry.drawRange.count, 6 * (trail.count - 1));
    assert.equal(trail.mesh.geometry.getAttribute('aCenter'), trail.geo.getAttribute('aCenter'));
    assert.ok(Math.abs(trail.time - trail.timeA[0] - wakeLife) < 0.02);
    for (let i = 4; i < trail.count * 4; i += 4) {
      const d = Math.hypot(trail.center[i] - trail.center[i - 4], trail.center[i + 1] - trail.center[i - 3]);
      assert.ok(d >= 0.47 && d < 1.2);
    }
  }
  update(0, 0);
  checkHistory();
  const time = trail.time,
    count = trail.count;
  update(0, 0);
  assert.equal(trail.time, time);
  assert.equal(trail.count, count);
  update(0.2, 0.2);
  assert.ok(trail.count > count);
  update(25, 24.8);
  checkHistory();
  update(25, 0, false);
  assert.equal(trail.count, 0);
  assert.ok(!trail.mesh.visible);
  update(25, 0, true, 0.55);
  checkHistory();
  assert.equal(trail.mesh.material.uniforms.uOpacity.value, 0.55);
  camera.position.y = 1500;
  update(30, 0.01);
  assert.ok(wakes.trails.every((t) => !t.mesh.visible && t.count === 0));
  camera.position.y = 20;
  update(60, 0.01);
  checkHistory();
  update(60, 0, true, 0);
  assert.ok(!trail.mesh.visible);
  wakes.dispose();
  assert.equal(scene.children.length, 0);
});
test('both moving hulls use one draw, independent of wake and inspection controls', () => {
  const {scene, terrain, water, field, camera} = fixture();
  let samples = 0;
  field.height = () => {
    samples++;
    return 0.2;
  };
  const options = {traffic: {value: true}, wakes: {value: false}, wakeOpacity: {value: 1}};
  const traffic = movingBoats(null, scene, terrain, water, field, options);
  traffic.advance(0.1);
  traffic.follow(camera, 24);
  traffic.update(camera, 0.1);
  const mesh = scene.getObjectByName('Coastal launches');
  assert.equal(mesh.count, 2);
  assert.equal(samples, 10);
  assert.equal(scene.children.filter((m) => m.visible).length, 1);
  options.wakes.value = true;
  traffic.update(camera, 0);
  assert.equal(scene.children.filter((m) => m.visible).length, 3);
  terrain.seabed.exposeBed.value = true;
  traffic.update(camera, 0);
  assert.ok(scene.children.every((m) => !m.visible));
  terrain.seabed.exposeBed.value = false;
  camera.position.y = 1400;
  samples = 0;
  traffic.update(camera, 0.1);
  assert.equal(samples, 0);
  assert.ok(scene.children.every((m) => !m.visible));
  traffic.dispose();
  assert.equal(scene.children.length, 0);
});
test('BD TOPO quay alignment and separately culled fixture batches', () => {
  const {scene, terrain, camera} = fixture();
  const options = Object.fromEntries(
    ['quayDecks', 'bollards', 'ladders', 'fenders', 'lifeRings', 'tenders', 'breakwater'].map((k) => [
      k,
      {value: true},
    ]),
  );
  assert.ok(pier.end > 145 && pier.end < 146);
  const quay = createQuayside(scene, terrain, options);
  camera.position.set(59, 5.6, 493);
  quay.update(camera);
  assert.equal(scene.children.length, Object.keys(options).length);
  for (const mesh of scene.children) {
    assert.ok(mesh.visible && mesh.geometry.attributes.position.array.every(Number.isFinite));
    if (mesh.isInstancedMesh) assert.ok(mesh.count > 1 && mesh.instanceMatrix.array.every(Number.isFinite));
    const opt = options[mesh.name === 'Fort quay' ? 'quayDecks' : mesh.name];
    opt.value = false;
    quay.update(camera);
    assert.deepEqual(
      scene.children.filter((m) => !m.visible),
      [mesh],
    );
    opt.value = true;
  }
  camera.position.y = 960;
  quay.update(camera);
  assert.ok(scene.children.every((m) => !m.visible));
  quay.dispose();
  assert.equal(scene.children.length, 0);
});
