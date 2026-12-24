import test from 'node:test';
import assert from 'node:assert/strict';
import {Quaternion, Vector3} from 'three';
import {Leg} from '../../bench/demo-earth/aviation/leg.js';
import {setView} from '../../bench/demo-earth/aviation/aircraft.js';
import {Journey} from '../../bench/demo-earth/france/flight.js';
import {itinerary} from '../../bench/demo-earth/france/routes.js';
import {nav} from '../../bench/demo-earth/navigation.js';
import {createChase, updateChase} from '../../bench/demo-earth/aviation/chase.js';
const neutral = {x: 0, y: 0, throttle: 0};
const stream = {update() {}, sample: () => null};
function aircraft(jet) {
  const f = new Journey({...itinerary(), jet, jetSpeed: 500}, stream);
  f.freeFlight = f.high = true;
  f.auto = false;
  return f;
}
function fly(f, seconds, x = 0, y = 0, hz = 30) {
  for (let i = 0; i < Math.round(hz * seconds); i++) f.advance(1 / hz, {x, y, throttle: 0});
}
test('Valley trim is fixed and roll momentum persists after release', () => {
  const f = new Leg(false);
  f.freeFlight = true;
  f.auto = false;
  const start = f.sim.pos.y;
  for (let i = 0; i < 120; i++) f.step({...neutral, x: 0.4});
  assert.ok(Math.abs(f.bank - 0.43) < 0.02);
  const trim = f.neutralPitch;
  for (let i = 0; i < 120; i++) f.step(neutral);
  assert.ok(Math.abs(f.bank - 0.597) < 0.02);
  assert.ok(Math.abs(f.sim.pos.y - start) < 2);
  assert.equal(f.neutralPitch, trim);
  for (const y of [-1, 1]) {
    f.step({...neutral, y});
    assert.equal(f.controls.pitch, y);
  }
});
for (const jet of [false, true]) {
  const model = jet ? 'F-14' : 'Cessna';
  test(model + ' holds bank until assistance is restored', () => {
    const f = aircraft(jet);
    fly(f, 0.6, 0.42);
    fly(f, 0.6);
    assert.ok(f.bank > 0.16);
    const position = f.sim.pos.clone();
    f.freeFlight = false;
    f.advance(1 / 30, neutral);
    assert.ok(position.distanceTo(f.sim.pos) <= f.sim.speed / 30 + 0.1);
    assert.equal(f.lever, null);
    fly(f, 2);
    assert.ok(Math.abs(f.bank) < 0.08);
    f.freeFlight = true;
    f.rejoin();
    fly(f, 0.5);
    assert.ok(f.auto && f.lever == null);
  });
  test(model + ' responds consistently at 30 and 60 Hz with independent throttle', () => {
    const a = aircraft(jet),
      b = aircraft(jet);
    fly(a, 1, 0.52, 0.24, 30);
    fly(b, 1, 0.52, 0.24, 60);
    assert.ok(a.sim.q.angleTo(b.sim.q) < 1e-6);
    assert.ok(a.sim.pos.distanceTo(b.sim.pos) < 1e-6);
    const power = a.lever;
    a.advance(0.1, {...neutral, throttle: -1});
    assert.ok(a.lever < power);
    a.advance(0.1, {...neutral, throttle: 1});
    assert.ok(Math.abs(a.lever - power) < 1e-6);
  });
}
test('Tomcat retains proportional authority across assisted threshold', () => {
  let prev = 0;
  for (const x of [0.48, 0.55, 0.6, 0.65, 0.68, 0.8, 1]) {
    const f = aircraft(true);
    fly(f, 1, x);
    assert.ok(f.bank > prev && Math.abs(f.bank / x - 2.021) < 0.01);
    prev = f.bank;
  }
});
function viewport(t) {
  globalThis.innerWidth = 950;
  globalThis.innerHeight = 575;
  t.after(() => {
    delete globalThis.innerWidth;
    delete globalThis.innerHeight;
  });
}
test('Loop keeps camera continuous through origin shifts', (t) => {
  viewport(t);
  const f = aircraft(true),
    state = nav(),
    last = new Quaternion(),
    up = new Vector3();
  let inverted = false,
    upright = false;
  for (let i = 0; i < 790; i++) {
    f.advance(1 / 30, {...neutral, y: i < 90 ? 0 : 1});
    setView(state, f, 1 / 30);
    if (i) assert.ok(last.angleTo(f.rotation) < 0.08);
    assert.ok(Number.isFinite(state.tilt + state.roll));
    last.copy(f.rotation);
    up.set(0, 1, 0).applyQuaternion(f.sim.q);
    if (up.y < -0.98) inverted = true;
    if (inverted && up.y > 0.98) {
      upright = true;
      break;
    }
  }
  assert.ok(inverted && upright && f.shifts > 0 && f.chase.blur > 0.1);
  f.cabin = true;
  setView(state, f, 0);
  assert.equal(f.fov, 76);
  assert.equal(f.chase.blur, 0);
});
test('South-facing takeover starts upright', (t) => {
  viewport(t);
  const f = aircraft(false);
  f.sim.q
    .setFromAxisAngle(new Vector3(0, 1, 0), Math.PI)
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.045));
  f.started = true;
  setView(nav(), f, 1 / 30);
  assert.ok(f.flybyRig.vertical.y > 0.99 && f.offset.y > 0);
});
test('Paused exterior comparison visibly changes projected width for both planes', () => {
  for (const [kind, speed, width] of [
    ['jet', 150, 0.85],
    ['jet', 500, 0.7],
    ['cessna', 56, 0.78],
  ]) {
    const v = new Vector3(0, 0, -speed),
      lens = createChase();
    const change = (mode, strength = 0.7) => updateChase(lens, kind, v, 0, true, 52, {mode, strength}, true);
    change('speed');
    const zoom = Math.tan((26 * Math.PI) / 180) / Math.tan((lens.fov * Math.PI) / 360);
    assert.ok(zoom > 1 && zoom / lens.scale < width && lens.blur > 0.3);
    const scale = lens.scale;
    change('chase');
    assert.equal(lens.blur, 0);
    assert.equal(lens.scale, scale);
    change('speed', 0);
    assert.equal(lens.blur, 0);
    change('classic');
    assert.equal(lens.scale, 1);
  }
});
