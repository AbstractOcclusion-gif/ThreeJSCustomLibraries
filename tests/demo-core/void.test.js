import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {ANCHORS, CEILING, CRATERS, createNearest, createStrands, EDGES, HIT, HULL, MOUTH, PAD_KM, pullAt, sideways, UNIT_KM} from '../../bench/demo-core/layout.js';
import {plateGap, underHatch} from '../../bench/demo-core/ceiling.js';
import {createRingCoil, createTowerPower, TOWER_SPARK} from '../../bench/demo-core/power-parts.js';
import {createBeams, createSkeleton, METRE} from '../../bench/demo-core/skeleton.js';
import {createSteelLight, LAMPS} from '../../bench/demo-core/steel.js';
import {createLightRig} from '../../src/lighting/rig.js';

const skeleton = createSkeleton(), {beams, ranges} = createBeams(skeleton), strands = createStrands();
test('twelve anchors, thirty ribs, every beam inside the hull and outside the metal', () => {
  assert.equal(ANCHORS.length, 12);
  assert.equal(EDGES.length, 30);
  for (const {a, b, radius} of beams) for (const p of [a, b]) assert.ok(p.length() + radius < HULL + .02 && p.length() > 2, `${p.length()}`);
});
test('no tower, rib or string stands before a crater', () => {
  const near = new Vector3(), ribs = createNearest([...beams, ...strands]);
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
test('the steel light refuses a rig that does not cast the lamp\'s shadow', () => {
  assert.throws(() => createSteelLight(createLightRig({capacity: LAMPS})), /shadows/);
});
test('under the plate of the lift a pilot reads the plate, beside it the hull', () => {
  const nearest = createNearest([], plateGap), out = new Vector3(), axis = CRATERS.tycho.direction, [side] = sideways(axis), [level, outer] = PAD_KM.plate;
  const at = (along, off) => axis.clone().multiplyScalar(along).addScaledVector(side, off / UNIT_KM), close = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} is not ${b}`);
  close(nearest(at(CEILING - .01, level * .9), out), .01, 'to the plate');
  close(out.distanceTo(at(CEILING, level * .9)), 0, 'the place on it');
  assert.equal(nearest.hit, HIT.opening);
  close(nearest(at(HULL - .02, outer * 2), out), HULL - at(HULL - .02, outer * 2).length(), 'the hull beside it');
  let last = plateGap(at(CEILING - .01, level), out);
  for (let off = level; off < outer - .05; off += .1) { const gap = plateGap(at(CEILING - .01, off), out); assert.ok(gap >= last - 1e-6 && gap <= HULL - CEILING + .01 + 1e-6); last = gap; }
  close(underHatch(at(CEILING - .5 / UNIT_KM, 1)), 500, 'm under the hatch');
  for (const p of [at(CEILING - .001, level * 1.01), at(CEILING + .001, 0), at(-4, 0)]) assert.equal(underHatch(p), Infinity);
  assert.ok(CEILING < HULL && HULL < MOUTH);
});
test('what a craft runs into is named: a rod, the hull, the metal, a turning ring, and the plate of the lift', () => {
  const axis = new Vector3(0, 0, 1), rod = {a: new Vector3(3, -1, 0), b: new Vector3(3, 1, 0), radius: .1}, out = new Vector3();
  const nearest = createNearest([rod], null, [{axis, radius: 2, half: .05}]);
  const hit = (x, y, z) => { const gap = nearest(new Vector3(x, y, z), out); return [nearest.hit, +gap.toFixed(6)]; };
  assert.deepEqual(hit(3.2, 0, 0), [0, .1]);
  assert.deepEqual(hit(0, 0, HULL + .01), [HIT.hull, -.01], 'through the hull');
  assert.deepEqual(hit(0, 0, 1.1), [HIT.metal, .1]);
  assert.deepEqual(hit(0, 2.1, 0), [HIT.ring, .05]);
  assert.ok(out.distanceTo(new Vector3(0, 2, 0)) < 1e-9, 'the middle of the ring');
  axis.set(0, 1, 0);
  assert.notEqual(hit(0, 2.1, 0)[0], HIT.ring, 'the ring has turned away');
  // Through the plate: back under it.
  const pilot = createNearest([], plateGap), gap = pilot(CRATERS.tycho.direction.clone().multiplyScalar(CEILING + .002), out);
  assert.ok(Math.abs(gap + .002) < 1e-9 && pilot.hit === HIT.opening, `${gap}`);
});
