// The elevator between the two worlds, as plain numbers: when it comes for a craft in Tycho's tube, how it closes round it,
// and when the page may change world. The craft itself rests; the tube goes by.
import {MathUtils} from 'three';
import {createDoor} from './iris.js';

const {clamp, smoothstep} = MathUtils;
// Metres and seconds. rest: where a craft comes to rest, over the depth where the lift takes it from above, and under the
// roof where it takes it from below. deep: how far down the tube the lift comes from and goes back to; comes, goes: share
// of `caught` when it is there, and of `freed` when it leaves.
// lasts: the ride at least, before it brakes; looks: into the ride, the shutters open; shutters: how long they take.
// At this speed the tube's rings of light go by less than twice a second: faster would flicker.
export const RIDE = Object.freeze({
  rest: 40, caught: 2, built: 2.4, freed: 2.6, deep: 700, comes: .8, goes: .6,
  lasts: 6, looks: .6, shutters: 1, speed: 6500, thrust: 3200,
});

export function createRide() {
  const windows = createDoor(RIDE.shutters);
  let phase = 'none', t = 0, down = true, crossed = false, from = 0, speedIn = 0, speed = 0;   // t: 0 to 1; in the ride, seconds
  const ride = {
    // Of the cabin: `open` from 0 (its shutters are closed) to 1. Shut, or with the lift's own tube outside, neither world shows.
    windows,
    off: 0,   // m between the craft and where the lift takes it
    get phase() { return phase; },
    get active() { return phase !== 'none'; },
    get descending() { return down; },
    get speed() { return speed; },
    // The share of the light on the craft that is the lift's own: 1 between the worlds.
    get share() { return phase === 'none' ? 0 : phase === 'catch' ? smoothstep(t, .55, 1) : phase === 'free' ? 1 - smoothstep(t, 0, 1) : 1; },
    // How far the lift has closed round the craft.
    get built() { return phase === 'build' ? t : phase === 'ride' ? 1 : phase === 'free' ? Math.max(0, 1 - t / RIDE.goes) : 0; },
    // m that it still has to come up from the deep, or has gone back there.
    get away() { return RIDE.deep * (phase === 'catch' ? 1 - smoothstep(t, 0, RIDE.comes) : phase === 'free' ? smoothstep(t, RIDE.goes, 1) : 0); },
    // The cabin is closed: neither world can be seen.
    get sealed() { return phase === 'ride'; },
    // The page may change world now.
    get between() { return ride.sealed && !crossed; },
    // Whether the eye rides inside the cabin.
    get inside() { return ride.built > 0; },
    // 0 under the crater, 1 at the shaft.
    get way() {
      const gone = phase === 'ride' ? clamp(t / (RIDE.lasts + RIDE.speed / RIDE.thrust), 0, 1) : phase === 'free' ? 1 : 0;
      return down ? gone : 1 - gone;
    },
    // away: m between the craft and where the lift takes it; toward: m/s at which it comes.
    start(descending, away, toward) {
      down = descending;
      phase = 'catch';
      t = speed = 0;
      crossed = false;
      from = ride.off = away;
      speedIn = toward;
      windows.open = 0;
      windows.want = false;
    },
    crossed() { crossed = true; },
    stop() { phase = 'none'; windows.open = 0; },
    update(dt) {
      if (phase === 'catch') {
        t = Math.min(1, t + dt / RIDE.caught);
        // From its own speed to rest, never past the place where it rests.
        const way = RIDE.rest - from, pull = clamp(-speedIn * RIDE.caught, -3 * Math.abs(way), 3 * Math.abs(way));
        ride.off = from + way * t * t * (3 - 2 * t) + pull * t * (1 - t) ** 2;
        if (t === 1) next('build');
      } else if (phase === 'build') {
        t = Math.min(1, t + dt / RIDE.built);
        if (t === 1) next('ride');
      } else if (phase === 'ride') {
        t += dt;
        // Until the other world is ready the tube goes on for as long as it takes.
        const brakes = crossed && t > RIDE.lasts;
        speed = clamp(speed + (brakes ? -dt : dt) * RIDE.thrust, 0, RIDE.speed);
        windows.want = t > RIDE.looks && !(brakes && speed < RIDE.thrust * RIDE.shutters);
        if (brakes && speed === 0 && windows.open === 0) next('free');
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
