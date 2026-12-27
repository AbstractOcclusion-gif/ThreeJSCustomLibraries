import test from 'node:test';
import assert from 'node:assert/strict';
import {BackSide, FrontSide, PerspectiveCamera, Vector3} from 'three';
import {createPlasma, createPlasmaArcs, createPlasmaCurrent, createPlasmaSparks, PLASMA_ARC_DEFAULTS, PLASMA_ARC_FIELDS, PLASMA_DEFAULTS, PLASMA_FIELDS} from '../../src/plasma/index.js';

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
  const at = arcs.mesh.geometry.getAttribute('position'), last = 32 * 2;
  assert.ok(new Vector3().fromBufferAttribute(at, 0).distanceTo(start) < 1e-5);
  assert.ok(new Vector3().fromBufferAttribute(at, last).distanceTo(end) < 1e-5);
  arcs.strike(start, end, .3);
  arcs.strike(start, end, .3);
  assert.equal(arcs.active, 2);
  arcs.update(.4);
  assert.equal(arcs.active, 0);
  assert.equal(arcs.mesh.visible, false);
  assert.equal(arcs.mesh.geometry.drawRange.count, 0);
  arcs.dispose();
});

test('a held arc follows its ends, keeps out of the ball it lands on and is not pushed out by others', () => {
  const arcs = createPlasmaArcs({capacity: 3}), start = new Vector3(0, 3, 0), arc = arcs.strike(start, new Vector3(0, 1, 0), 5, {held: true, surface: 1}), at = arcs.mesh.geometry.getAttribute('position'), p = new Vector3();
  for (let i = 0; i < 5; i++) arcs.strike(new Vector3(9, 0, 0), new Vector3(9, 5, 0), 1);
  for (let i = 0; i < 40; i++) {
    arc.end.applyAxisAngle(new Vector3(0, 0, 1), .02);
    arcs.update(.05);
    for (let v = 0; v < at.count / 3; v++) assert.ok(p.fromBufferAttribute(at, v).length() > .999, `${p.length()}`);
  }
  assert.ok(arc.left > 2 && p.fromBufferAttribute(at, 32 * 2).distanceTo(arc.end) < 1e-5);
  assert.ok(at.array.every(Number.isFinite));
  // Its forks land too: the last point of each of the four that show lies on the ball.
  const forks = 33 * 2;
  for (let b = 0; b < 4; b++) assert.ok(Math.abs(p.fromBufferAttribute(at, (forks + b * 25 + 24) * 2).length() - 1) < 1e-5);
  arcs.dispose();
});
test('sparks live their time, and a current needs a line', () => {
  const sparks = createPlasmaSparks({capacity: 8, floor: 1});
  assert.equal(sparks.mesh.visible, false);
  sparks.burst(new Vector3(0, 1, 0), new Vector3(0, 1, 0), {count: 20, seconds: 1});
  assert.ok(sparks.mesh.visible && sparks.mesh.geometry.getAttribute('born').array.every(Number.isFinite));
  sparks.update(1.1);
  assert.equal(sparks.mesh.visible, false);
  assert.throws(() => sparks.burst(new Vector3(), new Vector3(), {seconds: 0}), /seconds/);
  assert.throws(() => createPlasmaCurrent({lines: []}), /lines/);
  assert.equal(createPlasmaCurrent({lines: [{a: new Vector3(), b: new Vector3(1, 0, 0), radius: .1}]}).mesh.geometry.instanceCount, 5);
  sparks.dispose();
});
