import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {sources, prepareVehicle, makeHoverPilot} from '../../bench/demo-flyby/fleet.js';
import {profileFor, descent} from '../../bench/demo-flyby/crash/vehicle.js';
import {Biplane, STEP} from '../../bench/demo-flyby/physics.mjs';
import {makeDetector} from '../../bench/demo-flyby/crash/airframe.js';
import {simulateWreck} from '../../bench/demo-flyby/crash/dynamics.js';
import {splitSkin} from '../../bench/demo-flyby/crash/skin.js';
import {makePowerStick, soften} from '../../bench/demo-flyby/twin.js';
import {makeEffects} from '../../bench/demo-flyby/crash/effects.js';

const quiet = {vel: new T.Vector3(), mean: new T.Vector3()};
const centre = {roll: 0, pitch: 0, yaw: 0, power: 0.5};
const land = {height: () => 8, ground: () => 8, clearance: () => 8};

for (const [id, url] of Object.entries(sources)) {
  const file = new URL('../../private-assets' + url, import.meta.url);
  test(
    id + ' partitions every triangle into six populated regions and animates',
    {skip: !existsSync(file)},
    async () => {
      const loader = new GLTFLoader();
      loader.register(() => ({name: 'untextured', loadMaterial: async () => new T.MeshStandardMaterial()}));
      const craft = prepareVehicle(id, await loader.parseAsync(Uint8Array.from(readFileSync(file)).buffer, ''));
      new T.Group().add(craft.model);
      const count = (g) => {
        let n = 0;
        g.traverse((m) => {
          if (m.isMesh && !m.userData.trim) n += m.geometry.index.count;
        });
        return n;
      };
      const skin = splitSkin(craft.model, profileFor(craft));
      const counts = Object.values(skin.groups).map(count);
      assert.equal(counts.length, 6);
      assert.ok(counts.every((n) => n > 0));
      assert.equal(
        counts.reduce((sum, n) => sum + n, 0),
        count(craft.model),
      );
      craft.update(0.01, {rpm: 0.5});
      const pivots = craft.model.children.filter((o) => o.isGroup && o.name !== 'running');
      assert.equal(pivots.length, {helicopter: 2, drone: 4, ufo: 0}[id]);
      for (const pivot of pivots) assert.notEqual(pivot.quaternion.w, 1);
      skin.dispose();
    },
  );
  for (const key of ['wheelTest', 'noseDive', 'wingStrike', 'seaLanding']) {
    test(id + ' ' + key + ' resolves contact through the flight loop', () => {
      const sim = new Biplane(),
        pilot = makeHoverPilot(),
        craft = {id, speed: 45, turn: 1, bank: 0.5, climb: 12, drift: 0.2, response: 2};
      const profile = profileFor(craft),
        trial = descent(key, craft);
      const scenery = key === 'seaLanding' ? {...land, ground: () => -20, clearance: () => -20} : land;
      const detect = makeDetector(scenery, null, profile.probes);
      sim.q.setFromEuler(new T.Euler(trial.tilt, 0, trial.lean, 'YXZ'));
      sim.pos.set(0, 8 + (key === 'wheelTest' ? 3.3 : Math.abs(trial.drop) * 1.12 + 3), 0);
      pilot.reset(sim);
      sim.vel.set(0, trial.drop, -trial.forward * craft.speed);
      let hit;
      for (let i = 0; i < 4 / STEP && !hit; i++) {
        pilot.advance(sim, STEP, centre, quiet, craft, trial);
        hit = detect(sim);
      }
      assert.ok(hit);
      assert.equal(hit.wet, key === 'seaLanding');
      const wreck = simulateWreck(sim, hit, scenery, null, () => {}, profile);
      if (key === 'noseDive') assert.ok(wreck.free.size >= 2);
      if (key === 'wingStrike') assert.ok(wreck.free.size >= 1, hit.key);
      for (let i = 0; i < 2 / STEP; i++) wreck.advance(STEP);
      if (key === 'wheelTest') {
        assert.ok(wreck.soft);
        assert.equal(wreck.free.size, 0);
      }
      assert.ok(Number.isFinite(sim.pos.y));
    });
  }
}

test('lift is neutral at half power, hover arrests forward motion and climb', () => {
  const sim = new Biplane(),
    pilot = makeHoverPilot(),
    craft = {speed: 45, turn: 1, bank: 0.5, climb: 12, drift: 0.2, response: 2};
  sim.q.identity();
  pilot.reset(sim);
  for (let i = 0; i < 100; i++) pilot.advance(sim, STEP, {...centre, pitch: 1, power: 1}, quiet, craft);
  assert.ok(sim.vel.z < 0 && sim.vel.y > 0);
  pilot.reset(sim);
  const pos = sim.pos.clone();
  for (let i = 0; i < 100; i++) pilot.advance(sim, STEP, centre, quiet, craft);
  assert.ok(sim.pos.equals(pos));
});

