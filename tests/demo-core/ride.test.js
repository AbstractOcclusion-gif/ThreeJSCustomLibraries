import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector2} from 'three';
import {bladeAt, IRIS} from '../../bench/demo-core/iris.js';
import {createRide, RIDE} from '../../bench/demo-core/ride.js';

test('an iris is light-tight when shut and clear when open', () => {
  // Which places of the opening the blades cover, on a grid as fine as a hundredth of its radius.
  const GRID = 100, at = new Vector2(), STEPS = [260, 1000];
  const covered = open => {
    const hit = new Set();
    for (let blade = 0; blade < IRIS.blades; blade++) for (let j = 0; j <= STEPS[0]; j++) for (let i = 0; i <= STEPS[1]; i++) {
      bladeAt(j / STEPS[0], i / STEPS[1], blade, open, at);
      if (at.length() < .999) hit.add(Math.round(at.x * GRID) * 1000 + Math.round(at.y * GRID));
    }
    return hit;
  };
  const shut = covered(0);
  for (let x = -GRID; x <= GRID; x++) for (let y = -GRID; y <= GRID; y++) if (Math.hypot(x, y) < GRID * .98) assert.ok(shut.has(x * 1000 + y), `light at ${x / GRID}, ${y / GRID}`);
  assert.equal(covered(1).size, 0, 'nothing in the way of an open door');
});
const DT = 1 / 30;
function trip(down, ready = 0) {
  const ride = createRide(), log = [];
  ride.start(down, 600, 900);
  let time = 0, met = null;
  for (; ride.active && time < 60; time += DT) {
    ride.update(DT);
    if (ride.between && time > ready) { met = {time, up: ride.up, down: ride.down}; ride.crossed(); }
    log.push({time, phase: ride.phase, up: ride.up, down: ride.down, share: ride.share, sealed: ride.sealed, crossed: met !== null});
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
});
test('the lift goes on until the other world is ready, then arrives as ever', () => {
  const {log, met, time} = trip(true, 20);
  assert.ok(met.time >= 20 && time < 30);
  assert.ok(log.every(l => l.crossed || l.down > RIDE.openBefore), 'the hatch ahead stays far until then');
});
