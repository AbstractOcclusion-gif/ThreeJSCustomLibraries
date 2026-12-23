import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {makeLanding} from '../../bench/demo-flyby/landing.js';
import {Journey} from '../../bench/demo-earth/france/flight.js';
import {Leg} from '../../bench/demo-earth/aviation/leg.js';
import {worldContact, recover} from '../../bench/demo-earth/living/contact.js';
import {direction} from '../../bench/demo-earth/navigation.js';
import {id, xy, tile, SIDE} from '../../bench/demo-earth/france/grid.js';

const idle = {x: 0, y: 0, throttle: 0};
const dive = {...idle, y: -1};
function mapped(jet, h, lat = 42.546, lon = 3.022, helicopter) {
  const pages = new Map();
  const stream = {
    pages,
    update() {},
    point(a, b, z) {
      const [x, y] = xy(a, b, z);
      return [pages.get(id(z, Math.floor(x), Math.floor(y))), x % 1, y % 1];
    },
    sample(a, b) {
      const [p] = this.point(a, b, 12);
      if (p) return {h, z: 12, p};
    },
  };
  const page = (z, x, y, height) => {
    const t = tile(z, x, y);
    t.dem = {valid: new Uint8Array(SIDE ** 2).fill(1), h: new Float32Array(SIDE ** 2).fill(height)};
    t.origins = {dem: 'fixture'};
    t.page = t.key;
    t.view = {up: direction(t.lat, t.lon), group: {visible: true}, uniforms: {morph: {value: 1}}};
    pages.set(t.page, t);
    return t;
  };
  const [a, b] = xy(lat, lon, 12).map(Math.floor);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) page(12, a + i, b + j, h);
  const f = new Journey({lat, lon, heading: 0, agl: 185, manual: true, jet}, stream, helicopter);
  f.contact = worldContact(
    () => null,
    () => true,
  );
  f.started = true;
  f.sim.pos.y = h + 36;
  return {f, page};
}
for (const jet of [false, true])
  for (const h of [0, 10, 2120])
    test(
      (jet ? 'F-14' : 'Cessna') + ' can dive through the assist margin to ' + h + ' m on regional tiles',
      () => {
        const {f} = mapped(jet, h);
        for (let i = 0; i < 420 && !f.contact.pending; i++) f.advance(1 / 30, dive);
        const strike = f.contact.pending;
        assert.ok(strike);
        assert.equal(strike.hit.wet, h === 0);
        assert.ok(Math.abs(strike.hit.point.y - h) < 1e-4);
        assert.equal(f.forced, 0);
        assert.equal(makeLanding(strike.body, strike.site).accept(strike.hit), false);
        const xyz = f.sim.pos.clone();
        f.advance(0.08, dive);
        assert.deepEqual(f.sim.pos, xyz);
        f.contact.pending = null;
        recover(f);
        assert.equal(f.sim.pos.x, xyz.x);
        assert.equal(f.sim.pos.z, xyz.z);
        assert.ok(f.sim.pos.y > h + 150 && f.sim.vel.y === 0);
        f.advance(0.05, idle);
        assert.ok(!f.contact.pending && f.sim.pos.y > h + 145);
      },
    );
