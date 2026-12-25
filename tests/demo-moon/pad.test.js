import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {CEILING, CRATERS, MOUTH, toInside, toOutside, turnInside, turnOutside, UNIT_KM, WELL} from '../../bench/demo-core/layout.js';
import {INNER, LIGHTS} from '../../bench/demo-core/landing.js';
import {eastAt} from '../../bench/demo-earth/navigation.js';
import {latLon, MOON} from '../../bench/demo-moon/body.js';
import {bowlAt, onSteel, overHatch, PAD, pilotGround} from '../../bench/demo-moon/pad.js';

const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what ?? ''} ${a} is not within ${by} of ${b}`);
// A place this many km east of the pad's middle.
const east = eastAt(PAD.axis), at = km => PAD.axis.clone().addScaledVector(east, km / MOON.radius).normalize();
const REAL = -3.36, real = () => REAL;   // ground that is not quite the pad's own

test('the pad is where the inside has its plate, on the level part of Tycho', () => {
  const [lat, lon] = latLon(PAD.axis);
  near(lat, -43.6957, 1e-9, 'latitude');
  near(lon, -11.3773, 1e-9, 'longitude');
  near(PAD.axis.length(), 1, 1e-12);
  near((MOON.radius + PAD.hatch) / UNIT_KM, MOUTH, 1e-12, 'the upper hatch');
  assert.ok(CEILING < MOUTH);
  assert.ok(INNER > WELL.radius && LIGHTS.every(r => r > INNER && r < PAD.level * 1000), 'the rings of light lie on the level pad');
});
test('the made crater: level, up to its crest, and down into the ground', () => {
  for (const turn of [0, 1, 2.5, 4]) {
    for (const r of [0, .06, PAD.level]) near(bowlAt(r, turn), PAD.hatch - PAD.floor, 1e-12, 'level');
    let last = bowlAt(0, turn), top = 0;
    for (let r = 0; r < PAD.outer; r += .001) {
      const high = bowlAt(r, turn);
      assert.ok(Math.abs(high - last) < .002, `no step at ${r}`);
      top = Math.max(top, high);
      last = high;
    }
    assert.ok(top > .02 && top < .05, `crest ${top}`);
    assert.ok(bowlAt(PAD.outer, turn) < -.03 && Math.abs(bowlAt(PAD.outer, turn, false)) < 1e-9, 'its foot is under the ground');
  }
});
test('a surface pilot reads the crater in it, the real ground outside, and dust lies everywhere but on the steel', () => {
  assert.equal(pilotGround(at(2), real), REAL);
  assert.equal(pilotGround(PAD.axis.clone().negate(), real), REAL, 'the far side of the Moon');
  near(pilotGround(at(.1), real), PAD.hatch, 1e-9, 'the pad');
  assert.ok(pilotGround(at(.5), real) > PAD.floor + .02, 'the crest');
  near(pilotGround(at(.8), real), REAL, .02, 'its foot');
  assert.ok(onSteel(at(0)) && onSteel(at(PAD.level)));
  assert.ok(!onSteel(at(.5)) && !onSteel(PAD.axis.clone().negate()));
});
test('a place is the same in both worlds', () => {
  const inside = new Vector3(), back = new Vector3(), place = at(7).multiplyScalar(MOON.radius - 2);
  near(toInside(PAD.axis, inside).multiplyScalar(UNIT_KM).distanceTo(CRATERS.tycho.direction), 0, 1e-12, 'the axis');
  near(toOutside(toInside(place, inside), back).distanceTo(place), 0, 1e-9, 'there and back, km');
  near(turnOutside(turnInside(place, inside), back).distanceTo(place), 0, 1e-9, 'a direction keeps its length');
});
test('the lift finds a craft over the crater, and nowhere else', () => {
  const high = (km, r) => at(r).multiplyScalar(MOON.radius + PAD.hatch + km);
  near(overHatch(high(.2, 0)), 200, 1e-6, 'm over the hatch');
  assert.ok(overHatch(high(.2, .45)) < 201);
  assert.equal(overHatch(high(.2, .6)), Infinity, 'outside the crest');
  assert.equal(overHatch(high(.2, 0).negate()), Infinity, 'the far side');
});
