import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector2, Vector4} from 'three';
import {COLUMN_ZOOM} from '../../bench/demo-earth/weather/transmission.js';
import {lightSteps, sunColumns, useShafts} from '../../bench/demo-earth/weather/sun-columns.js';
import {ANCHOR, SPACING} from '../../bench/demo-earth/weather/mosaic.js';
import {vistas, positionView, cloudRun, alongSun, DURATION} from '../../bench/demo-earth/flight/atlantic.js';
import {nav, RADIUS, cameraFrame} from '../../bench/demo-earth/navigation.js';
import {skyAt} from '../../bench/demo-earth/sky.js';

test('Sunlight pass has a bounded tier cost and skips disabled, dark, remote and Flyby storm views', () => {
  assert.equal(lightSteps.length, 7);
  for (const count of lightSteps) assert.ok(Number.isInteger(count) && count > 0 && count <= 16);
  assert.equal(useShafts(true, 3, 0.55, -0.4, 0), true);
  assert.equal(useShafts(false, 3, 0.55, 0.4, 0), false);
  assert.equal(useShafts(true, 3, -0.05, 0.4, 0), false);
  assert.equal(useShafts(true, 3, 0.55, 0.4, 1), false);
  assert.equal(useShafts(true, 27, 0.55, 0.4, 0), false);
  assert.equal(useShafts(true, 3, 0.55, 0, 0), false);
});
test('Lighting views have daylight and look towards the sun', () => {
  const s = nav();
  for (const v of [vistas.morningLight, vistas.brightGaps, vistas.rayDeck, vistas.sunEdge]) {
    positionView(s, v);
    const {sun} = skyAt(Date.UTC(2020, 5, 21) + 3600000 * v[5], s.up, s.km);
    assert.ok(useShafts(true, s.km, s.up.dot(sun), s.up.z, 0));
    assert.ok(cameraFrame(s, 1.6).forward.dot(sun) > 0.55);
  }
});
test('The original Azores flight keeps its centre phase and the orbital comparison shares its bearing', () => {
  const s = nav();
  positionView(s, vistas.wideClouds);
  const original = s.up.clone(),
    heading = s.east.clone();
  for (const [i, c] of [s.up.x, s.up.y].entries()) {
    assert.ok(Math.abs(ANCHOR[i] - (2 * RADIUS * c) / (1 + s.up.z)) < 1e-8);
  }
  assert.ok(SPACING * 0.12 > 25);
  positionView(s, vistas.tileCheck);
  assert.ok(original.distanceTo(s.up) < 1e-9 && heading.distanceTo(s.east) < 1e-9);
  assert.equal(s.km, 1800);
  assert.equal(vistas.tileCheck[5], vistas.wideClouds[5]);
});

test('Sunrise reaches its marked gap, pauses, climbs and leaves the original route intact', () => {
  const s = nav(),
    run = cloudRun(s),
    reference = nav();
  positionView(reference, vistas.morningLight);
  run.start(alongSun);
  assert.ok(s.km > 16);
  run.advance(DURATION * 0.57);
  assert.ok(s.up.distanceTo(reference.up) < 1e-8);
  assert.equal(s.km, reference.km);
  run.toggle();
  run.advance(5);
  assert.equal(s.km, reference.km);
  run.toggle();
  run.advance(DURATION);
  assert.equal(run.active, false);
  assert.ok(s.km > 9);
  run.start();
  assert.equal(s.km, 20);
});


test('Flight detail shares one cached render and releases its half of the atlas above the hybrid layer', (t) => {
  const up = nav().up;
  const fields = {
    vertical: up, sun: up.clone(), heightKm: 1, clockSeconds: 0, weatherTime: new Vector4(),
    columnShift: new Vector2(), columnZoom: 1, regimeNear: new Vector4(), amount: .4,
    fly17: true, followColumn: false, unified22: true, grouped: true,
  };
  const u = Object.fromEntries(Object.entries(fields).map(([k, value]) => [k, {value}]));
  const grid = sunColumns(u, {});
  t.after(() => grid.dispose());
  let target = null;
  const frames = [];
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget: (next) => target = next,
    render() {
      assert.equal(target.texture, grid.texture);
      frames.push([target.width, target.height, u.columnZoom.value]);
    },
  };
  const draw = () => grid.draw(renderer, 0, 0, .01, 1);
  assert.equal(draw(), true);
  assert.equal(draw(), false);
  assert.deepEqual(frames, [[304, 152, COLUMN_ZOOM]]);
  u.fly17.value = false;
  u.heightKm.value = 18;
  assert.equal(draw(), true);
  assert.deepEqual(frames.at(-1), [152, 152, 1]);
  u.fly17.value = true;
  u.heightKm.value = 1;
  assert.equal(draw(), true);
  assert.deepEqual(frames.at(-1), frames[0]);
  assert.equal(target, null);
});
