import test from 'node:test';
import assert from 'node:assert/strict';
import {insideBlade, IRIS} from '../../bench/demo-core/iris.js';
import {CEILING, MOUTH, UNIT_KM} from '../../bench/demo-core/layout.js';
import {createRide, RIDE} from '../../bench/demo-core/ride.js';

test('an iris is light-tight when shut and clear when open, and one blade is on top everywhere', () => {
  for (const open of [0, .3, .7, 1]) for (let x = -1; x <= 1; x += .02) for (let z = -1; z <= 1; z += .02) {
    // Not on the very middle, where all blades meet.
    const r = Math.hypot(x, z);
    if (r > .995 || r < .02) continue;
    const on = Array.from({length: IRIS.blades}, (_, k) => insideBlade(x + 1e-4, z + 2e-4, k, open) > 0), tops = on.filter((is, k) => is && !on.at(k - 1)).length;
    if (open === 0) assert.equal(tops, 1, `at ${x.toFixed(2)}, ${z.toFixed(2)}`);
    else assert.ok(tops <= 1, `${tops} on top at ${x.toFixed(2)}, ${z.toFixed(2)}, open ${open}`);
    if (open === 1) assert.equal(tops, 0, 'nothing in the way of an open door');
  }
});
const DT = 1 / 30;
function trip(down, ready = 0) {
  const ride = createRide(), log = [];
  ride.start(down, 200, 90, 450, -40);
  let time = 0, met = null;
  for (; ride.active && time < 90; time += DT) {
    ride.update(DT);
    if (!ride.active) break;
    const {phase, aside, away, below, built, share, sealed, up, down: under, way, speed, depth} = ride;
    log.push({time, phase, aside, away, below, built, share, sealed, up, under, way, speed, depth, off: down ? -up : -under, window: ride.windows.open, upper: ride.upper.open, lower: ride.lower.open, crossed: met !== null});
    if (ride.between && time > ready) { met = {time, upper: ride.upper.open, lower: ride.lower.open}; ride.crossed(); }
  }
  return {ride, log, met, time};
}
for (const down of [true, false]) test(`the lift takes a craft ${down ? 'down' : 'up'}: pulled in, closed in, handed over between shut hatches, freed`, () => {
  const {ride, log, met, time} = trip(down), end = log.at(-1), near = down ? 'upper' : 'lower', far = down ? 'lower' : 'upper';
  assert.equal(ride.active, false);
  assert.ok(time > 18 && time < 28, `${time.toFixed(1)} s`);
  assert.deepEqual([met.upper, met.lower], [0, 0], 'the world changes behind shut hatches');
  // Pulled over the hatch first, never past where it rests, nor back; only then the hatch opens.
  const caught = log.filter(l => l.phase === 'pull');
  assert.ok(caught[0].aside > 430 && caught.at(-1).aside < 5);
  for (const l of log) if (l.phase !== 'pull') assert.equal(l.aside, 0);
  for (let i = 1; i < caught.length; i++) assert.ok(caught[i].off <= caught[i - 1].off + 1e-9 && caught[i].off >= RIDE.rest - 1e-9, `${caught[i].off}`);
  assert.ok(caught.every(l => l.upper === 0 && l.lower === 0));
  for (const l of log) {
    assert.ok(l.upper === 0 || l.lower === 0, 'never both open');
    // Nothing goes through shut blades: the craft in its cabin, or the empty cabin on its way.
    if (l.phase === 'ride') for (const [door, out] of [[l.upper, l.up], [l.lower, l.under]]) assert.ok(out > 20 || door === 1, `${out.toFixed(0)} m from a hatch that is open ${door}`);
    if (l.phase === 'catch' || l.phase === 'free') assert.ok(l[l.phase === 'catch' ? near : far] > .9 || Math.abs(l.away) > RIDE.rest + 22, `${l.phase} ${l.away.toFixed(0)}`);
    if (l.away !== 0) assert.equal(l.built, 0);
    assert.ok(l.away === 0 || Math.sign(l.away) === (l.below ? 1 : -1), 'it waits in the well');
  }
  assert.ok(Math.abs(end.away) > RIDE.deep * .95 && end[far] < .1, 'it is gone, and the hatch shut');
  // Slowly at first and at last.
  const ride_ = log.filter(l => l.phase === 'ride');
  assert.ok(ride_[0].speed < 3 && Math.max(...ride_.map(l => l.speed)) === RIDE.speed);
  for (let i = 1; i < ride_.length; i++) assert.ok(ride_[i].speed - ride_[i - 1].speed < RIDE.thrust * DT + 1e-9 && ride_[i - 1].speed - ride_[i].speed < RIDE.thrust * DT * 2.2, 'no jerk');
  assert.deepEqual([log[0].way, end.way], down ? [0, 1] : [1, 0]);
  assert.ok(Math.abs(Math.max(log[0].depth, end.depth) - (MOUTH - CEILING) * UNIT_KM) < 1e-9);
});
test('the well goes on until the other world is ready, then ends as ever', () => {
  const {log, met, time} = trip(true, 30);
  assert.ok(met.time >= 30 && time < 50);
  assert.ok(log.every(l => l.crossed || l.lower === 0), 'nothing opens until then');
  assert.ok(log.filter(l => !l.crossed && l.sealed).at(-1).speed === RIDE.speed, 'still on its way');
});
