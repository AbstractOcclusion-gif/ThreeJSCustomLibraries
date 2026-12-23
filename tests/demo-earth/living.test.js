import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as T from 'three';
import {createBuildings} from '../../bench/demo-flyby/buildings.js';
import {createVillage} from '../../bench/demo-flyby/village.js';
import {createLandmarks} from '../../bench/demo-flyby/landmarks.js';
import {gradeStrip} from '../../bench/demo-flyby/airfield.js';
import {decodeCoast} from '../../bench/demo-flyby/coast.js';
import {Biplane} from '../../bench/demo-flyby/physics.mjs';
import {makeDetector} from '../../bench/demo-flyby/crash/airframe.js';
import {profileFor} from '../../bench/demo-flyby/crash/vehicle.js';
import {localPractice} from '../../bench/demo-earth/living/practice.js';
import {pilot, ordinaryRoof} from '../../bench/demo-earth/living/pilot.js';
import {residentRoof, geographicCamera} from '../../bench/demo-earth/france/roofs.js';
import {direction, nav} from '../../bench/demo-earth/navigation.js';
const asset = (name) => readFileSync(new URL('../../bench/demo-flyby/assets/' + name, import.meta.url));
const world = decodeCoast(Uint8Array.from(gunzipSync(asset('collioure.gz'))).buffer);
gradeStrip(world);
const buildings = createBuildings();
createVillage(new Int16Array(Uint8Array.from(asset('buildings.bin')).buffer), world, {}, '', buildings).dispose();
createLandmarks(world, {}, '', buildings).dispose();
const scenery = {
  ground: world.heightAt,
  clearance: world.heightAt,
  height: (p) => Math.max(0, world.heightAt(p.x, p.z)),
  buildings,
};
function setup(id, site = scenery) {
  const sim = new Biplane(),
    air = {vel: new T.Vector3(), mean: new T.Vector3(), update() {}, shear: 0};
  const fixed = ['cessna', 'jet'].includes(id);
  const craft = {
    id,
    climb: {helicopter: 14, drone: 11, ufo: 68}[id],
    response: {helicopter: 1.55, drone: 3.7, ufo: 2.55}[id],
    speed: 57,
    bank: 0.48,
    turn: 1,
    drift: 0.21,
  };
  const ac = {craft: id === 'cessna' ? null : craft, jet: id === 'jet', vehicle: fixed ? null : craft};
  const detect = makeDetector(site, null, ac.craft ? profileFor(craft).probes : undefined);
  const crash = {
    reset() {
      this.active = false;
    },
    select() {},
    check(landing) {
      if (landing.grounded && sim.speed === 0) return false;
      const hit = detect(sim, landing.grounded);
      if (!hit || landing.accept(hit)) return false;
      return (this.active = true);
    },
    step() {},
  };
  const f = pilot(sim, air, site, ac, crash);
  const run = (n, power = 0.5) => {
    for (let i = 0; i < n && !crash.active; i++)
      f.advance(1 / 30, {power, pitch: 0, yaw: 0, roll: 0}, {time: i / 30}, false);
  };
  return {f, sim, run, crash};
}
for (const id of ['helicopter', 'drone', 'ufo'])
  test('Earth ' + id + ' manual and assisted cycles, pad and ordinary roof', () => {
    assert.ok(ordinaryRoof(buildings));
    for (const name of ['01', '02', '03', 'ordinary']) {
      const {f, sim, run, crash} = setup(id);
      f.launch(name);
      f.landing.command();
      f.landing.command();
      assert.equal(f.landing.assist, '');
      for (const assisted of [true, false]) {
        if (assisted) f.landing.command();
        for (let i = 0; i < 360 && !f.landing.grounded; i++) run(1, assisted ? 0.5 : 0.31);
        assert.ok(f.landing.grounded && !crash.active, name + ' ' + assisted + ' ' + f.landing.gap());
        const at = sim.pos.clone();
        if (id === 'helicopter') {
          f.rotor.toggle();
          run(90);
          assert.equal(f.rotor.speed, 0);
          assert.ok(at.equals(sim.pos));
        }
        if (assisted) f.landing.command();
        run(120, assisted ? 0.5 : 0.85);
        assert.equal(f.rotor.speed, 1);
        assert.ok(!f.landing.grounded && f.landing.gap() > 2);
        f.hover();
      }
    }
  });
for (const id of ['cessna', 'jet', 'helicopter', 'drone', 'ufo'])
  test('Earth ' + id + ' contact paths and retry', () => {
    const {f, sim, run, crash} = setup(id);
    for (const key of ['wingStrike', 'noseDive', 'seaLanding', 'wheelTest']) {
      const power = f.launch(key);
      run(125, power);
      assert.equal(!!crash.active, key !== 'wheelTest', key);
    }
    if (id === 'cessna' || id === 'jet') {
      f.launch('runway');
      assert.ok(f.landing.grounded);
      f.landing.command();
      run(420, 1);
      assert.ok(!f.landing.grounded && !crash.active);
      assert.ok(sim.pos.y > 12);
    }
  });
