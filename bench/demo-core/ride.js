// The elevator between the two worlds, as plain numbers: when it comes for a craft in Tycho's tube, how it closes round it,
// and when the page may change world. First the arcs pull the craft to the middle of the tube; there the
// elevator goes the whole way between the two depths of layout.js, along a tube of its own that is the same as Tycho's.
import {MathUtils} from 'three';
import {createDoor} from './iris.js';
import {SHAFT_KM} from './layout.js';

const {clamp, lerp, smootherstep, smoothstep} = MathUtils;
// Metres and seconds. rest: where a craft comes to rest, over the depth where the lift takes it from above, and under the
// roof where it takes it from below. pull: m/s to the middle, taken over the way; pulled: s at least and at most. deep: how far down the tube the lift comes from and goes back to; comes, goes: share
// of `caught` when it is there, and of `freed` when it leaves.
// rides: the ride; looks: into it, the shutters open; shutters: how long they take. veils, unveils: shares of `built` and
// of `freed` in which the lift's own tube takes the world's place, and gives it back.
export const RIDE = Object.freeze({
  rest: 40, pull: 4500, pulled: [1.4, 3.2], caught: 1.8, built: 2.4, freed: 2.6, deep: 700, comes: .8, goes: .6,
  rides: 9, looks: .8, shutters: 1, veils: [.35, .9], unveils: .35,
});

// The way from one distance to another, with the speed (m/s, towards the end) it has at first and none in the end, never
// past the end. Takes 0 to 1 of those seconds.
function glide(from, to, speed, seconds) {
  const way = to - from, first = clamp(-speed * seconds, -3 * Math.abs(way), 3 * Math.abs(way));
  return t => from + way * t * t * (3 - 2 * t) + first * t * (1 - t) ** 2;
}

export function createRide() {
  const windows = createDoor(RIDE.shutters);
  let phase = 'none', t = 0, down = true, crossed = false, pulls = 1, high = null, wide = null;   // t: 0 to 1; in the ride, seconds
  const ride = {
    // Of the cabin: `open` from 0 (its shutters are closed) to 1. Shut, or with the lift's own tube outside, neither world shows.
    windows,
    off: 0,   // m between the craft and where the lift takes it
    aside: 0,   // m between the craft and the middle of the tube
    get phase() { return phase; },
    get active() { return phase !== 'none'; },
    get descending() { return down; },
    // The share of the light on the craft that is the lift's own: 1 between the worlds.
    get share() { return phase === 'none' || phase === 'pull' ? 0 : phase === 'catch' ? smoothstep(t, .55, 1) : phase === 'free' ? 1 - smoothstep(t, 0, 1) : 1; },
    // How far the lift has closed round the craft.
    get built() { return phase === 'build' ? t : phase === 'ride' ? 1 : phase === 'free' ? Math.max(0, 1 - t / RIDE.goes) : 0; },
    // m that it still has to come up from the deep, or has gone back there.
    get away() { return RIDE.deep * (phase === 'pull' ? 1 : phase === 'catch' ? 1 - smoothstep(t, 0, RIDE.comes) : phase === 'free' ? smoothstep(t, RIDE.goes, 1) : 0); },
    // How far the lift's own tube has taken the place of the world's: 1 when nothing of either world can be seen.
    get hides() { return phase === 'build' ? smoothstep(t, ...RIDE.veils) : phase === 'ride' ? 1 : phase === 'free' ? 1 - smoothstep(t, 0, RIDE.unveils) : 0; },
    get sealed() { return phase === 'ride'; },
    // The page may change world now.
    get between() { return ride.sealed && !crossed; },
    // 0 under the crater, 1 at the shaft.
    get way() {
      const gone = phase === 'ride' ? smootherstep(t, 0, RIDE.rides) : phase === 'free' ? 1 : 0;
      return down ? gone : 1 - gone;
    },
    // km under the crater's floor.
    get depth() { return lerp(SHAFT_KM.lift - ride.off / 1000, SHAFT_KM.roof + ride.off / 1000, ride.way); },
    // away: m between the craft and where the lift takes it, toward: m/s at which it comes. aside: m from the middle of the
    // tube, inward: m/s towards it.
    start(descending, away, toward, aside = 0, inward = 0) {
      down = descending;
      phase = 'pull';
      t = 0;
      crossed = false;
      pulls = clamp(aside / RIDE.pull, ...RIDE.pulled);
      high = glide(ride.off = away, RIDE.rest, toward, pulls);
      wide = glide(ride.aside = aside, 0, Math.max(0, inward), pulls);   // caught, it goes no farther out
      windows.open = 0;
      windows.want = false;
    },
    crossed() { crossed = true; },
    stop() { phase = 'none'; windows.open = 0; },
    update(dt) {
      if (phase === 'pull') {
        t = Math.min(1, t + dt / pulls);
        ride.off = high(t);
        ride.aside = wide(t);
        if (t === 1) next('catch');
      } else if (phase === 'catch') {
        t = Math.min(1, t + dt / RIDE.caught);
        if (t === 1) next('build');
      } else if (phase === 'build') {
        t = Math.min(1, t + dt / RIDE.built);
        if (t === 1) next('ride');
      } else if (phase === 'ride') {
        // It stands until the page has changed world. Then it goes, slowly at first and slowly at last.
        if (crossed) t += dt;
        windows.want = t > RIDE.looks && t < RIDE.rides - RIDE.shutters;
        if (t >= RIDE.rides && windows.open === 0) next('free');
      } else if (phase === 'free') {
        t = Math.min(1, t + dt / RIDE.freed);
        if (t === 1) next('none');
      }
      windows.update(dt);
    },
  };
  function next(name) { phase = name; t = 0; }
  return ride;
}
