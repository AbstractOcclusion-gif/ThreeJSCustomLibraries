// The life of one plume of plasma as numbers. It is spat from one foot to the other as an arch, or shoots up as a column that waves and is gone, or
// as a column that waves, leans over and lands as an arch; then it fades or falls back, and after a rest something else
// comes up there. It has another shape at every moment. Lengths in radii of the Sun, times in minutes.
import {MathUtils} from 'three';
import {GRAVITY, KM_S} from './body.js';

export const KINDS = {arch: .4, column: .25, bends: .35};   // how often each
export const WAYS = ['fades', 'falls'];
const STAGES = {   // minutes
  arch: {rests: [2, 14], rises: [7, 14], stands: [6, 16], goes: [5, 11]},
  column: {rests: [2, 14], rises: [4, 8], stands: [3, 8], goes: [4, 8]},
  bends: {rests: [2, 14], rises: [4, 8], stands: [9, 18], goes: [5, 11]},
};
const TALL = {high: .12, longer: 1.5};            // a plume this high takes so many times as long for each
const NEXT = {rests: 'rises', rises: 'stands', stands: 'goes', goes: 'rests'};
const LEANS = {least: .06, column: .34};          // how far over a column leans when it is up, and at last: 1 is an arch with both feet down
const SWELLS = {from: .55, to: 1.2, breathes: .07, turns: 1.7, bulge: .55, varies: [.75, 1.3]};   // height of an arch when it comes up and when it goes, of its own; how much it goes in and out as it grows, radians a minute; how much wider its top gets than its feet; how much lower or higher one throw goes than another from the same feet
const RUNS = {up: 70 * KM_S, down: 40 * KM_S, held: .3};   // how fast gas comes up and rains down; share of the Sun's pull it falls with when all is over
// What was measured on real arches (docs/Sun-study.md, part 1): at rest they hardly move, 170 km; shaken by a flare, 1 % of their
// length. rest: sideways, of its height; shaken: of what ours do when shaken.
export const SWAY = {rest: .005, shaken: .15};
// An arch is a blast of gas thrown from one foot along its line: fast at first, nearly stopped by the Sun's pull at the top,
// fast again as it falls to the other foot. slows: how much slower it is at the top and faster at the feet than on average.
// With .7 a middle arch, 130,000 km long, leaves at some 350 km/s and crosses its top at 60. No two throws are alike: from, to.
// out: share of its rise after which it is wholly there: it is spat out, where other plumes come up softly.
// force: how hard one is spat, weakest and hardest: its clot, its lightning and its flashes go by it (arches.js).
const BLAST = {slows: [.5, .85], out: .03, force: [.15, 1]};
// No two plumes that come up at one place are alike: radians its way to its other foot is turned, either way; how much nearer
// or farther that foot is; how far it leans aside, of its height, either way. Drawn anew each time it comes up.
const THROWS = {turn: .7, span: [.65, 1.35], lean: .5};
const SNAKES = {least: .075, born: .1, most: .4, calms: 9, builds: 1.2, turns: [.5, 1.05]};   // sideways, of its height: always, when it comes up, at most; minutes until e times less, and over which a shake builds up; radians a minute, slower for tall ones

