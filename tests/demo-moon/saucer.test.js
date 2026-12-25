import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Quaternion, Vector3} from 'three';
import {makeHoverPilot} from '../../bench/demo-flyby/fleet.js';
import {climbOf, createSaucer, SAUCER_VIEW} from '../../bench/demo-moon/saucer.js';

const DT = 1 / 30, HANDLING = {turn: 1.52, bank: .26, drift: 0, speed: 100, climb: 100, response: 8}, still = {vel: new Vector3(), mean: new Vector3()};
function flight(options) {
  const saucer = createSaucer(options), pilot = makeHoverPilot(), input = {strafe: false, precision: false}, sim = {q: new Quaternion(), pos: new Vector3(), vel: new Vector3(), rate: new Vector3(), rpm: .4, time: 0};
  pilot.reset(sim);
  saucer.reset();
  return {saucer, sim, fly(stick, seconds = 1.5) { for (let t = 0; t < seconds; t += DT) { saucer.steer(DT, {x: 0, y: 0, lift: 0, ...stick}, input, HANDLING.turn); pilot.advance(sim, DT, input, still, HANDLING); } return sim.vel.toArray().map(v => Math.round(v)); }};
}
const same = (a, b, what) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= 1, `${what}: ${a} is not ${b}`));

test('the stick goes by the picture, whatever way the craft went before', () => {
  const {saucer, fly} = flight();
  same(fly({y: 1}), [0, 0, -100], 'ahead');
  same(fly({x: 1}), [100, 0, 0], 'to the right');
  same(fly({y: -1}), [0, 0, 100], 'back, as fast as ahead');
  same(fly({x: -1}), [-100, 0, 0], 'to the left');
  saucer.look(Math.PI / 2, 0);   // the eye goes round to the east and looks west
  same(fly({y: 1}), [-100, 0, 0], 'ahead is where the eye looks');
  same(fly({}), [0, 0, 0], 'and it stops');
  assert.ok(Math.abs(saucer.view.yaw - Math.PI / 2) < 1e-9, 'nothing but the pilot turns the view');
});
test('ahead is level in the usual view, and leads where the eye looks beyond', () => {
  const {saucer, fly} = flight();
  assert.equal(Math.abs(climbOf(SAUCER_VIEW.pitch + .15)), 0);
  assert.ok(Math.abs(climbOf(SAUCER_VIEW.most) + Math.PI / 2) < 1e-9 && Math.abs(climbOf(SAUCER_VIEW.least) - Math.PI / 2) < 1e-9);
  saucer.look(0, 9);
  same(fly({y: 1}), [0, -100, 0], 'straight down');
  saucer.look(0, -9);
  same(fly({y: 1}), [0, 100, 0], 'straight up');
  same(fly({y: 1, lift: -1}), [0, 0, 0], 'the buttons count too');
});
test('inside the Moon ahead stays level wherever the eye looks, and the buttons still go up and down', () => {
  const {saucer, fly} = flight({dives: false});
  for (const pitch of [9, -9]) {
    saucer.look(0, pitch);
    same(fly({y: 1}), [0, 0, -100], 'ahead');
  }
  same(fly({lift: -1}), [0, -100, 0], 'down by the button');
});
test('handed to the other world, the picture stays: the eye and the craft as they stood', () => {
  const {saucer, fly} = flight(), other = createSaucer(), eye = new Vector3(), seen = new Vector3(), up = new Vector3(0, 1, 0), q = new Quaternion();
  saucer.look(1.1, .2);
  fly({x: .4, y: 1});
  fly({}, 3);
  other.reset(saucer.carry());
  // The new axes face the way the eye looked.
  other.eye(seen).applyAxisAngle(up, saucer.view.yaw);
  assert.ok(seen.distanceTo(saucer.eye(eye)) < 1e-6);
  const nose = (craft, turn) => { craft.pose(10, new Quaternion(), q); return new Vector3(0, 0, -1).applyQuaternion(q).applyAxisAngle(up, turn); };
  assert.ok(Math.abs(nose(other, saucer.view.yaw).y) < 1e-3);
});
