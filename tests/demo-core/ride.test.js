import test from 'node:test';
import assert from 'node:assert/strict';
import {insideBlade, IRIS} from '../../bench/demo-core/iris.js';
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
  ride.start(down, 600, 900);
  let time = 0, met = null;
  for (; ride.active && time < 60; time += DT) {
    ride.update(DT);
    if (!ride.active) break;
    if (ride.between && time > ready) { met = {time, up: ride.up, down: ride.down}; ride.crossed(); }
    log.push({time, away: ride.away, built: ride.built, phase: ride.phase, up: ride.up, down: ride.down, share: ride.share, sealed: ride.sealed, crossed: met !== null});
  }
  return {ride, log, met, time};
}
for (const down of [true, false]) test(`the lift takes a craft ${down ? 'down' : 'up'}: caught, sealed, handed over, freed`, () => {
  const {ride, log, met, time} = trip(down), end = log.at(-1), away = l => (down ? -l.up : -l.down);
  assert.equal(ride.active, false);
  assert.ok(time > 8 && time < 14, `${time.toFixed(1)} s`);
  assert.ok(met && met.up > RIDE.shutAfter && met.down > RIDE.shutAfter, 'the world changes far from both hatches');
  const beyond = down ? end.down : end.up, rest = down ? RIDE.under : RIDE.above;
  assert.ok(Math.abs(beyond + rest) < 1e-6, 'it rests beyond the other hatch');
  // Caught: it never goes past its resting place, nor back.
  const caught = log.filter(l => l.phase === 'catch');
  for (let i = 1; i < caught.length; i++) assert.ok(away(caught[i]) <= away(caught[i - 1]) + 1e-9 && away(caught[i]) >= (down ? RIDE.above : RIDE.under) - 1e-9, `${away(caught[i])}`);
  for (const l of log) if (l.sealed) assert.equal(l.share, 1, 'no light of a world while sealed');
  // The lift comes along the tube and stands there before it opens; it leaves once the car is back.
  assert.ok(log[0].away > RIDE.deep * .9 && end.away > RIDE.deep * .9, `${log[0].away} ${end.away}`);
  for (const l of log) if (l.away > 0) assert.ok(l.built === 0 && (l.phase === 'catch' || l.phase === 'free'));
});
test('the lift goes on until the other world is ready, then arrives as ever', () => {
  const {log, met, time} = trip(true, 20);
  assert.ok(met.time >= 20 && time < 30);
  assert.ok(log.every(l => l.crossed || l.down > RIDE.openBefore), 'the hatch ahead stays far until then');
});
