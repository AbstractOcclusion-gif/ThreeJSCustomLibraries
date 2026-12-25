// The lift between the two worlds, as plain numbers: when it comes for a craft in Tycho's tube, how it takes it down or
// up inside itself, and when the page may change world, with nothing of either in sight.
import {MathUtils} from 'three';
import {createDoor} from './iris.js';

const {clamp, smoothstep} = MathUtils;
// Metres and seconds. length: of the well; above, under: where a craft rests before the upper and the lower hatch. The
// way between the two in the tube is longer than the well: nobody can tell, and light rings that pass faster than this would flicker.
export const RIDE = Object.freeze({
  length: 1500, above: 24, under: 46,
  caught: 2, built: 2, freed: 2.2, hatch: .9,
  deep: 700, comes: .8, goes: .55, enters: .6,   // m it comes from and goes to, along the tube; share of `caught` when it is there, of `freed` when it leaves,
  // and of `built` when the eye comes near, to ride inside
  speed: 250, thrust: 170, least: 6,
  shutAfter: 90, openBefore: 330,   // m from a hatch: it shuts behind a craft that far, and opens before one that near
});

const OPENS = RIDE.hatch / RIDE.built;   // share of `built` in which the hatch opens

export function createRide() {
  const upper = createDoor(RIDE.hatch), lower = createDoor(RIDE.hatch);
  let phase = 'none', t = 0, down = true, crossed = false, from = 0, speedIn = 0, speed = 0;
  // m from the craft up to the upper hatch, and down to the lower one: below 0 it is beyond.
  const ride = {
    upper, lower, up: 0, down: 0,
    get phase() { return phase; },
    get active() { return phase !== 'none'; },
    get descending() { return down; },
    get speed() { return speed; },
    // The share of the light on the craft that is the lift's own: 1 between the worlds.
    get share() { return phase === 'none' ? 0 : phase === 'catch' ? smoothstep(t, .55, 1) : phase === 'free' ? 1 - smoothstep(t, 0, 1) : 1; },
    // How far the lift has closed round the craft.
    // Its car waits for the hatch to open, and is back before that shuts.
    get built() { return phase === 'build' ? Math.max(0, (t - OPENS) / (1 - OPENS)) : phase === 'ride' ? 1 : phase === 'free' ? Math.max(0, 1 - t / RIDE.goes) : 0; },
    // m that the lift itself still has to come, or has gone, along the tube.
    get away() { return RIDE.deep * (phase === 'catch' ? 1 - smoothstep(t, 0, RIDE.comes) : phase === 'free' ? smoothstep(t, RIDE.goes, 1) : 0); },
    // Both hatches are shut behind and before it: neither world can be seen.
    get sealed() { return phase === 'ride' && upper.open === 0 && lower.open === 0; },
    // The page may change world now.
    get between() { return ride.sealed && !crossed; },
    // m the eye has above and below the craft before a hatch; 0: it rides inside the well.
    get room() { return phase === 'free' || phase === 'catch' || (phase === 'build' && t < RIDE.enters) ? (down === (phase === 'free') ? RIDE.under : RIDE.above) - 2 : 0; },
    // 0 under the crater, 1 at the shaft.
    get way() { return phase === 'none' ? 0 : clamp(ride.up / (ride.up + ride.down), 0, 1); },
    // away: m between the craft and the hatch it comes to; toward: m/s at which it comes.
    start(descending, away, toward) {
      down = descending;
      phase = 'catch';
      t = speed = 0;
      crossed = false;
      from = away;
      speedIn = toward;
      upper.open = lower.open = 0;
      upper.want = lower.want = false;
      set(away);
    },
    crossed() { crossed = true; },
    stop() { phase = 'none'; upper.open = lower.open = 0; },
    update(dt) {
      if (phase === 'none') return;
      const near = down ? upper : lower;
      if (phase === 'catch') {
        t = Math.min(1, t + dt / RIDE.caught);
        // From its own speed to rest, never past the place where it rests.
        const rest = down ? RIDE.above : RIDE.under, way = rest - from, pull = clamp(-speedIn * RIDE.caught, -3 * Math.abs(way), 3 * Math.abs(way));
        const s = t * t * (3 - 2 * t);
        set(from + way * s + pull * t * (1 - t) ** 2);
        if (t === 1) next('build');
      } else if (phase === 'build') {
        near.want = true;
        t = Math.min(1, t + dt / RIDE.built);
        if (t === 1) next('ride');
      } else if (phase === 'ride') {
        const behind = down ? ride.up : ride.down, ahead = down ? ride.down : ride.up, end = down ? RIDE.under : RIDE.above;
        const gone = behind + (down ? RIDE.above : RIDE.under), left = ahead + end, waits = !crossed && left < gone;
        speed = Math.max(RIDE.least, Math.min(RIDE.speed, Math.sqrt(2 * RIDE.thrust * gone), waits ? RIDE.speed : Math.sqrt(2 * RIDE.thrust * left)));
        const step = Math.min(speed * dt, left);
        // Until the other world is ready the well goes on for as long as it takes.
        ride.up += down ? step : waits ? 0 : -step;
        ride.down += down ? (waits ? 0 : -step) : step;
        const far = down ? lower : upper;
        near.want = behind < RIDE.shutAfter;
        far.want = crossed && ahead < RIDE.openBefore;
        if (ahead + end <= 1e-6) { speed = 0; next('free'); }
      } else {
        t = Math.min(1, t + dt / RIDE.freed);
        if (t > RIDE.goes) upper.want = lower.want = false;
        if (t === 1) next('none');
      }
      upper.update(dt);
      lower.update(dt);
    },
  };
  function next(name) { phase = name; t = 0; }
  // A craft that is not in the well yet, this far from the hatch it comes to.
  function set(away) {
    ride.up = down ? -away : RIDE.length + away;
    ride.down = down ? RIDE.length + away : -away;
  }
  return ride;
}
