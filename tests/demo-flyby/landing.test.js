import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createBuildings} from '../../bench/demo-flyby/buildings.js';
import {createVillage} from '../../bench/demo-flyby/village.js';
import {createLandmarks} from '../../bench/demo-flyby/landmarks.js';
import {gradeStrip, strip} from '../../bench/demo-flyby/airfield.js';
import {decodeCoast} from '../../bench/demo-flyby/coast.js';
import {Biplane, STEP} from '../../bench/demo-flyby/physics.mjs';
import {makeDetector} from '../../bench/demo-flyby/crash/airframe.js';
import {simulateWreck} from '../../bench/demo-flyby/crash/dynamics.js';
import {profileFor} from '../../bench/demo-flyby/crash/vehicle.js';
import {makeContactShadow, makeLanding} from '../../bench/demo-flyby/landing.js';
import {makeHoverPilot, prepareVehicle, sources, jetSource} from '../../bench/demo-flyby/fleet.js';
import {splitSkin} from '../../bench/demo-flyby/crash/skin.js';

const asset = (name) => readFileSync(new URL('../../bench/demo-flyby/assets/' + name, import.meta.url));
const world = decodeCoast(Uint8Array.from(gunzipSync(asset('collioure.gz'))).buffer);
gradeStrip(world);
const buildings = createBuildings();
createVillage(new Int16Array(Uint8Array.from(asset('buildings.bin')).buffer), world, {}, '', buildings).dispose();
createLandmarks(world, {}, '', buildings).dispose();
const scenery = {clearance: world.heightAt, height: (p) => Math.max(0, world.heightAt(p.x, p.z)), buildings};
const calm = {vel: new T.Vector3(), mean: new T.Vector3()};
const neutral = {power: 0.5, pitch: 0, yaw: 0, roll: 0, shear: 0};
const pad = buildings.pads.find((p) => p.site.code === '01');

