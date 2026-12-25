// The elevator between the two worlds, as plain numbers: when it comes for a craft, how it closes round it, how it takes it
// down or up the well between two hatches, and when the page may change world: while both are shut, neither is in sight.
// First the arcs pull the craft over the hatch (or under it, from inside). Then the hatch opens and the elevator comes out.
import {MathUtils} from 'three';
import {createDoor} from './iris.js';
import {CEILING, MOUTH, UNIT_KM} from './layout.js';

const {clamp, lerp, smoothstep} = MathUtils;
// Metres and seconds. rest: where a craft is held, from the hatch. pull: m/s to the middle, taken over the way; pulled: s at
// least and at most. deep: how far into the well the elevator waits; comes, goes: from which share of `caught` on it comes,
// and from which of `freed` on it leaves; frees: share of `freed` in which it lets go; shuts: from when the hatch shuts.
// length: of the well. The Moon is thicker there: nobody can tell, and rings of light that pass faster than this would flicker.
// speed, thrust: m/s at most, m/s2. shutAfter, openBefore: m from a hatch: it shuts behind a craft that far, and opens
// before one that near. looks: m from a hatch, at which the cabin opens its shutters; shutters: how long they take.
export const RIDE = Object.freeze({
  rest: 40, pull: 180, pulled: [1.4, 3.2], caught: 2.8, built: 2.4, freed: 3.9, hatch: 1,
  deep: 110, comes: .25, goes: .4, frees: .4, shuts: .74,
  length: 1700, speed: 240, thrust: 55, ease: 1.6, least: 3, shutAfter: 85, openBefore: 420, looks: 20, shutters: 1,
});

// The way from one distance to another, with the speed (m/s, towards the end) it has at first and none in the end, never
// past the end. Takes 0 to 1 of those seconds.
function glide(from, to, speed, seconds) {
  const way = to - from, first = clamp(-speed * seconds, -3 * Math.abs(way), 3 * Math.abs(way));
  return t => from + way * t * t * (3 - 2 * t) + first * t * (1 - t) ** 2;
}

export function createRide() {
  const windows = createDoor(RIDE.shutters), upper = createDoor(RIDE.hatch), lower = createDoor(RIDE.hatch);
  let phase = 'none', t = 0, down = true, crossed = false, speed = 0, pulls = 1, high = null, wide = null;   // t: 0 to 1
  const ride = {
    windows, upper, lower,
    // m from the craft up to the upper hatch, and down to the lower one: below 0 it is beyond, in the world there.
    up: 0, down: 0,
    aside: 0,   // m between the craft and the axis of the well
    get phase() { return phase; },
    get active() { return phase !== 'none'; },
    get descending() { return down; },
    get speed() { return speed; },   // m/s
    // Whether it is at its lower end, under the ceiling of the inside, where the cabin comes and goes whole.
    get below() { return phase === 'free' ? down : phase === 'ride' ? ride.way > .5 : !down; },
    // The share of the light on the craft that is the lift's own: 1 between the worlds.
    get share() { return phase === 'none' || phase === 'pull' ? 0 : phase === 'catch' ? smoothstep(t, .55, 1) : phase === 'free' ? 1 - smoothstep(t, 0, 1) : 1; },
    // How far the lift has closed round the craft.
    get built() { return phase === 'build' ? t : phase === 'ride' ? 1 : phase === 'free' ? Math.max(0, 1 - t / RIDE.frees) : 0; },
    // m up from where the craft is held to where the cabin is: it waits in the well, over or under the craft.
    get away() {
      const gone = phase === 'catch' ? 1 - smoothstep(t, RIDE.comes, 1) : phase === 'free' ? smoothstep(t, RIDE.goes, 1) : phase === 'build' || phase === 'ride' ? 0 : 1;
      return RIDE.deep * gone * (ride.below ? 1 : -1);
    },
    // Both hatches are shut behind and before it: neither world can be seen.
    get sealed() { return phase === 'ride' && upper.open === 0 && lower.open === 0; },
    // The page may change world now.
    get between() { return ride.sealed && !crossed; },
    // 0 at the upper hatch, 1 at the lower one.
    get way() { return clamp(ride.up / (ride.up + ride.down), 0, 1); },
    // km under the pad.
    get depth() { return lerp(0, (MOUTH - CEILING) * UNIT_KM, ride.way); },
    // away: m between the craft and the hatch it comes to, toward: m/s at which it comes. aside: m from the middle, inward:
    // m/s towards it.
    start(descending, away, toward, aside = 0, inward = 0) {
      down = descending;
      phase = 'pull';
      t = speed = 0;
      crossed = false;
      pulls = clamp(aside / RIDE.pull, ...RIDE.pulled);
      high = glide(away, RIDE.rest, toward, pulls);
      wide = glide(ride.aside = aside, 0, Math.max(0, inward), pulls);   // caught, it goes no farther out
      shut();
      hang(away);
    },
    crossed() { crossed = true; },
    stop() { phase = 'none'; shut(); },
    update(dt) {
      if (phase === 'none') return;
      const near = down ? upper : lower, far = down ? lower : upper;
      if (phase === 'pull') {
        t = Math.min(1, t + dt / pulls);
        hang(high(t));
        ride.aside = wide(t);
        if (t === 1) next('catch');
      } else if (phase === 'catch') {
        near.want = true;
        t = Math.min(1, t + dt / RIDE.caught);
        if (t === 1) next('build');
      } else if (phase === 'build') {
        t = Math.min(1, t + dt / RIDE.built);
        if (t === 1) next('ride');
      } else if (phase === 'ride') {
        const behind = down ? ride.up : ride.down, ahead = down ? ride.down : ride.up, left = ahead + RIDE.rest;
        // Until the other world is ready the well goes on for as long as it takes.
        const waits = !crossed && left < behind + RIDE.rest;
        speed = Math.min(speed + RIDE.thrust * dt, RIDE.speed, waits ? Infinity : Math.max(RIDE.least, Math.min(Math.sqrt(2 * RIDE.thrust * left), RIDE.ease * left)));
        const step = Math.min(speed * dt, left);
        ride.up += down ? step : waits ? 0 : -step;
        ride.down += down ? (waits ? 0 : -step) : step;
        near.want = behind < RIDE.shutAfter;
        far.want = crossed && ahead < RIDE.openBefore;
        windows.want = behind > RIDE.looks && (waits || ahead > RIDE.looks);
        if (left - step <= 1e-3 && windows.open === 0) { speed = 0; hang(RIDE.rest, !down); next('free'); }
      } else {
        t = Math.min(1, t + dt / RIDE.freed);
        far.want = t < RIDE.shuts;
        if (t === 1) { next('none'); shut(); }
      }
      for (const door of [windows, upper, lower]) door.update(dt);
    },
  };
  function next(name) { phase = name; t = 0; }
  function shut() { for (const door of [windows, upper, lower]) { door.open = 0; door.want = false; } }
  // The craft is out of the well, this far from the hatch at one end.
  function hang(away, over = down) {
    ride.up = over ? -away : RIDE.length + away;
    ride.down = over ? RIDE.length + away : -away;
  }
  return ride;
}
