import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Scene, Vector2} from 'three';
import {Leg, length} from '../../bench/demo-earth/aviation/leg.js';
import {puffPass} from '../../bench/demo-earth/weather/puffs.js';
import {nav} from '../../bench/demo-earth/navigation.js';

const neutral = {x: 0, y: 0, throttle: 0};
const clear = {maximum: () => 0};

test('The Cessna follows the eastbound valley through the final bend at variable frame rates', () => {
  assert.ok(length > 17500 && length < 17600);
  for (const [speed, dt] of [
    [56, 1 / 30],
    [45, 0.09],
    [68, 1 / 60],
  ]) {
    const f = new Leg();
    f.aim = speed;
    let cross = 0;
    for (let i = 0; i < 25000 && !f.arrived; i++) {
      f.advance(dt, neutral, clear);
      cross = Math.max(cross, Math.abs(f.cross));
      assert.ok(!f.sim.stall && Math.abs(f.bank) < 0.65);
    }
    assert.ok(f.arrived && cross < 65);
    assert.ok(Math.abs(f.time - length / speed) < 4);
    const end = f.sim.pos.clone();
    f.advance(dt, {...neutral, x: 1}, clear);
    assert.deepEqual(end, f.sim.pos);
  }
});

test('Takeover, throttle, survey hold, terrain margin and recovery', () => {
  const f = new Leg(false);
  assert.ok(f.remaining < 2800);
  const start = f.sim.pos.clone();
  for (let i = 0; i < 60; i++) f.advance(1 / 30, {x: 1, y: 1, throttle: 1}, clear);
  assert.ok(!f.auto && f.bank > 0.5 && f.sim.pos.y > start.y && f.aim === 68);
  const hold = f.sim.pos.clone();
  f.advance(0.2, neutral, {maximum: () => Infinity});
  assert.equal(f.block, 'Coverage');
  assert.deepEqual(f.sim.pos, hold);
  f.rejoin();
  assert.ok(f.auto && !f.block && Math.abs(f.cross) < 1);
  f.advance(0.04, neutral, {maximum: () => 540});
  assert.ok(f.sim.pos.y >= 570 && f.block === 'Terrain');
});

test('Valley cloud history tracks a moving eye and rejects jumps, lens changes and turns', (t) => {
  const old = globalThis.document;
  let terrainAware = false;
  globalThis.document = {
    getElementById: (id) => ({checked: id === 'puffs' || (id === 'depth21' && terrainAware)}),
  };
  t.after(() => {
    if (old) globalThis.document = old;
    else delete globalThis.document;
  });
  const s = nav();
  s.km = 0.41;
  s.weatherUTC = 0;
  s.homeWeather = 1;
  const u = {};
  for (const [k, value] of Object.entries({
    cloudAmount: 1,
    decks: {x: 1},
    sun: s.up.clone(),
    grouped: true,
    stormOn: 0,
    vertical: s.up,
    clockSeconds: 0,
    gulf: {},
    cloudLift: 0,
    homeCover: 0.56,
    forward: s.north.clone(),
    right: s.east.clone(),
    topDir: s.up.clone(),
    lens: new Vector2(0.88, 0.52),
  }))
    u[k] = {value};
  const pass = puffPass(u, {atlas: {vector: () => [0, 0]}, field: {region: {}}, volume: {uniforms: {}}});
  t.after(() => pass.dispose());
  const world = new Scene();
  const r = {
    getClearAlpha: () => 1,
    getClearColor() {},
    setClearColor() {},
    getRenderTarget: () => null,
    setRenderTarget() {},
    render(scene) {
      if (scene === world) return;
      assert.equal(scene.children[0].material.uniforms.sequence.value, 0);
    },
  };
  function step() {
    s.up.addScaledVector(s.east, 0.00000035).normalize();
    u.clockSeconds.value += 0.16;
    pass.draw(r, s, 640, 400, 0, world);
    return s.cloudHistory;
  }
  assert.deepEqual([step(), step(), step(), step(), step()], [0, 0.5, 2 / 3, 0.75, 0.8]);
  s.km += 0.3;
  assert.equal(step(), 0);
  assert.equal(step(), 0.5);
  u.lens.value.y = 0.8;
  assert.equal(step(), 0);
  u.forward.value.negate();
  assert.equal(step(), 0);
  s.homeWeather = 2;
  assert.equal(step(), 0);
  s.weatherUTC = 3600000;
  assert.equal(step(), 0);
  // Neither enabling terrain depth nor reaching cruise should introduce
  // a per-frame noise phase while the camera history accumulates.
  terrainAware = true;
  for (const km of [0.41, 16]) {
    s.km = km;
    assert.deepEqual([step(), step(), step(), step(), step()], [0, 0.5, 2 / 3, 0.75, 0.8]);
    assert.equal(u.clipWeather.value, true);
  }
  terrainAware = false;
  assert.equal(step(), 0);
  assert.equal(u.clipWeather.value, false);
});
