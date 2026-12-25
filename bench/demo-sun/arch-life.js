// The life of one arch as numbers: it comes up out of the Sun, stands and sways while its gas rains down, and goes in one of
// three ways; after a rest another one comes up there. Lengths in radii of the Sun, times in minutes.
import {MathUtils} from 'three';
import {GRAVITY, KM_S} from './body.js';

const STAGES = {rests: [3, 20], rises: [7, 14], stands: [9, 30], goes: [6, 13]};   // minutes
const TALL = {high: .12, longer: 1.6};            // an arch this high takes so many times as long for each
const GROWS = [.86, 1.1];                         // of its line: when it has come up, and when it goes. It never stands still
const RUNS = {up: 60 * KM_S, down: 40 * KM_S, held: .3};   // how fast gas comes up with it and rains down later; share of the Sun's pull it falls with when the arch goes
const SWAYS = {least: .045, born: .12, most: .4, calms: 9, turns: [1.1, 2.4]};   // sideways, of its height: always, when it comes up, at most; minutes until e times less; radians a minute, slower for tall ones
const SNAPS = .55;                                // how much higher it flies when it snaps
export const WAYS = ['drains', 'sinks', 'snaps'];
const NEXT = {rests: 'rises', rises: 'stands', stands: 'goes', goes: 'rests'};

// high: of its line. Starts somewhere in its life. step(minutes) returns 'born' when it breaks through the ground, 'goes'
// when it begins to go, or null.
export function createArchLife(high, random = Math.random) {
  const slow = 1 + (TALL.longer - 1) * Math.min(high / TALL.high, 1), turns = MathUtils.lerp(SWAYS.turns[1], SWAYS.turns[0], Math.min(high / TALL.high, 1));
  const long = stage => MathUtils.lerp(...STAGES[stage], random()) * slow;
  let total = 0, left = 0, sway = 0, falls = 0;
  const it = {
    stage: 'rests', way: WAYS[0],
    // Share of its line it has grown to; how much of it is there, and torn; radii its gas has run down; sideways, and its phase.
    grown: 0, there: 0, torn: 0, drained: 0, wave: 0, phase: random() * 6,
    // Something went off near it.
    shake(amount) { sway = Math.min(sway + amount, SWAYS.most); },
    step(dt) {
      let event = null;
      left -= dt;
      while (left <= 0) {
        it.stage = NEXT[it.stage];
        total = long(it.stage);
        left += total;
        if (it.stage === 'rises') { it.drained = 0; sway = SWAYS.born; event = 'born'; }
        if (it.stage === 'goes') { it.way = WAYS[Math.min(Math.floor(random() * WAYS.length), WAYS.length - 1)]; falls = 0; event = 'goes'; }
      }
      const done = 1 - left / total;
      sway *= Math.exp(-dt / SWAYS.calms);
      it.wave = SWAYS.least + sway;
      it.phase += turns * dt;
      if (it.stage === 'rests') { it.grown = it.there = it.torn = 0; return event; }
      if (it.stage === 'rises') {
        it.grown = GROWS[0] * done * (2 - done);
        it.there = MathUtils.smoothstep(done, 0, .3);
        it.torn = 0;
        it.drained -= RUNS.up * dt;
      } else if (it.stage === 'stands') {
        it.grown = MathUtils.lerp(...GROWS, done);
        it.there = 1;
        it.torn = 0;
        it.drained += RUNS.down * dt;
      } else {
        falls += GRAVITY * RUNS.held * dt;
        it.drained += (RUNS.down + falls) * dt;
        it.grown = GROWS[1] * (it.way === 'sinks' ? 1 - done * done : it.way === 'snaps' ? 1 + SNAPS * done * done : 1 - .15 * done);
        it.torn = it.way === 'sinks' ? .3 * done : done;
        it.there = 1 - MathUtils.smoothstep(done, .75, 1);
      }
      return event;
    },
  };
  for (const stage of Object.keys(NEXT)) total += long(stage);
  // Somewhere in it: run through a share of a whole life.
  const already = total * random();
  left = 0;
  for (let gone = 0; gone < already; gone++) it.step(1);
  return it;
}
