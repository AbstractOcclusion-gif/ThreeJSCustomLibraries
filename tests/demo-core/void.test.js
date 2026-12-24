import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {ANCHORS, CRATERS, createNearest, createStrands, EDGES, HULL, pullAt} from '../../bench/demo-core/layout.js';
import {createRingCoil, createTowerPower, TOWER_SPARK} from '../../bench/demo-core/power-parts.js';
import {createBeams, createSkeleton, KIND, METRE} from '../../bench/demo-core/skeleton.js';

const skeleton = createSkeleton(), {beams, ranges} = createBeams(skeleton), strands = createStrands();
test('twelve anchors, thirty ribs, every beam inside the hull and outside the metal', () => {
  assert.equal(ANCHORS.length, 12);
  assert.equal(EDGES.length, 30);
  for (const {a, b, radius} of beams) for (const p of [a, b]) assert.ok(p.length() + radius < HULL + .02 && p.length() > 2, `${p.length()}`);
});
test('no tower, rib or string stands before a crater', () => {
  const near = new Vector3(), ribs = createNearest([...beams.filter(b => b.kind !== KIND.net), ...strands]);
  for (const [name, {direction, radius}] of Object.entries(CRATERS)) for (let r = 2.6; r < HULL - .05; r += .05) {
    const p = direction.clone().multiplyScalar(r), gap = ribs(p, near);
    if (near.length() > 1.001 && near.length() < HULL - 1e-6) assert.ok(gap > radius, `${name} at ${r.toFixed(2)}: ${gap.toFixed(3)}`);
  }
});
test('the nearest thing is found: hull, metal and a beam', () => {
  const nearest = createNearest([{a: new Vector3(3, -1, 0), b: new Vector3(3, 1, 0), radius: .1}]), out = new Vector3();
  assert.ok(Math.abs(nearest(new Vector3(3.5, 0, 0), out) - .4) < 1e-9);
  assert.deepEqual(out.toArray(), [3, 0, 0]);
  assert.ok(Math.abs(nearest(new Vector3(0, 1.2, 0), out) - .2) < 1e-9);
  assert.ok(Math.abs(nearest(new Vector3(0, 0, HULL - .1), out) - .1) < 1e-9);
});
test('the pull is that of the design note', () => {
  assert.ok(Math.abs(pullAt(1) - 4.59) < .01);
  assert.ok(Math.abs(pullAt(HULL) - .172) < .002);
});
test('modules of a rib meet end to end, and every beam belongs to one module', () => {
  const {definition: {nodes}, matrices} = skeleton.rib, at = (n, m) => new Vector3(...n.position).applyMatrix4(matrices[m]);
  for (let corner = 0; corner < 4; corner++) assert.ok(at(nodes.at(corner - 4), 0).distanceTo(at(nodes[corner], 1)) < 1e-6);
  const total = Object.entries(ranges).reduce((sum, [name, {first, count}]) => { assert.equal(first, sum); return sum + count * skeleton[name].matrices.length; }, 0);
  assert.equal(total, beams.length);
});
test('the web comes last among the beams, so that it can be left out', () => {
  assert.ok(beams.slice(0, ranges.net.first).every(({kind}) => kind !== KIND.net) && beams.slice(ranges.net.first).every(({kind}) => kind === KIND.net));
});
test('the high-voltage parts are sound, light far away, and their arcs leave from the very tip', () => {
  for (const [make, most] of [[createTowerPower, 3500], [createRingCoil, 300]]) {
    const plain = make('plain'), full = make('full');
    assert.ok(plain.index.count / 3 < most && full.index.count > plain.index.count, `${make.name} ${plain.index.count / 3}`);
    for (const name of ['position', 'normal', 'uv', 'paint', 'look']) assert.ok(full.getAttribute(name).array.every(Number.isFinite), name);
  }
  const tower = createTowerPower();
  tower.computeBoundingBox();
  assert.ok(Math.abs(tower.boundingBox.max.y * METRE - TOWER_SPARK) < .001);
});
