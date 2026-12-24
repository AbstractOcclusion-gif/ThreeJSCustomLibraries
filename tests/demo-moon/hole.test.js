import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {CRATERS, MOUTH, ROOF, SHAFT_KM, toInside, toOutside, turnInside, turnOutside, UNIT_KM} from '../../bench/demo-core/layout.js';
import {eastAt} from '../../bench/demo-earth/navigation.js';
import {latLon, MOON} from '../../bench/demo-moon/body.js';
import {clearOfWall, HOLE, irisDaylight, irisLid, onSteel, overPlate, pilotGround, shutGround} from '../../bench/demo-moon/hole.js';

const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what ?? ''} ${a} is not within ${by} of ${b}`);
// A place this many km east of the hole's middle.
const east = eastAt(HOLE.axis), at = km => HOLE.axis.clone().addScaledVector(east, km / MOON.radius).normalize();
const REAL = -3.25, real = () => REAL;   // a floor that is not quite the hole's own

test('the hole is where the inside has Tycho, and the plate of its chamber lies over the roof of the shaft', () => {
  const [lat, lon] = latLon(HOLE.axis);
  near(lat, -43.3, 1e-9, 'latitude');
  near(lon, -11.4, 1e-9, 'longitude');
  near(HOLE.axis.length(), 1, 1e-12);
  near(MOON.radius + HOLE.plate - ROOF * UNIT_KM, SHAFT_KM.roof - SHAFT_KM.plate, 1e-9, 'thickness of the plate, km');
  assert.ok(HOLE.floor > HOLE.iris && HOLE.iris > HOLE.plate);
  assert.ok(HOLE.radius + 1.5 < 20, 'opening and collar stay on the flat floor, which ends 20 km from the middle');
});
test('a surface pilot reads the real ground outside, the floor of the chamber in the mouth, and a slope at the wall', () => {
  const deep = HOLE.plate;
  assert.equal(pilotGround(at(40), real), REAL);
  assert.equal(pilotGround(new Vector3().copy(HOLE.axis).negate(), real), REAL, 'the far side of the Moon');
  near(pilotGround(at(0), real), deep, 1e-9, 'middle');
  near(pilotGround(at(HOLE.radius - HOLE.ramp - .01), real), deep, 1e-9, 'before the slope');
  let last = pilotGround(at(HOLE.radius - HOLE.ramp), real);
  for (let r = HOLE.radius - HOLE.ramp; r < HOLE.radius; r += .05) {
    const ground = pilotGround(at(r), real);
    assert.ok(ground >= last - 1e-9 && ground <= HOLE.floor + 1e-9, `the slope rises to the floor, at ${r}`);
    last = ground;
  }
  near(pilotGround(at(HOLE.radius - 1e-4), real), HOLE.floor, 1e-3, 'top of the slope');
});
test('over the collar the pilot rides the collar, and dust lies everywhere but in the opening and on the collar', () => {
  assert.ok(pilotGround(at(HOLE.radius + .5), real) > REAL, 'the collar stands proud of the floor');
  assert.equal(pilotGround(at(HOLE.radius + .5), () => 0), 0, 'ground higher than the collar stays');
  assert.ok(onSteel(at(0)) && onSteel(at(HOLE.radius + .5)));
  assert.ok(!onSteel(at(HOLE.radius + 2)) && !onSteel(HOLE.axis.clone().negate()));
});
test('a place is the same in both worlds, and a craft in the mouth knows how deep it is', () => {
  const inside = new Vector3(), back = new Vector3(), place = at(7).multiplyScalar(MOON.radius + HOLE.floor - 2);
  near(toInside(HOLE.axis, inside).multiplyScalar(UNIT_KM).distanceTo(CRATERS.tycho.direction), 0, 1e-12, 'the axis');
  near(toOutside(toInside(place, inside), back).distanceTo(place), 0, 1e-9, 'there and back, km');
  near(inside.length(), MOUTH - 2 / UNIT_KM, 1e-9, 'units from the centre');
  near(turnOutside(turnInside(place, inside), back).distanceTo(place), 0, 1e-9, 'a direction keeps its length');
  near(inside.length(), place.length(), 1e-9);
});
test('the lift finds a craft over the plate, and nowhere else', () => {
  const high = (km, r = 7) => at(r).multiplyScalar(MOON.radius + km);
  near(overPlate(high(HOLE.plate + .3)), 300, 1e-6, 'm over the plate');
  assert.equal(overPlate(high(HOLE.iris + .1)), Infinity, 'over the iris');
  assert.equal(overPlate(high(HOLE.plate + .3, HOLE.radius - 1)), Infinity, 'beside the wall');
  assert.equal(overPlate(high(HOLE.plate + .3).negate()), Infinity, 'the far side');
  const beside = high(HOLE.plate, HOLE.radius - .3), length = beside.length(), moved = clearOfWall(beside.clone());
  near(moved.length(), length, 1e-9);
  assert.ok(overPlate(moved.setLength(length + .1)) < Infinity && moved.angleTo(beside) < 2 / MOON.radius, 'clear of the wall, on the same side');
});
test('the shut iris stops a craft and the daylight on both sides, an open one neither', () => {
  const {iris} = HOLE, up = at(5);
  assert.ok(irisLid(up, 0, iris + 1, iris - 1) > iris && irisLid(up, 0, iris - .5, iris + 1) < iris);
  assert.equal(irisLid(up, 1, iris + 1, iris - 1), iris - 1);
  assert.equal(irisLid(at(HOLE.radius + 1), 0, iris + 1, iris - 1), iris - 1, 'beside the hole');
  assert.deepEqual([irisDaylight(up, 0, iris - .1), irisDaylight(up, 1, iris - .1), irisDaylight(up, 0, iris + .1)], [0, 1, 1]);
  near(shutGround(up, real), iris, 1e-9, 'an eye without a craft stays over it');
});
