import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {ANCHORS, CLEARANCE_KM, CRATERS, createNearest, createStrands, DIVE, diveSpeed, EDGES, HULL, MOUTH, pullAt, SHAFT_KM, sideways, UNIT_KM} from '../../bench/demo-core/layout.js';
import {createShaftSpace} from '../../bench/demo-core/shaft.js';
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
test("in Tycho's shaft a pilot reads the wall, the iris and the mouth, and under it the rim instead of a hull", () => {
  const shaft = createShaftSpace(), nearest = createNearest([], shaft.opening), out = new Vector3();
  const axis = CRATERS.tycho.direction, [side] = sideways(axis), radius = SHAFT_KM.radius / UNIT_KM, foot = Math.sqrt(HULL ** 2 - radius ** 2);
  const at = (along, off) => axis.clone().multiplyScalar(along).addScaledVector(side, off), close = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} is not ${b}`);
  const middle = (HULL + MOUTH) / 2;
  close(nearest(at(middle, radius / 3), out), radius * 2 / 3, 'to the wall');
  close(out.distanceTo(at(middle, radius)), 0, 'the place on the wall');
  assert.ok(shaft.holds(at(middle, 0)) && !shaft.holds(at(HULL - .01, 0)) && !shaft.holds(at(middle, radius * 1.01)));
  close(shaft.depth(at(MOUTH - 2 / UNIT_KM, 0)), 2, 'km under the floor');
  assert.equal(shaft.depth(at(4, 0)), -Infinity);
  assert.ok(shaft.pace(at(middle, 0), 0).most < 3000 && shaft.pace(at(4, 0), 0) === null, 'slower than the void, in the shaft only');
  // Up and down, neither the wall nor an open iris slows a craft; a shut iris and the mouth stop it softly.
  const dive = (along, off, lift) => shaft.pace(at(along, off), lift).dive, stop = CLEARANCE_KM / UNIT_KM;
  assert.equal(dive(middle, radius * .97, -1), DIVE.most, 'along the wall');
  assert.equal(dive(foot + stop, 0, -1), DIVE.most, 'through the open iris');
  shaft.open = 0;
  close(dive(foot + stop, 0, -1), DIVE.least, 'on the shut iris');
  assert.equal(dive(foot + stop, 0, 1), DIVE.most, 'away from it');
  close(dive(MOUTH - stop, 0, 1), DIVE.least, 'under the mouth');
  shaft.open = 1;
  for (let left = 0; left < 5000; left += 50) assert.ok(diveSpeed(left) <= diveSpeed(left + 50) && diveSpeed(left) <= Math.max(DIVE.least, 2 * left), 'slower and slower on the way to a door');
  // Under the opening the hull is not there: the rim of the shaft is the nearest steel.
  close(nearest(at(foot - .3, 0), out), Math.hypot(radius, .3), 'to the rim from below');
  close(nearest(at(HULL - .2, radius * 3), out), HULL - at(HULL - .2, radius * 3).length(), 'the hull beside the shaft');
  // A shut iris stops a craft on both sides; an open one lets it through.
  shaft.open = 0;
  close(nearest(at(foot + .01, radius / 2), out), .01, 'over the shut iris');
  close(nearest(at(foot - .01, 0), out), .01, 'under the shut iris');
  shaft.open = .5;
  close(nearest(at(foot, 0), out), radius / 2, 'in the half open iris');
  shaft.open = 1;
  close(nearest(at(foot, 0), out), radius, 'in the open iris');
  // The mouth is a lid, well above where the page hands the craft to the surface.
  const top = at(MOUTH - .001, 0);
  close(nearest(top, out), MOUTH - top.length(), 'under the mouth');
  assert.ok(SHAFT_KM.switch - SHAFT_KM.back > CLEARANCE_KM, 'a craft passes to the surface before the lid stops it');
});