// high: of the plume. Starts somewhere in its life. step(minutes) returns 'born' when it breaks through the ground, 'lands'
// when the gas of an arch comes down at its other foot, 'goes' when it begins to go, or null.
export function createArchLife(high, random = Math.random) {
  const size = Math.min(high / TALL.high, 1), slow = 1 + (TALL.longer - 1) * size, turns = MathUtils.lerp(SNAKES.turns[1], SNAKES.turns[0], size);
  const {smoothstep, lerp} = MathUtils;
  let total = 1, left = 0, shaken = 0, push = 0, falls = 0, breath = random() * 6, was = null, slows = BLAST.slows[0], tall = 1;
  const pick = () => { let at = random(); return Object.keys(KINDS).find(kind => (at -= KINDS[kind]) < 0) ?? 'arch'; };
  const it = {
    kind: pick(), stage: 'rests', way: WAYS[0],
    // Share of its length that is out; how far over it leans, 0 a column, 1 an arch; its height and how much wider its top is;
    // how much of it is there, and torn; radii its gas has run down; how far it snakes, how far a real one would sway, and the
    // phase of both; how far along it the head of its gas has come, 0 to 1 and over when all of it is there; whether that
    // left from its other foot; how hard it was spat; how its way is turned, stretched and leant this time (THROWS).
    reach: 0, bend: 0, swell: 1, bulge: 0, there: 0, torn: 0, drained: 0, wave: 0, calm: 0, phase: random() * 60, front: 2, back: false, force: BLAST.force[0], turn: 0, span: 1, lean: 0,
    // Something went off near it.
    shake(amount) { push = Math.min(push + amount, SNAKES.most - SNAKES.least); },
    step(dt) {
      let event = null;
      left -= dt;
      while (left <= 0) {
        it.stage = NEXT[it.stage];
        if (it.stage === 'rises') { it.kind = pick(); it.drained = 0; shaken = push = SNAKES.born; it.back = it.kind === 'arch' && random() < .5; slows = lerp(...BLAST.slows, random()); tall = lerp(...SWELLS.varies, random()); it.force = lerp(...BLAST.force, random());
          it.turn = THROWS.turn * (random() * 2 - 1); it.span = lerp(...THROWS.span, random()); it.lean = THROWS.lean * (random() * 2 - 1); event = 'born'; }
        if (it.stage === 'stands' && it.kind === 'arch') event = 'lands';
        if (it.stage === 'goes') { it.way = WAYS[Math.min(Math.floor(random() * WAYS.length), WAYS.length - 1)]; falls = 0; was = {...it}; event = 'goes'; }
        total = lerp(...STAGES[it.kind][it.stage], random()) * slow;
        left += total;
      }
      const done = 1 - left / total, arch = it.kind === 'arch';
      push *= Math.exp(-dt / SNAKES.calms);
      shaken += (push - shaken) * (1 - Math.exp(-dt / SNAKES.builds));
      // Gas under way is thrown straight: it sways once it stands.
      const settled = it.stage === 'rises' ? done * done : 1;
      it.wave = (SNAKES.least + shaken) * settled;
      it.calm = (SWAY.rest + SWAY.shaken * shaken) * settled;
      // The head of the gas: along an arch as it comes up, at the tip of a column; then it runs on and is gone.
      it.front = it.stage === 'rises' ? (arch ? done + slows * Math.sin(2 * Math.PI * done) / (2 * Math.PI) : 1) : it.stage === 'stands' ? 1 + done : 2;
      it.phase += turns * dt;
      breath += SWELLS.turns * turns * dt;
      if (it.stage === 'rests') { it.reach = it.there = it.torn = 0; return event; }
      if (it.stage === 'goes') {
        falls += GRAVITY * RUNS.held * dt;
        it.drained += (RUNS.down + falls) * dt;
        it.there = 1 - smoothstep(done, .7, 1);
        it.torn = it.way === 'falls' ? .45 * done : done;
        // A column falls back into its foot, an arch comes down whole.
        const down = it.way === 'falls' ? 1 - done * done : 1 - .2 * done * done;
        if (it.kind === 'column') { it.reach = was.reach * down; it.bend = was.bend * (1 + done); } else it.swell = was.swell * down;
        it.bulge = was.bulge * (1 + .5 * done);
        return event;
      }
      const rises = it.stage === 'rises', out = rises ? done * (2 - done) : 1;
      it.torn = 0;
      it.there = rises ? smoothstep(done, 0, arch ? BLAST.out : .25) : 1;
      it.drained += (rises ? -RUNS.up : RUNS.down) * dt;
      // The line of an arch stands on both its feet from the start: its gas is thrown along it (front).
      it.reach = arch ? 1 : out;
      if (arch) {
        // Like a bubble: it swells in breaths, and its top gets wider than its feet.
        const grown = rises ? done * .5 : .5 + .5 * done;
        it.bend = 1;
        it.swell = tall * (lerp(SWELLS.from, SWELLS.to, grown * (2 - grown)) + SWELLS.breathes * Math.sin(breath) * smoothstep(grown, 0, .3));
        it.bulge = SWELLS.bulge * smoothstep(grown, .1, 1);
      } else {
        const over = it.kind === 'column' ? LEANS.column * done : smoothstep(done, 0, .75);
        it.bend = rises ? LEANS.least * done : lerp(LEANS.least, 1, over);
        it.swell = 1;
        // Landed, it swells on.
        const landed = it.kind === 'bends' && !rises ? smoothstep(done, .65, 1) : 0;
        it.swell += (SWELLS.to - 1) * landed;
        it.bulge = SWELLS.bulge * landed;
      }
      return event;
    },
  };
  // Somewhere in it already.
  for (let gone = random() * 45; gone > 0; gone--) it.step(1);
  return it;
}