test('fire is limited to hard dry impacts and the fallback still throws shards', async (t) => {
  t.mock.method(T.TextureLoader.prototype, 'loadAsync', async () => new T.Texture());
  const group = new T.Group(),
    camera = new T.PerspectiveCamera();
  camera.position.set(0, 10, 20);
  let enabled = true;
  const fx = await makeEffects(group, land, {extensions: {has: () => true}}, () => enabled);
  const hit = {closing: 40, point: new T.Vector3(0, 8, 0)};
  const layer = group.children.find((o) => o.isGroup && o.children.some((m) => m.isPointLight));
  const sim = {pos: hit.point, speed: 0},
    wreck = {age: 0, free: new Map()};
  for (const [wet, soft, volume] of [
    [true, false, true],
    [false, true, true],
    [false, false, true],
    [false, false, false],
  ]) {
    enabled = volume;
    fx.hit({...hit, wet}, ['engine', 'tail'], new T.Vector3(), soft);
    fx.advance(0.02, sim, wreck, wet, camera);
    assert.equal(layer.visible, volume && !wet && !soft);
    const fragments = group.children.filter((o) => o.isInstancedMesh).reduce((n, m) => n + m.count, 0);
    assert.equal(fragments > 80, !wet && !soft);
    fx.advance(1.2, sim, wreck, wet, camera);
    assert.ok(!layer.visible);
    fx.clear();
  }
  fx.dispose();
  assert.equal(group.children.length, 0);
});

test('twin throttle is frame independent and stays put through rudder corrections', () => {
  for (const hz of [30, 60, 120]) {
    const stick = makePowerStick();
    let value = 0;
    for (let i = 0; i < hz; i++) value = stick.read({x: 0, y: 1}, false, value, 1 / hz).power;
    assert.equal(value, 68);
    assert.deepEqual(stick.read({x: -1, y: 0.1}, false, value, 1 / hz), {yaw: -1, power: 68});
    assert.equal(stick.read({x: 0, y: 0}, false, value, 1 / hz).power, 68);
  }
});
test('twin lift returns to neutral on release and leaves keyboard input alone', () => {
  const stick = makePowerStick();
  assert.equal(stick.read({x: 0, y: 1}, true, 50, 0.03).power, 100);
  assert.equal(stick.read({x: 0, y: 0}, true, 100, 0.03).power, 50);
  assert.equal(stick.read({x: 0, y: 0}, true, 63, 0.03).power, 63);
  assert.equal(stick.read({x: 0, y: -1}, true, 50, 0.03).power, 0);
  assert.equal(stick.read({x: 1, y: 0}, true, 0, 0.03).power, 50);
});
test('twin left stick can strafe while keeping heading, single stick turns', () => {
  const craft = {speed: 45, turn: 1, bank: 0.5, climb: 12, drift: 0.2, response: 2};
  for (const strafe of [true, false]) {
    const pilot = makeHoverPilot(),
      sim = new Biplane();
    sim.q.identity();
    pilot.reset(sim);
    for (let i = 0; i < 120; i++) pilot.advance(sim, STEP, {...centre, roll: 1, strafe}, quiet, craft);
    const yaw = new T.Euler().setFromQuaternion(sim.q, 'YXZ').y;
    if (strafe) {
      assert.ok(sim.vel.x > 12);
      assert.ok(Math.abs(yaw) < 0.001);
    } else assert.ok(yaw < -0.95);
  }
});

test('a softened stick keeps its full travel, its sign and its order', () => {
  for (const sensitivity of [0.2, 0.4, 1]) {
    assert.equal(soften(1, sensitivity), 1);
    assert.equal(soften(-1, sensitivity), -1);
    assert.equal(soften(0, sensitivity), 0);
    for (let v = 0.1; v < 1; v += 0.1) assert.ok(soften(v, sensitivity) < soften(v + 0.1, sensitivity));
  }
  // Linear at 1, and at 0.4 a third of the travel moves the surfaces less than half as far.
  assert.equal(soften(0.3, 1), 0.3);
  assert.ok(soften(0.33, 0.4) < 0.33 / 2);
});
test('lift follows the stick faster than the craft follows a turn, and a landing trial is unchanged', () => {
  const craft = {speed: 45, turn: 1, bank: 0.5, climb: 20, drift: 0, response: 1.5};
  const rise = (extra, trial) => {
    const pilot = makeHoverPilot(),
      sim = new Biplane();
    sim.q.identity();
    pilot.reset(sim);
    for (let i = 0; i < 60; i++) pilot.advance(sim, STEP, {...centre, power: 1}, quiet, {...craft, ...extra}, trial);
    return sim.vel.y;
  };
  const slow = rise({}),
    quick = rise({lift: 4});
  assert.ok(quick > slow * 1.4 && quick <= 20);
  const landing = {forward: 0, tilt: 0, lean: 0, drop: -3};
  assert.equal(rise({lift: 4}, landing), rise({}, landing));
});