test('Auto, timed tests and missing ground retain protection', () => {
  const {f} = mapped(true, 10);
  f.time = 1;
  f.rejoin();
  f.advance(0.05, idle);
  assert.ok(f.forced && !f.contact.pending);
  f.monitor = () => {};
  f.advance(0.05, dive);
  assert.equal(f.contactEnabled, false);
  f.monitor = null;
  f.stream.pages.clear();
  const position = f.sim.pos.clone();
  f.advance(0.05, dive);
  assert.match(f.block, /Hold/);
  assert.deepEqual(f.sim.pos, position);
});
test('A settled child wins over its parent. A gentle wheel contact is accepted', () => {
  const {f, page} = mapped(false, 10);
  const [x, y] = xy(f.lat, f.lon, 16).map(Math.floor);
  const fine = page(16, x, y, 18);
  f.sim.pos.y = 19.29;
  f.sim.vel.set(0, -1, -48);
  f.sim.q.identity();
  f.sim.speed = 48;
  f.contact.prepare(f);
  fine.view.uniforms.morph.value = 0.3;
  assert.equal(f.contact.check(f), false);
  fine.view.uniforms.morph.value = 1;
  assert.equal(f.contact.check(f), true);
  const {body, site, hit} = f.contact.pending;
  assert.equal(hit.key, 'gear');
  assert.equal(makeLanding(body, site).accept(hit), true);
});
test('A mapped building can be struck before the underlying ground', () => {
  const {f} = mapped(true, 10);
  const roof = {
    map: {
      town: [1],
      lots: [0, 52, 0, 0, 50, 50, 42, 0],
      records: [[0, 8, 0]],
      outline: [-25, -25, 25, -25, 25, 25, -25, 25],
    },
    view: {
      up: direction(f.lat, f.lon),
      town: {visible: true},
      group: {visible: true},
      uniforms: {localEye: {value: new Vector3()}},
    },
    span: 900,
  };
  f.stream.pages.set('town', roof);
  f.contact.prepare(f);
  assert.ok(f.contact.check(f));
  assert.ok(f.contact.pending.hit.building);
});
test('Thoré manual flight uses the valley surface and holds while no mesh is available', () => {
  const f = new Leg(false);
  const page = {x: 0, z: 0};
  const field = {at: () => page, maximum: () => 360, level: () => 360, pages: new Map([[0, page]])};
  f.contact = worldContact(
    () => field,
    () => false,
  );
  f.sim.pos.y = 364;
  f.sim.vel.y = -16;
  f.advance(0.05, dive, field);
  assert.match(f.block, /Hold/);
  assert.equal(f.sim.pos.y, 364);
  page.view = {meshes: [{parent: {visible: true, parent: {}}}]};
  for (let i = 0; i < 30 && !f.contact.pending; i++) f.advance(1 / 30, dive, field);
  assert.equal(f.contact.pending.hit.point.y, 360);
});

import {weight} from '../../bench/demo-earth/flight/track.js';
import {REGION_CENTER} from '../../bench/demo-earth/navigation.js';
import {resumeJourney} from '../../bench/demo-earth/living/transfer.js';

test('Collioure keeps its practice scene while Fly World renders its own collision tiles', () => {
  const s = {up: REGION_CENTER, km: 0.3};
  assert.equal(weight(s), 1);
  s.plane = {stream: {}};
  assert.equal(weight(s), 0);
});
test('Takeoff leaves the local contact frame at the aircraft position, heading and airspeed', () => {
  const {f} = mapped(false, 355, 43.48, 2.54);
  f.contact.prepare(f);
  f.sim.pos.y = 356;
  assert.ok(f.contact.check(f));
  const {body, site} = f.contact.pending;
  const before = f.sim.pos.clone();
  body.pos.y += 42;
  body.pos.z -= 70;
  const after = site.basis.normal(body.pos.x, body.pos.z);
  f.contact.pending = null;
  recover(f);
  resumeJourney(f, body, site.basis);
  assert.ok(f.sim.pos.z < before.z - 69);
  assert.equal(f.sim.pos.y, 398);
  assert.ok(f.frame.normal(f.sim.pos.x, f.sim.pos.z).distanceTo(after) < 1e-8);
  assert.ok(Math.abs(f.heading) < 1e-6);
  assert.equal(f.sim.speed, body.speed);
});

const helicopter = {id: 'helicopter', turn: .89, speed: 57, climb: 14, response: 1.55, bank: .48, drift: .21};
function valley() {
  return mapped(false, 310, 43.4696, 2.58165, helicopter).f;
}
test('World helicopter holds station, takes lift input, turns, flies and resumes Auto across a rebase', () => {
  const f = valley();
  const run = (frames, input) => {
    for (let i = 0; i < frames; i++) f.advance(1 / 30, {...idle, ...input});
  };
  run(30);
  assert.equal(f.sim.speed, 0);
  f.rejoin();
  run(15, {throttle: 1});
  assert.equal(f.auto, false);
  assert.ok(f.sim.vel.y > 2);
  run(50, {x: 1});
  assert.ok(f.heading > 1.4 && f.bank > .4);
  run(150, {y: 1});
  assert.ok(f.sim.pos.x > 200);
  run(180);
  assert.ok(f.sim.speed < .01);
  f.rejoin();
  run(2100);
  assert.ok(f.shifts && f.sim.vel.x > 28 && f.distance > 2100);
  assert.ok(!f.contact.pending && !f.block);
});

test('World skids can land gently with the tablet descent button, then recover to a hover', () => {
  const f = valley();
  for (let i = 0; i < 600 && !f.contact.pending; i++) f.advance(1 / 30, {...idle, throttle: -1});
  const {hit, site, body} = f.contact.pending;
  assert.equal(hit.key, 'gear');
  const landing = makeLanding(body, site);
  landing.reset('helicopter');
  assert.ok(landing.accept(hit));
  f.contact.pending = null;
  recover(f);
  f.advance(.05, idle);
  assert.ok(f.sim.speed < .01 && f.sim.pos.y > 460);
});