test('Mapped roof uses tile frame and drops stale or estimated supports', () => {
  const map = {
    records: [[0, 8, 0, 'lot', 'home']],
    lots: new Float32Array([0, 24, 0, 0, 8, 8, 12, 0]),
    outline: new Float32Array([-8, -8, 8, -8, 8, 8, -8, 8]),
  };
  const p = {
    z: 15,
    x: 16000,
    y: 12000,
    map,
    span: 920,
    page: '15/16000/12000',
    view: {group: {visible: true}, town: {visible: true}, up: direction(43, 2)},
  };
  const parent = {
    page: '14/8000/6000',
    dem: {h: new Float32Array(129 ** 2).fill(12), valid: new Uint8Array(129 ** 2).fill(1)},
    view: {uniforms: {morph: {value: 1}}},
  };
  const stream = {
    pages: new Map([
      [p.page, p],
      [parent.page, parent],
    ]),
  };
  const site = residentRoof(stream),
    {f, run, sim} = setup('helicopter', site);
  f.launch('live');
  f.landing.command();
  run(300);
  assert.ok(f.landing.grounded);
  assert.ok(site.valid(sim.pos));
  assert.equal(site.ground(0, 0), 12);
  const camera = new T.PerspectiveCamera(),
    s = nav();
  camera.position.set(1, 34, 2);
  const v = geographicCamera(s, site.basis, camera);
  assert.equal(s.km, 0.034);
  assert.ok(Math.abs(v.top.dot(v.forward)) < 1e-8);
  map.records[0][2] = 1;
  assert.equal(residentRoof(stream), null);
  stream.pages.delete(p.page);
  assert.ok(!site.valid(sim.pos));
});
import {frontageLots, rainHistory} from '../../bench/demo-earth/france/finish.js';
test('Live rectangular trim skips a landing site, clipped lot or misaligned footprint', () => {
  const data = {
    lots: new Float32Array([0, 24, 0, 0, 8, 7, 12, 0]),
    records: [[0, 8, 0]],
    outline: [-8, -7, 8, -7, 8, 7, -8, 7],
  };
  assert.equal(frontageLots(data).lots.length, 8);
  assert.equal(frontageLots(data, {x: 2, z: 0}).lots.length, 0);
  data.records[0][2] = 2;
  assert.equal(frontageLots(data).lots.length, 0);
  data.records[0][2] = 0;
  data.outline[0] += 2;
  assert.equal(frontageLots(data).lots.length, 0);
});
test('Live rainfall dries on the same geographic page after eviction and stays bounded', () => {
  const history = rainHistory(2);
  history.step(2);
  const wet = history.sample('A', 1, 2);
  history.step(42);
  assert.ok(Math.abs(history.sample('A', 0, 0) - wet / Math.E) < 1e-8);
  assert.equal(history.sample('B', 0, 0), 0);
  history.sample('B', 1, 1);
  history.sample('C', 1, 1);
  assert.equal(history.sample('A', 0, 0), 0);
});
import {Journey} from '../../bench/demo-earth/france/flight.js';
import {takeControl, resumeJourney, inside, outside, localPose} from '../../bench/demo-earth/living/transfer.js';
test('Live Earth to Collioure to Earth preserves attitude and velocity through a 2 km rebase', () => {
  const f = new Journey({lat: 42.53, lon: 3.085, heading: 115, manual: true, agl: 185}, {update() {}});
  f.sim.pos.set(110, 510, -95);
  const local = new Biplane();
  takeControl(local, f);
  assert.ok(inside(local.pos));
  local.pos.x += 6000;
  assert.ok(outside(local.pos));
  const old = local.pos.clone(),
    v = local.vel.clone();
  resumeJourney(f, local);
  assert.equal(f.shifts, 1);
  assert.ok(localPose(f).distanceTo(old) < 0.01);
  takeControl(local, f);
  assert.ok(local.vel.distanceTo(v) < 0.001);
});
import {settledPhoto} from '../../bench/demo-earth/france/display.js';
test('The parent photograph stays available for any gap, transition or absent child', () => {
  const u = {photoSize: {value: 256}, fade: {value: 1}, edges: {value: new T.Vector4(1, 1, 1, 1)}};
  assert.ok(settledPhoto(u));
  for (const side of ['x', 'y', 'z', 'w']) {
    u.edges.value[side] = 0.999;
    assert.ok(!settledPhoto(u));
    u.edges.value[side] = 1;
  }
  u.fade.value = 0.99;
  assert.ok(!settledPhoto(u));
  u.fade.value = 1;
  u.photoSize.value = 0;
  assert.ok(!settledPhoto(u));
});
test('Shared survey wall keeps both lots free of projecting fixtures', () => {
  const data = {
    lots: new Float32Array([0, 24, 0, 0, 8, 7, 12, 0, 16, 24, 0, 0, 8, 7, 12, 0]),
    records: [
      [0, 8, 0],
      [8, 16, 0],
    ],
    outline: [-8, -7, 8, -7, 8, 7, -8, 7, 8, -7, 24, -7, 24, 7, 8, 7],
  };
  assert.equal(frontageLots(data).lots.length, 0);
});
import {samplingWindow} from '../../bench/demo-earth/living/timing.js';
test('The tablet report measures wall time and separates phases, changes in tier and draw peaks', () => {
  const sample = samplingWindow(1),
    draw = {calls: 40, triangles: 110};
  sample(80, 'Calm', 'Low', draw);
  assert.equal(sample(80, 'Calm', 'Low', draw), undefined);
  for (let i = 1; i <= 18; i++) sample(80 + i * 50, 'Gust', 'Low', draw);
  const r = sample(1080, 'Downpour', 'High', {calls: 60, triangles: 240});
  assert.equal(r.switches, 1);
  assert.equal(r.fps, 19);
  assert.equal(r.over50, 1);
  assert.equal(r.peakCalls, 60);
  assert.equal(r.p95, 100);
  assert.equal(r.phases.Gust.frames, 18);
  assert.equal(r.phases.Downpour.worst, 100);
  assert.equal(r.gpuMs, null);
});
for (const id of ['cessna', 'jet']) {
  test(id + ' flies the final, rolls to a stop and relaunches on the same runway', () => {
    const {f, sim, run, crash} = setup(id);
    f.launch('final');
    assert.ok(f.final);
    run(930, 0);
    assert.ok(
      f.landing.grounded && !crash.active,
      [id, sim.pos.toArray(), sim.vel.toArray(), sim.speed].join(' '),
    );
    assert.ok(!f.final && sim.speed < 0.01);
    f.landing.command();
    run(420, 1);
    assert.ok(!f.landing.grounded && !crash.active);
    f.launch('final');
    f.advance(1 / 30, {power: 0, pitch: 0.35, roll: 0, yaw: 0}, {time: 0}, false);
    assert.equal(f.final, false);
  });
}
test('Local practice uses settled terrain, accepts a safe touchdown and holds before a missing page', () => {
  const page = {fade: 1, view: {meshes: [{parent: {visible: true, parent: {}}}]}, town: [], x: 0, z: 0};
  const core = {
    horizon: true,
    pages: new Map([[0, page]]),
    at: (x, z) => (Math.max(Math.abs(x), Math.abs(z)) < 250 ? page : null),
    level: () => 42,
  };
  const host = {heading: 0, sim: {pos: new T.Vector3(0, 200, 0)}};
  const site = localPractice(host, core, true);
  const {f, run, sim, crash} = setup('helicopter', site);
  f.launch('here', site);
  f.landing.command();
  run(400);
  assert.ok(f.landing.grounded && !crash.active);
  assert.equal(sim.pos.y, 42 + f.landing.height);
  assert.equal(host.sim.pos.y, 200);
  assert.ok(!site.valid(new T.Vector3(241, 100, 0)));
  page.fade = 0.5;
  assert.equal(localPractice(host, core, true), null);
});
test('Local practice crosses a resident tile boundary and holds at an unloaded neighbour', () => {
  const up = direction(43, 2);
  const row = (x) => ({
    x,
    y: 6000,
    z: 14,
    page: '14/' + x + '/6000',
    span: 1800,
    dem: {h: new Float32Array(129 ** 2).fill(10), valid: new Uint8Array(129 ** 2).fill(1)},
    view: {up, group: {visible: true}, uniforms: {morph: {value: 1}}},
  });
  const a = row(8100),
    b = row(8101);
  const pages = new Map([
    [a.page, a],
    [b.page, b],
  ]);
  const host = {
    heading: 0,
    sim: {pos: new T.Vector3(0, 120, 0)},
    frame: {normal: () => up},
    stream: {pages, point: () => [a]},
  };
  const site = localPractice(host, null, true);
  const edge = new T.Vector3(875, 120, 0);
  assert.ok(site.valid(edge));
  assert.equal(site.ground(916, 10), 10);
  assert.ok(!site.valid(new T.Vector3(-875, 100, 0)));
  pages.delete(b.page);
  assert.ok(!site.valid(edge));
});
