import test from 'node:test';
import assert from 'node:assert/strict';
import {envelope} from '../../bench/demo-earth/france/flight.js';
import {id, ll, SIDE} from '../../bench/demo-earth/france/grid.js';
test('one lookup per safety page even at the date line, missing terrain stays unknown', () => {
  const data = new Map(), seen = new Set();
  const stream = {pages: {get(key) {
    assert.ok(!seen.has(key));
    seen.add(key);
    return data.get(key);
  }}};
  const point = ll(65536, 32768);
  for (const x of [65535,0]) for (const y of [32767,32768]) {
    const h = new Float32Array(SIDE ** 2).fill(x ? 20 : 100);
    data.set(id(16,x,y), {dem: {h, valid: new Uint8Array(h.length).fill(1)}});
  }
  assert.equal(envelope(stream, ...point, 60), 196);
  seen.clear();
  data.set(id(15,0,16384), {map: {box: new Float32Array(1024).fill(250)}});
  assert.equal(envelope(stream, ...point, 60), 292);
  seen.clear();
  data.delete(id(16,0,32768));
  assert.equal(envelope(stream, ...point, 60), Infinity);
});
