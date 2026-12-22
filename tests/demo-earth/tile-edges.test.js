import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drawnHeight} from '../../bench/demo-earth/france/display.js';
import {GRID, SIDE} from '../../bench/demo-earth/france/grid.js';

const rough = (i, j) => 300 * Math.abs(Math.sin(i * 0.9)) + 200 * Math.abs(Math.cos(j * 0.7));
const page = (z) => {
  const h = new Float32Array(SIDE * SIDE);
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) h[j * SIDE + i] = rough(i, j);
  return {z, dem: {h, valid: new Uint8Array(h.length).fill(1)}};
};
test('a finer tile rests on the triangles of the coarser one, not on its data', () => {
  for (const [z, n] of [
    [12, 32],
    [10, 64],
  ]) {
    const p = page(z),
      step = GRID / n;
    // Along the border between two children, a quarter of the way down.
    for (let k = 0; k < n; k++) {
      const a = rough(k * step, GRID / 4),
        b = rough((k + 1) * step, GRID / 4);
      for (const t of [0, 0.25, 0.5])
        assert.ok(Math.abs(drawnHeight(p, (k + t) / n, 0.25) - (a + (b - a) * t)) < 1e-3);
    }
    assert.ok(Math.abs(drawnHeight(p, 1, 1) - rough(GRID, GRID)) < 1e-3);
  }
});
