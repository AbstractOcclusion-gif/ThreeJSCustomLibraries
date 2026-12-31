import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {OceanClipmap} from '../../src/water/ocean/clipmap.js';

test('each level of the sea is cut out where the finer one lies, on its own lattice and outside its hole', () => {
  for (const gridResolution of [40, 56, 64]) {
    const material = {uniforms: {uMorphStart: {}, uMorphScale: {}, uFinerLevel: {value: new Vector3()}}};
    const clipmap = new OceanClipmap({add() {}, remove() {}}, material, {gridResolution, finestCellMeters: 0.72, outerRadiusMeters: 25000});
    for (const [x, z] of [[0, 0], [0.8, -13.1], [1234.56, 987.65]]) {
      clipmap.update({x, z});
      clipmap.levels.forEach((level, i) => {
        level.mesh.onBeforeRender();
        const cut = material.uniforms.uFinerLevel.value,
          finer = clipmap.levels[i - 1];
        if (!finer) return assert.equal(cut.z, 0);
        const half = (gridResolution / 2) * finer.cellSize;
        assert.ok(cut.z < half && cut.z > half - finer.cellSize);
        for (const axis of ['x', 'z']) {
          const edge = (finer.mesh.position[axis] + half - level.mesh.position[axis]) / level.cellSize;
          assert.ok(Math.abs(edge - Math.round(edge)) < 1e-6, 'on its lattice');
          const apart = Math.abs(finer.mesh.position[axis] - level.mesh.position[axis]);
          assert.ok(clipmap.holeHalfCells * level.cellSize + apart <= cut.z, 'no gap at its hole');
        }
      });
    }
  }
});
