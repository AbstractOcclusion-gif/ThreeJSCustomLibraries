import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createShower, track, shelfDistance} from '../../bench/demo-flyby/shower.js';
import {sites} from '../../bench/demo-flyby/buildings.js';
import {flightBudget} from '../../bench/demo-flyby/performance.js';

const pad = {...sites[0], y: 40};
const peak = track.duration / 2;
test('The shower crosses Rooftop 01, with outflow ahead of the visible rain', () => {
  const field = createShower(pad);
  const local = {};
  field.place(peak - 15);
  assert.equal(field.sample(pad, local), local);
  assert.ok(local.gust > 7);
  assert.equal(local.rain, 0);
  field.place(peak);
  assert.equal(field.sample(pad, local).rain, 1);
  assert.equal(local.shade, 1);
  assert.ok(shelfDistance(field.cell, pad.x, pad.z, 815, 0.5) > 100);
  assert.equal(field.sample({...pad, x: pad.x + track.radius * 2}, local).shade, 0);
  assert.equal(local.rain, 0);
  assert.equal(field.sample({...pad, y: 1200}, local).rain, 0);
  assert.equal(local.gust, 0);
  field.place(peak + 19);
  assert.equal(field.sample(pad, local).rain, 0);
  assert.equal(local.gust, 0);
});
test('Before freezes the track, removing all local effects. After resumes in place', () => {
  const field = createShower(pad);
  field.place(peak - 6);
  const cell = field.cell.clone(),
    before = field.sample(pad, {});
  field.advance(10, false);
  assert.deepEqual(field.sample(pad, {}), {rain: 0, shade: 0, gust: 0});
  assert.equal(field.time, peak - 6);
  field.advance(0, true);
  assert.deepEqual(field.cell, cell);
  assert.deepEqual(field.sample(pad, {}), before);
  field.advance(track.duration, true);
  assert.deepEqual(field.cell, cell);
});
test('Track endpoints fade completely even at the moving centre, independent of flight rate', () => {
  const f = createShower(pad);
  for (const t of [0, track.duration]) {
    f.place(t);
    assert.equal(f.cell.w, 0);
  }
  for (const rate of [30, 60]) {
    f.place(0);
    for (let i = 0; i < peak * rate; i++) f.advance(1 / rate, true);
    assert.ok(Math.abs(f.cell.x - pad.x) < 1e-6);
    assert.ok(Math.abs(f.cell.y - pad.z) < 1e-6);
  }
  assert.equal(flightBudget().limited, true);
});