for (const [id, climb, response] of [
  ['helicopter', 14, 1.55],
  ['drone', 11, 3.7],
  ['ufo', 68, 2.55],
]) {
  test(id + ' lands and lifts twice from each actual rooftop, without resetting position', () => {
    const craft = {id, climb, response, speed: 57, bank: 0.48, turn: 1, drift: 0.21};
    const sim = new Biplane(),
      pilot = makeHoverPilot(),
      landing = makeLanding(sim, scenery);
    const detect = makeDetector(scenery, null, profileFor(craft).probes);
    assert.equal(buildings.pads.length, 3);
    for (const p of buildings.pads) {
      landing.reset(id);
      sim.pos.set(p.x, p.top + landing.height + 8, p.z);
      pilot.reset(sim);
      assert.equal(buildings.surface(p.x, p.z).building, p);
      function step(input) {
        landing.prepare(input);
        if (!landing.advance(STEP, input)) pilot.advance(sim, STEP, input, calm, craft);
        if (!landing.grounded) {
          const hit = detect(sim);
          if (hit) {
            assert.ok(landing.accept(hit), id + ' on ' + p.site.code + ' hit ' + hit.key);
            pilot.reset(sim);
          }
        }
      }
      for (const auto of [true, false]) {
        if (auto) landing.command();
        for (let i = 0; i < 1200 && !landing.grounded; i++) step({...neutral, power: auto ? 0.5 : 0.31});
        assert.ok(landing.grounded);
        assert.ok(Math.abs(landing.gap()) < 0.001);
        const parked = sim.pos.clone();
        for (let i = 0; i < 360; i++) step({...neutral, roll: 0.7});
        assert.ok(sim.pos.equals(parked));
        if (auto) landing.command();
        for (let i = 0; i < 300; i++) step({...neutral, power: auto ? 0.5 : 0.88});
        assert.ok(!landing.grounded && landing.gap() > 3);
        if (auto) assert.equal(landing.assist, '');
      }
    }
  });
}
test('rotated facades, roof slopes and concave footprints distinguish wall hits and open courtyards', () => {
  const b = createBuildings();
  b.record(new Float32Array([0, 10, 0, Math.PI / 2, 8, 4, 8, 3]), 0);
  assert.equal(b.surface(0, 0).y, 13);
  assert.equal(b.surface(5, 0), null);
  assert.ok(Math.abs(b.surface(2, 0).y - 11.5) < 0.001);
  const wall = b.contact(new T.Vector3(3.96, 9, 0), b.near(4, 0));
  assert.ok(wall.wall && wall.normal.x > 0.99);
  b.block(
    [
      [20, 0],
      [32, 0],
      [32, 6],
      [24, 6],
      [24, 12],
      [20, 12],
    ],
    13,
    0,
  );
  assert.equal(b.surface(28, 9), null);
  assert.equal(b.surface(21, 9).y, 13);
  assert.equal(b.bodies(new T.Vector3(23, 0, 0), 40).length, 2);
});
test('helipad requires both skids, safe descent, low lateral speed and dry contact', () => {
  const sim = new Biplane(),
    landing = makeLanding(sim, scenery);
  const detector = makeDetector(scenery, null, profileFor({id: 'helicopter'}).probes);
  landing.reset('helicopter');
  sim.pos.set(pad.x, pad.top + 1.53, pad.z);
  sim.vel.set(0, -1, 0);
  const hit = detector(sim);
  assert.equal(hit.key, 'gear');
  assert.equal(hit.building, pad);
  assert.ok(!landing.accept({...hit, wet: true}));
  assert.ok(!landing.accept({...hit, closing: 8}));
  sim.vel.x = 10;
  assert.ok(!landing.accept(hit));
  sim.vel.x = 0;
  sim.pos.x += pad.sin * pad.d;
  sim.pos.z += pad.cos * pad.d;
  assert.ok(!landing.accept(hit));
});
test('Cannon patch supports hard impact on a real roof', () => {
  const sim = new Biplane(),
    profile = profileFor({id: 'helicopter'});
  sim.pos.set(pad.x, pad.top + 1.51, pad.z);
  sim.vel.set(0, -25, 0);
  const hit = makeDetector(scenery, null, profile.probes)(sim);
  const wreck = simulateWreck(sim, hit, scenery, null, () => {}, profile);
  for (let i = 0; i < 340; i++) wreck.advance(STEP);
  assert.ok(wreck.free.size > 0);
  assert.ok(sim.pos.y > pad.top - 0.1);
});
for (const id of ['cessna', 'jet']) {
  test(id + ' lands, rolls to a stop and takes off again under power', () => {
    const sim = new Biplane(),
      landing = makeLanding(sim, scenery);
    const jet = id === 'jet';
    landing.reset(id);
    const detect = makeDetector(scenery, null, jet ? profileFor({id}).probes : undefined);
    sim.pos.set(strip.x, strip.y + landing.height + 0.47, strip.z + 425);
    sim.vel.set(0, -1.15, jet ? -56 : -39);
    sim.q.setFromEuler(new T.Euler(0.054, 0, 0, 'YXZ'));
    sim.rpm = 0.18;
    function tick(power) {
      const c = {...neutral, power, jet};
      landing.prepare(c);
      if (!landing.advance(STEP, c)) sim.advance(STEP, c, calm.vel);
      const hit = detect(sim, landing.grounded);
      if (hit) assert.ok(landing.accept(hit), hit.key + ' ' + hit.closing);
    }
    for (let i = 0; i < 18 / STEP; i++) tick(0);
    assert.ok(landing.grounded);
    assert.equal(sim.speed, 0);
    assert.ok(sim.pos.z > strip.z - strip.length / 2);
    landing.command();
    for (let i = 0; i < 13 / STEP; i++) tick(1);
    assert.ok(!landing.grounded && landing.gap() > 30);
  });
}
for (const [id, path] of [
  ['jet', jetSource],
  ['drone', sources.drone],
]) {
  const url = new URL('../../private-assets' + path, import.meta.url);
  test(id + ' installed airframe scale and wreck skin', {skip: !existsSync(url)}, async () => {
    const loader = new GLTFLoader();
    loader.register(() => ({name: 'untextured', loadMaterial: async () => new T.MeshStandardMaterial()}));
    const craft = prepareVehicle(id, await loader.parseAsync(Uint8Array.from(readFileSync(url)).buffer, ''));
    new T.Group().add(craft.model);
    const box = new T.Box3().setFromObject(craft.model, true),
      size = box.getSize(new T.Vector3());
    if (id === 'jet') {
      assert.ok(size.z > 19 && size.z < 20);
      assert.ok(Math.abs(box.min.y + 2.21) < 0.01);
    } else assert.ok(size.x > 0.59 && size.x < 0.62 && size.y < 0.22);
    const skin = splitSkin(craft.model, profileFor(craft));
    assert.ok(Object.values(skin.groups).every((g) => g.children.length));
    skin.dispose();
  });
}

test('rolling off the end of a ledge releases the wheels without snapping to the seabed', () => {
  const sim = new Biplane();
  const landing = makeLanding(sim, {clearance: (x, z) => (z > strip.z + 460 ? strip.y : -20)});
  landing.startRunway(strip);
  const y = sim.pos.y;
  for (let i = 0; i < 360 && landing.grounded; i++) landing.advance(STEP, {...neutral, power: 1});
  assert.ok(!landing.grounded);
  assert.equal(sim.pos.y, y);
});

test('contact can only attenuate a receiver and preserves its depth', () => {
  const scene = new T.Scene();
  const patch = makeContactShadow(scene, {clearance: () => 10});
  const sim = {pos: new T.Vector3()};
  patch.update(sim, 'helicopter', 0, false);
  const [mesh] = scene.children;
  const {uniforms, fragmentShader, transparent, depthWrite, depthTest} = mesh.material;
  assert.ok(transparent && depthTest && !depthWrite);
  assert.match(fragmentShader, /vec4\(0\.,0\.,0\.,contactGain\*opacity\*pow/);
  const gain = uniforms.contactGain.value;
  assert.ok(gain > 0 && gain <= 1);
  const near = uniforms.opacity.value * gain;
  assert.ok(near > 0 && near <= 1);
  patch.update(sim, 'helicopter', 12, false);
  assert.ok(uniforms.opacity.value * gain < near);
  patch.update(sim, 'helicopter', 26, false);
  assert.equal(mesh.visible, false);
  patch.dispose();
  assert.equal(scene.children.length, 0);
});
