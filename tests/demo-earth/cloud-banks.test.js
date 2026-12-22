import test from 'node:test';
import assert from 'node:assert/strict';
import {makeBanks, BANK_LAYER} from '../../bench/demo-earth/weather/banks.js';
import {vistas, positionView} from '../../bench/demo-earth/flight/atlantic.js';
import {nav} from '../../bench/demo-earth/navigation.js';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';

const size = 193;
const atlas = makeBanks(size);
const at = (x, y, c) => atlas[4 * (y * size + x) + c];

test('The flight and orbit share one reproducible layer after the archived data', () => {
  const bytes = gunzipSync(readFileSync('bench/demo-earth/maps/june.gz'));
  assert.equal(atlas.byteLength, size * size * 4);
  assert.equal(bytes.byteLength, BANK_LAYER * atlas.byteLength);
  assert.deepEqual(makeBanks(size), atlas);
  assert.notDeepEqual(makeBanks(size, 42), atlas);
});
test('Both bank fields leave gaps and concentrate crowns inside parent footprints', () => {
  for (const c of [0, 2]) {
    let inside = 0,
      dry = 0,
      wet = 0;
    for (let i = c; i < atlas.length; i += 4) {
      const high = atlas[i + 1] > 96;
      if (atlas[i] > 64) {
        inside++;
        if (high) wet++;
      } else if (high) dry++;
    }
    const total = size * size;
    assert.ok(inside / total > 0.25 && inside / total < 0.7);
    assert.ok(wet / inside > (2 * dry) / (total - inside));
  }
});
test('Bank atlas wrap has comparable gradients to the interior in all four channels', () => {
  for (let c = 0; c < 4; c++) {
    let seam = 0,
      interior = 0;
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        const a = at(i, j, c);
        if (i === size - 1) seam += Math.abs(a - at(0, j, c));
        else interior += Math.abs(a - at(i + 1, j, c));
        if (j === size - 1) seam += Math.abs(a - at(i, 0, c));
        else interior += Math.abs(a - at(i, j + 1, c));
      }
    const relative = (seam * (size - 1)) / interior;
    assert.ok(relative > 0.65 && relative < 1.4);
  }
});
test('Three bank viewpoints share the same location, heading and UTC', () => {
  const s = nav();
  positionView(s, vistas.bankOrbit);
  const east = s.east.clone(),
    up = s.up.clone();
  for (const v of [vistas.wideClouds, vistas.bankLook]) {
    positionView(s, v);
    assert.ok(east.distanceTo(s.east) < 1e-10 && up.distanceTo(s.up) < 1e-10);
    assert.equal(v[5], vistas.bankOrbit[5]);
  }
});
