import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {prepareCessna} from '../../bench/demo-flyby/cessna.js';
import {decodeCoast} from '../../bench/demo-flyby/coast.js';
import {Biplane, STEP} from '../../bench/demo-flyby/physics.mjs';
import {makeDetector, parts} from '../../bench/demo-flyby/crash/airframe.js';
import {splitSkin} from '../../bench/demo-flyby/crash/skin.js';
import {simulateWreck} from '../../bench/demo-flyby/crash/dynamics.js';
import {approach} from '../../bench/demo-flyby/crash/approaches.js';

const asset = (name) => readFileSync(new URL('../../bench/demo-flyby/assets/' + name, import.meta.url));
const {heightAt} = decodeCoast(Uint8Array.from(gunzipSync(asset('collioure.gz'))).buffer);
const coast = {ground: heightAt, clearance: heightAt, height: (p) => Math.max(0, heightAt(p.x, p.z))};

test('skin reuses every visible indexed triangle once, without the prop blur or mutations', async () => {
  const loader = new GLTFLoader();
  loader.register(() => ({name: 'untextured', loadMaterial: async () => new T.MeshStandardMaterial()}));
  const glb = await loader.parseAsync(Uint8Array.from(asset('cessna.glb')).buffer, '');
  const {model} = prepareCessna(glb.scene);
  const parent = new T.Group();
  parent.add(model);
  const count = (o) => {
    let total = 0;
    o.traverse((m) => {
      if (m.isMesh && m.name !== 'Propeller exposure') total += m.geometry.index.count;
    });
    return total;
  };
  const before = count(model);
  const skin = splitSkin(model);
  assert.deepEqual(Object.keys(skin.groups), Object.keys(parts));
  assert.equal(
    Object.values(skin.groups).reduce((n, g) => n + count(g), 0),
    before,
  );
  for (const [name, group] of Object.entries(skin.groups)) {
    assert.ok(count(group) > 0, name);
    group.position.fromArray(parts[name].center);
    const b = new T.Box3();
    group.updateMatrixWorld();
    group.traverse((m) => {
      if (!m.isMesh) return;
      for (const i of m.geometry.index.array)
        b.expandByPoint(
          new T.Vector3().fromBufferAttribute(m.geometry.attributes.position, i).applyMatrix4(m.matrixWorld),
        );
    });
    if (name === 'port') assert.ok(b.max.x < 0 && b.min.x < -6);
    if (name === 'starboard') assert.ok(b.min.x > 0 && b.max.x > 6);
  }
  skin.dispose();
  assert.equal(count(model), before);
});

for (const [key, expected] of Object.entries({
  wingStrike: 'port',
  noseDive: 'engine',
  seaLanding: 'engine',
  wheelTest: 'gear',
})) {
  test(key + ' enters through ordinary flight physics and settles', () => {
    const sim = new Biplane(),
      wind = new T.Vector3(3, 0, -2),
      detect = makeDetector(coast);
    approach(sim, key, coast, wind);
    let hit;
    for (let i = 0; i < 360 && !hit; i++) {
      sim.advance(STEP, {power: 0.18, pitch: 0, yaw: 0, roll: 0, shear: 0}, wind);
      hit = detect(sim);
    }
    assert.equal(hit?.key, expected);
    assert.equal(hit.wet, key === 'seaLanding');
    const events = [];
    const wreck = simulateWreck(sim, hit, coast, null, (h, broken) => events.push(broken));
    if (key === 'wingStrike') assert.deepEqual(events[0], ['port']);
    if (key === 'noseDive') assert.equal(events[0].length, 5);
    for (let i = 0; i < 840; i++) wreck.advance(STEP);
    if (key === 'wheelTest') {
      assert.equal(wreck.soft, true);
      assert.equal(wreck.free.size, 0);
      assert.ok(new T.Vector3(0, 1, 0).applyQuaternion(sim.q).y > 0.92);
    }
    assert.ok(sim.speed < 6);
    assert.ok(Math.abs(sim.pos.y - coast.height(sim.pos)) < 2.1);
    for (const b of wreck.free.values()) assert.ok(Number.isFinite(b.position.y));
  });
}

test('rotating a bank through either wing accounts for angular closing speed', () => {
  const sim = new Biplane(),
    sensor = makeDetector(coast);
  sim.pos.set(-6300, heightAt(-6300, -5000) + 4, -5000);
  sim.vel.set(0, 0, -45);
  assert.equal(sensor(sim), undefined);
  for (const side of [1, -1]) {
    sim.q.setFromAxisAngle(new T.Vector3(0, 0, 1), side);
    sim.rate.z = side * 1.5;
    const hit = sensor(sim);
    assert.equal(hit.key, side > 0 ? 'port' : 'starboard');
    assert.ok(hit.closing > 4);
  }
});

import {bindWaves} from '../../bench/demo-flyby/waves.js';
import {createCrash} from '../../bench/demo-flyby/crash/index.js';

test('world integration samples Flyby waves with a camera position and resets the layer', async (t) => {
  const wave = bindWaves({
    vertexShader: '',
    uniforms: {clock: {value: 0}, heading: {value: 0}, choppiness: {value: 0.7}},
  });
  wave.sync({wind: 1, swell: 1.5, longSea: 0.2, longSwell: 0.25});
  const scenery = {...coast, height: (p, eye) => Math.max(wave.height(p, eye), heightAt(p.x, p.z))};
  t.mock.method(T.TextureLoader.prototype, 'loadAsync', async () => new T.Texture());
  const camera = new T.PerspectiveCamera(),
    scene = new T.Scene(),
    rig = new T.Group(),
    model = new T.Group();
  model.name = 'plane';
  rig.add(model);
  camera.position.set(2400, 8, -560);
  const sim = new Biplane(),
    events = [];
  const crash = await createCrash({scene, camera, scenery, rig, sim, sound: (hit) => events.push(hit)});
  for (const key of ['seaLanding', 'wingStrike', 'seaLanding']) {
    const wind = new T.Vector3();
    approach(sim, key, coast, wind);
    for (let i = 0; i < 240 && !crash.active; i++) {
      sim.advance(STEP, {power: 0.18, pitch: 0, yaw: 0, roll: 0, shear: 0}, wind);
      crash.check();
    }
    assert.ok(crash.active);
    assert.equal(events.at(-1).wet, key === 'seaLanding');
    for (let i = 0; i < 12; i++) crash.step(STEP);
    crash.draw(0.1, 0.4, 0.3);
    assert.ok(Number.isFinite(camera.position.y));
    crash.reset();
    assert.equal(crash.active, false);
    assert.equal(scene.children[0].visible, false);
  }
  crash.dispose();
  assert.equal(scene.children.length, 0);
});
