import test from 'node:test';
import assert from 'node:assert/strict';
import {insideBlade, IRIS} from '../../bench/demo-core/iris.js';
import {SHAFT_KM} from '../../bench/demo-core/layout.js';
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
  ride.start(down, 600, 900, 9000, -400);
  let time = 0, met = null;
  for (; ride.active && time < 60; time += DT) {
    ride.update(DT);
    if (!ride.active) break;
    log.push({time, phase: ride.phase, off: ride.off, aside: ride.aside, away: ride.away, built: ride.built, share: ride.share, sealed: ride.sealed, window: ride.windows.open, hides: ride.hides, depth: ride.depth, way: ride.way, crossed: met !== null});
    if (ride.between && time > ready) { met = {time, window: ride.windows.open}; ride.crossed(); }
  }
  return {ride, log, met, time};
}
for (const down of [true, false]) test(`the lift takes a craft ${down ? 'down' : 'up'}: caught, closed in, handed over, freed`, () => {
  const {ride, log, met, time} = trip(down), end = log.at(-1);
  assert.equal(ride.active, false);
  assert.ok(time > 10 && time < 18, `${time.toFixed(1)} s`);
  assert.equal(met.window, 0, 'the world changes behind closed shutters');
  assert.equal(end.off, RIDE.rest);
  // Pulled to the middle first, never past its resting place, nor back; only then the lift comes.
  const caught = log.filter(l => l.phase === 'pull');
  assert.ok(caught[0].aside > 8900 && caught.at(-1).aside < 100);
  for (const l of log) if (l.phase !== 'pull') assert.equal(l.aside, 0);
  for (let i = 1; i < caught.length; i++) assert.ok(caught[i].off <= caught[i - 1].off + 1e-9 && caught[i].off >= RIDE.rest - 1e-9, `${caught[i].off}`);
  for (const l of log) {
    assert.ok(l.window === 0 || l.sealed, 'the shutters only open in a closed cabin');
    if (l.sealed) assert.ok(l.share === 1 && l.built === 1 && l.hides === 1, 'nothing of a world in there');
    if (l.away > 0) assert.ok(l.built === 0 && ['pull', 'catch', 'free'].includes(l.phase));
  }
  assert.ok(log[0].away > RIDE.deep * .9 && end.away > RIDE.deep * .9, `${log[0].away} ${end.away}`);
  // From where one world has the craft to where the other has it, slowly at first and at last.
  const ends = [SHAFT_KM.lift - RIDE.rest / 1000, SHAFT_KM.roof + RIDE.rest / 1000], from = log.find(l => l.phase === 'catch').depth, steps = log.slice(1).map((l, i) => Math.abs(l.depth - log[i].depth));
  assert.ok(Math.abs(from - ends[down ? 0 : 1]) < 1e-9 && Math.abs(end.depth - ends[down ? 1 : 0]) < 1e-9);
  const going = log.findIndex(l => l.sealed && l.crossed);
  assert.ok(steps[going + 2] < .01 && Math.max(...steps) > .1, 'it starts gently and gets fast');
  assert.deepEqual([log[0].way, end.way], down ? [0, 1] : [1, 0]);
});
test('the lift goes on until the other world is ready, then arrives as ever', () => {
  const {log, met, time} = trip(true, 20);
  assert.ok(met.time >= 20 && time < 35);
  assert.ok(log.every(l => l.crossed || l.depth < SHAFT_KM.lift), 'it stands until then');
  assert.ok(log.every(l => l.crossed || l.phase !== 'free'));
});
