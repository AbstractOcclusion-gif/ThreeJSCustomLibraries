// One eruption as numbers: an arch that swells out of the Sun, is flung up, is held back, and comes to one of three ends.
// Heights, speeds and pull are those measured on the real Sun (docs/Sun-study.md). Lengths in radii of the Sun, times in minutes.
import {MathUtils} from 'three';
import {GRAVITY, KM_S} from './body.js';

// It creeps up from `from` at `slow` until it is `onset` high; there the field over it gets too weak to hold it, and it speeds up e times
// every `growth` minutes, to `fastest` at most. highest: where the field of the region stops it.
export const RISE = {from: .006, slow: 17 * KM_S, onset: .02, growth: 1.6, fastest: [200 * KM_S, 340 * KM_S], highest: [.1, .27]};
const FALL = .4;                                  // of the pull of the Sun: the field still carries the rest
const WAVE = {kick: .24, calms: 16, builds: 1.5, turns: 1.5};    // sideways, of its height, when it is stopped; minutes until e times less, and over which it builds up; radians a minute
const WRITHE = 1.1;                               // radians its top turns on the way up, as its lines unwind
const TEARS = {falls: 40, fades: 13, bursts: 8};  // minutes until nothing is left of it
const BURSTS_AT = .72;                            // of its highest: there the bubble pops
const HEAT = {flung: .45, cools: 7, builds: .7};              // more heat when it is flung up, and minutes until e times less, and over which it builds up
const BUBBLE = {over: 1.12, pops: 8, spreads: 1.6};    // its size, of the height of the arch in it; minutes from pop to nothing; how much it still grows
export const ENDS = ['falls', 'fades', 'bursts'];

// end: one of ENDS. Returns an object with the state to draw, and step(minutes), which gives what happened: 'flung', 'popped',
// 'landed' or null. After `over` it is gone.
export function createEruption(end, random = Math.random) {
  if (!ENDS.includes(end)) throw new RangeError(`An eruption ${ENDS.join(', ')}, not ${end}`);
  const highest = MathUtils.lerp(...RISE.highest, random()), fastest = MathUtils.lerp(...RISE.fastest, random()), turns = random() < .5 ? -1 : 1;
  let phase = 'creeps', brake = 0, tearing = false, waves = 0, heats = 0;
  const it = {
    end, high: RISE.from, speed: RISE.slow, minutes: 0, heat: 0, torn: 0, drained: 0, wave: 0, phaseOfWave: 0, writhe: 0, over: false,
    // The bubble round it: how high it reaches, how much of it is there, how much is torn, and how far its pieces fell.
    bubble: {high: 0, there: 0, torn: 0, fell: 0},
    step(dt) {
      if (it.over) return null;
      let event = null;
      it.minutes += dt;
      if (phase === 'creeps' && it.high >= RISE.onset) { phase = 'flung'; heats = HEAT.flung; event = 'flung'; }
      if (phase === 'flung') {
        it.speed = Math.min(fastest, it.speed * Math.exp(dt / RISE.growth));
        // Held back so that it comes to rest at its highest, never harder than it takes.
        if (it.high > highest / 2) { phase = 'held'; brake = it.speed ** 2 / (2 * (highest - it.high)); waves = WAVE.kick; }
      } else if (phase === 'held') {
        it.speed -= brake * dt;
        if (it.speed <= 0 || it.high >= highest) { it.speed = 0; phase = 'rests'; tearing = true; }
      } else if (phase === 'rests' && end === 'falls') it.speed -= GRAVITY * FALL * dt;
      it.high += it.speed * dt;
      if (phase !== 'creeps') {
        it.writhe += (turns * WRITHE - it.writhe) * (1 - Math.exp(-dt / RISE.growth / 3));
        it.phaseOfWave += WAVE.turns * dt;
        // Nothing sets in from one picture to the next.
        waves *= Math.exp(-dt / WAVE.calms);
        heats *= Math.exp(-dt / HEAT.cools);
        it.wave += (waves - it.wave) * (1 - Math.exp(-dt / WAVE.builds));
        it.heat += (heats - it.heat) * (1 - Math.exp(-dt / HEAT.builds));
      }
      if (end === 'bursts') {
        const {bubble} = it;
        if (!bubble.popped) {
          bubble.high = it.high * BUBBLE.over;
          bubble.there = MathUtils.smoothstep(it.high, RISE.onset, highest * BURSTS_AT);
          if (it.high > highest * BURSTS_AT) { bubble.popped = tearing = true; event = 'popped'; }
        } else {
          bubble.high += bubble.high * Math.log(BUBBLE.spreads) / BUBBLE.pops * dt;
          bubble.fell += GRAVITY * bubble.torn * BUBBLE.pops * dt;
          bubble.torn = Math.min(1, bubble.torn + dt / BUBBLE.pops);
        }
      }
      if (tearing) {
        it.torn = Math.min(1, it.torn + dt / TEARS[end]);
        it.drained += GRAVITY * FALL * (it.minutes - (it.toreAt ??= it.minutes)) * dt;   // its gas runs down both legs, faster and faster
      }
      if (it.high <= 0) { it.high = 0; it.over = true; return 'landed'; }
      it.over = it.torn >= 1 && (end !== 'bursts' || it.bubble.torn >= 1);
      return event;
    },
  };
  return it;
}
