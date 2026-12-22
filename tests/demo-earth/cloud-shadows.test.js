import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planet} from '../../bench/demo-earth/planet-shader.js';
import {puffPass} from '../../bench/demo-earth/weather/puffs.js';
import {bindSurfaceLight} from '../../bench/demo-earth/flight/surface-light.js';
import {alongShadows, DURATION, positionView, vistas} from '../../bench/demo-earth/flight/atlantic.js';
import {nav, RADIUS} from '../../bench/demo-earth/navigation.js';
import {skyAt} from '../../bench/demo-earth/sky.js';

test('Planet and both terrain trees share at most 16 fragment samplers', () => {
  const declarations = [...planet.matchAll(/uniform (?:highp )?sampler\w+ ([^;]+);/g)];
  const names = declarations.flatMap((m) => m[1].split(','));
  assert.ok(names.includes('gulf') && names.includes('weatherCube'));
  assert.ok(names.length <= 16);
});

test('Flight crosses the marked viewpoint and stays inside the daylight shadow pass', () => {
  const s = nav(),
    mark = nav();
  positionView(mark, vistas.shoreLight);
  alongShadows(s, 0);
  const from = s.up.clone();
  for (let i = 0; i <= 36; i++) {
    alongShadows(s, (DURATION * i) / 36);
    const {sun} = skyAt(Date.UTC(2020, 5, 21) + 3600000 * vistas.shoreLight[5], s.up, s.km);
    assert.ok(s.up.dot(sun) > 0.4 && s.km >= 9 && s.km <= 19);
    if (i === 18) assert.ok(mark.up.distanceTo(s.up) < 1e-8 && s.km === mark.km);
  }
  assert.ok(Math.abs(from.angleTo(s.up) * RADIUS - 26) < 1e-6);
});

test('Direct light toggles once on shared Flyby water, land and village materials', () => {
  const material = (fragmentShader) => ({fragmentShader, uniforms: {seaLight: {value: {}}}});
  const water = material('float daylight=visible*lit;');
  const land = material('vec3 illuminate(){float facing=max(0.,dot(n,light));}');
  const set = bindSurfaceLight({
    traverse(fn) {
      fn({material: [land, water]});
      fn({material: land});
    },
  });
  set(false);
  assert.equal(land.uniforms.cloudShadowFactor.value, 0);
  assert.equal(water.uniforms.cloudShadowFactor.value, 0);
  set(true);
  assert.equal(water.uniforms.cloudShadowFactor.value, 1);
  assert.equal(land.fragmentShader.match(/uniform float cloudShadowFactor/g).length, 1);
});

test('Light cache follows wind and gives the storm slot back on all exit paths', (t) => {
  const controls = {shadows: true, beams: false, puffs: true};
  const prior = globalThis.document;
  globalThis.document = {getElementById: (id) => ({checked: controls[id]})};
  t.after(() => {
    if (prior) globalThis.document = prior;
    else delete globalThis.document;
  });
  const s = nav();
  positionView(s, vistas.shoreLight);
  s.weatherUTC = 0;
  const region = {};
  const u = {};
  for (const [key, value] of Object.entries({
    cloudAmount: 1,
    decks: {x: 1},
    vertical: s.up,
    sun: s.up.clone(),
    grouped: true,
    stormOn: 0,
    clockSeconds: 0,
    weatherTime: {w: 0},
    gulf: region,
  }))
    u[key] = {value};
  const pass = puffPass(u, {atlas: {vector: () => [0, 0]}, field: {region}, volume: {uniforms: {}}});
  t.after(() => pass.dispose());
  let target = null,
    draws = 0;
  const renderer = {getRenderTarget: () => target, setRenderTarget: (t) => (target = t), render: () => draws++};
  function draw() {
    pass.draw(renderer, s, 640, 400, 0);
    assert.equal(target, null);
  }
  draw();
  const map = u.gulf.value;
  assert.notEqual(map, region);
  assert.ok(u.projected.value && !u.shaftsOn.value);
  draw();
  assert.equal(draws, 3);
  u.clockSeconds.value = 1;
  draw();
  assert.equal(draws, 5);
  controls.shadows = false;
  controls.beams = true;
  draw();
  assert.ok(u.shaftsOn.value && !u.castShadows.value);
  assert.equal(u.gulf.value, map);
  for (const [key, value] of [
    ['stormOn', 1],
    ['cloudAmount', 0],
    ['sun', s.up.clone().negate()],
    ['decks', {x: 0}],
  ]) {
    const old = u[key].value;
    u[key].value = value;
    draw();
    assert.equal(u.gulf.value, region);
    assert.ok(!u.projected.value && !u.shaftsOn.value);
    u[key].value = old;
    draw();
    assert.equal(u.gulf.value, map);
  }
  controls.beams = false;
  draw();
  assert.equal(u.gulf.value, region);
});
