import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene, Mesh, Color, ShaderMaterial, PlaneGeometry} from 'three';
import {horizonDemand} from '../../bench/demo-earth/france/horizon.js';
import {Journey} from '../../bench/demo-earth/france/flight.js';
import {itinerary} from '../../bench/demo-earth/france/routes.js';
import {heights, SIDE, xy, id} from '../../bench/demo-earth/france/grid.js';
import {occlusionPass} from '../../bench/demo-earth/weather/occlusion.js';
import {limits} from '../../bench/demo-earth/aviation/jet.js';

test('Two bounded horizon levels wrap at the date line and never request an invalid tile', () => {
  for (const [lat, lon] of [
    [43.4696, 2.58165],
    [84, 179.9999],
    [-84, -179.9999],
    [0, 179.98],
  ]) {
    const rows = horizonDemand(lat, lon, 0, 0, 0, 150, 16000);
    assert.equal(new Set(rows.map(({t, k}) => t.key + k)).size, 36);
    for (const {t, cost, k, kinds} of rows) {
      assert.ok(t.z === 10 || t.z === 8);
      assert.ok(t.x >= 0 && t.x < 2 ** t.z && t.y >= 0 && t.y < 2 ** t.z);
      // After the elevation under the aircraft, which costs nothing.
      assert.ok(cost > 0.5);
      assert.equal(kinds[0], k === 'dem' ? 'terrarium' : 'eox');
    }
    for (const z of [8, 10]) {
      const [x, y] = xy(lat, lon, z).map(Math.floor);
      assert.ok(rows.some(({t}) => t.key === id(z, x, y)));
    }
  }
});
test('Window follows view and speed without throwing away the opposite side of a turn', () => {
  const rank = (angle, speed, alt) =>
    horizonDemand(43.47, 2.58, angle, 0, 0, speed, alt).filter((r) => r.k === 'dem' && r.t.z === 10);
  const a = rank(0, 480, 16000),
    b = rank(Math.PI, 480, 16000);
  assert.deepEqual(new Set(a.map((r) => r.t.key)), new Set(b.map((r) => r.t.key)));
  assert.ok(a[0].t.lat > b[0].t.lat);
  assert.ok(a[0].cost < rank(0, 80, 400)[0].cost);
  const width = 3 * a[0].t.span;
  assert.ok(width > 80000 && width < 90000);
});
test('F-14 can cruise above 6500 m, then resume guarded descent and terrain following', () => {
  const dem = heights(new Float32Array(SIDE * SIDE).fill(450).buffer);
  const p = {dem, origins: {dem: 'test'}};
  let ready = false;
  const stream = {
    pages: {get: () => (ready ? p : null)},
    update() {},
    sample: () => (ready ? {p, h: 450, z: 12} : null),
  };
  const f = new Journey({...itinerary(), agl: 260, jet: true, jetSpeed: 150}, stream);
  const tick = () => f.advance(0.09, {x: 0, y: 0, throttle: 0});
  f.toggleCruise();
  for (let i = 0; i < 200; i++) tick();
  assert.ok(f.distance > 2400);
  assert.equal(f.sim.pos.y, limits.cruise);
  f.toggleCruise();
  tick();
  assert.match(f.block, /hold/i);
  ready = true;
  for (let i = 0; i < 3100; i++) tick();
  assert.ok(Math.abs(f.sim.pos.y - 710) < 2);
  assert.equal(f.forced, 0);
  const cessna = new Journey({...itinerary(), agl: 260, jet: false}, stream);
  cessna.toggleCruise();
  assert.ok(!cessna.cruise);
});
test('Depth pass reuses vertex transforms and restores scene even when the renderer throws', () => {
  const scene = new Scene(),
    pass = occlusionPass(),
    geom = new PlaneGeometry();
  const mat = new ShaderMaterial({
    vertexShader: 'varying vec3 relativePosition;',
    uniforms: {fade: {value: 0.3}},
  });
  const sky = new Mesh(geom, new ShaderMaterial({depthWrite: false}));
  const mountain = new Mesh(geom, mat);
  scene.add(sky, mountain);
  let current = 'canvas',
    alpha = 0.4;
  const color = new Color(0.2, 0.3, 0.5),
    initial = color.clone();
  const renderer = {
    getRenderTarget: () => current,
    setRenderTarget: (t) => (current = t),
    getClearAlpha: () => alpha,
    getClearColor: (v) => v.copy(color),
    setClearColor: (c, a) => {
      alpha = a;
      color.set(c);
    },
    render() {
      assert.ok(!sky.visible);
      assert.notEqual(mountain.material, mat);
      assert.equal(mountain.material.uniforms, mat.uniforms);
      assert.equal(mountain.material.vertexShader, mat.vertexShader);
      assert.equal(current.width, 64);
      throw new Error('test interruption');
    },
  };
  assert.throws(() => pass.draw(renderer, scene, {}, 64, 36), /test interruption/);
  assert.equal(current, 'canvas');
  assert.equal(alpha, 0.4);
  assert.ok(color.equals(initial) && sky.visible);
  assert.equal(mountain.material, mat);
  mat.dispose();
  sky.material.dispose();
  geom.dispose();
  pass.dispose();
});
