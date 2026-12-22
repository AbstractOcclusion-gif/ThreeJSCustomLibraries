import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector2} from 'three';
import {nav, direction, RADIUS} from '../../bench/demo-earth/navigation.js';
import {flybyPass} from '../../bench/demo-earth/flight/atlantic.js';
import {flybyFrame, localCut, localLimit, localShare} from '../../bench/demo-earth/weather/flyby-field.js';
import {flybyBridge} from '../../bench/demo-earth/weather/flyby-bridge.js';
import {convergence} from '../../bench/demo-earth/weather/near-flight.js';

test('Calibration, pass and metre coordinates agree with the ranked Flyby field', () => {
  assert.deepEqual([0, 0.17, 0.4, 0.69, 0.95, 1].map(localCut), [434, 138.47, -5.41, -149.43, -322.59, -562]);
  assert.equal(localLimit, 14.724);
  const flight = nav(),
    frame = flybyFrame(),
    wind = [7, -3];
  flybyPass(flight, 6);
  assert.equal(flight.km, 2);
  assert.equal(flight.flybyPass, true);
  assert.equal(frame.move(flight.up, 6, wind, 1), true);
  assert.ok(Math.abs(frame.centre.y - 2100) < 0.01);
  assert.deepEqual(frame.wind.toArray(), [42, 18]);
  const fixed = frame.centre.clone();
  flight.east.negate();
  assert.equal(frame.move(flight.up, 6, wind, 1), false);
  assert.deepEqual(frame.centre, fixed);
  flybyPass(flight, 7);
  frame.move(flight.up, 7, wind, 1);
  assert.ok(Math.abs(frame.centre.y - 1940) < 0.01);
  assert.deepEqual(frame.wind.toArray(), [49, 21]);
  flybyPass(flight, 6);
  assert.equal(frame.move(flight.up, 6, wind, 2), true);
  assert.deepEqual(frame.centre, fixed);
});

test('Local chart survives the dateline and poles, and resets on jumps', () => {
  const frame = flybyFrame(),
    wind = [0, 0];
  frame.move(direction(0, 179.999), 0, wind, 1);
  const x = frame.centre.x;
  assert.equal(frame.move(direction(0, -179.999), 1, wind, 1), false);
  assert.ok(Math.abs(frame.centre.x - x - (RADIUS * 1000 * Math.PI) / 90000) < 0.001);
  assert.equal(frame.move(direction(89.999, 0), 2, wind, 1), true);
  assert.equal(frame.move(direction(89.999, 180), 3, wind, 1), false);
  assert.ok(Math.abs(frame.south.length() - 1) < 1e-8);
  assert.ok(Math.abs(frame.south.dot(frame.east)) < 1e-8);
});

test('Native pass transports the sun, packs both layers and rejects incompatible history', () => {
  const flight = nav();
  flybyPass(flight, 6);
  const entries = {
    clockSeconds: 6,
    cloudLift: 0,
    homeCover: -1,
    sun: flight.up,
    forward: flight.north,
    right: flight.east,
    vertical: flight.up,
    topDir: flight.up,
    lens: new Vector2(0.8, 0.5),
  };
  const u = Object.fromEntries(Object.entries(entries).map(([k, value]) => [k, {value}]));
  const bridge = flybyBridge(
    u,
    {
      volume: {maxDistance: 11900, budget: {tier: {steps: 34}}},
      flyby: {shader: 'void main(){}'},
      atlas: {vector: () => [0, 0]},
    },
    '',
  );
  const kept = [],
    shifts = [];
  let target;
  const renderer = {
    getDrawingBufferSize: (s) => s.set(400, 200),
    setRenderTarget: (t) => {
      target = t;
    },
    render(scene) {
      const uniforms = scene.children[0].material.uniforms;
      if (uniforms.kept) kept.push(uniforms.kept.value);
      if (uniforms.flightSteps) {
        assert.equal(uniforms.flightSteps.value, 34);
        shifts.push(uniforms.ditherShift.value);
        assert.equal(uniforms.cut.value, -5.41);
        assert.ok(Math.abs(uniforms.sunDirection.value.y - 1) < 1e-6);
      }
    },
  };
  const draw = (valid) => {
    bridge.prepare(flight, true, localShare[0]);
    bridge.draw(renderer, {}, {width: 136, height: 68, texture: {}}, valid);
    assert.equal(target.width, 408);
    assert.equal(target.height, 68);
  };
  draw(false);
  draw(true);
  draw(false);
  bridge.prepare(flight, false);
  assert.equal(u.fly17.value, false);
  draw(true);
  assert.deepEqual(kept, [0, convergence.history, 0, 0]);
  assert.equal(new Set(shifts).size, shifts.length, 'Each frame needs its own dither phase');
  bridge.dispose();
});
