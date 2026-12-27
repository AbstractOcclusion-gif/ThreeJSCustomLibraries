import test from 'node:test';
import assert from 'node:assert/strict';
import {BackSide, FrontSide, PerspectiveCamera, Vector3} from 'three';
import {createPlasma, createPlasmaArcs, PLASMA_ARC_DEFAULTS, PLASMA_ARC_FIELDS, PLASMA_DEFAULTS, PLASMA_FIELDS} from '../../src/plasma/index.js';

test('every setting has a field, and its default is inside it', () => {
  assert.deepEqual(Object.keys(PLASMA_DEFAULTS).sort(), Object.keys(PLASMA_FIELDS).sort());
  assert.deepEqual(Object.keys(PLASMA_ARC_DEFAULTS).sort(), Object.keys(PLASMA_ARC_FIELDS).sort());
  createPlasma(PLASMA_DEFAULTS).dispose();
  assert.throws(() => createPlasma({height: 5}), /height/);
});
test('the glow is drawn from the outside, and still from the inside', () => {
  const plasma = createPlasma({radius: 2}), camera = new PerspectiveCamera();
  camera.position.z = 8;
  camera.updateMatrixWorld();
  plasma.update(.1, camera);
  assert.equal(plasma.mesh.material.side, FrontSide);
  assert.equal(plasma.mesh.material.uniforms.uEye.value.z, 4);
  camera.position.z = 2.5;
  camera.updateMatrixWorld();
  plasma.update(.1, camera);
  assert.equal(plasma.mesh.material.side, BackSide);
  plasma.dispose();
});
test('an arc joins its two ends, lives its time and makes room for the next', () => {
  const arcs = createPlasmaArcs({capacity: 2}), start = new Vector3(1, 2, 3), end = new Vector3(-4, 2, 1);
  arcs.strike(start, end, .3);
  const at = arcs.mesh.geometry.getAttribute('position'), last = 17 * 2;
  assert.ok(new Vector3().fromBufferAttribute(at, 0).distanceTo(start) < 1e-5);
  assert.ok(new Vector3().fromBufferAttribute(at, last).distanceTo(end) < 1e-5);
  arcs.strike(start, end, .3);
  arcs.strike(start, end, .3);
  assert.equal(arcs.active, 2);
  arcs.update(.4);
  assert.equal(arcs.active, 0);
  assert.equal(arcs.mesh.visible, false);
  arcs.dispose();
});
