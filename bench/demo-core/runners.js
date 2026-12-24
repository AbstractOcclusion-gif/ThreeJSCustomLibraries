// Arcs that stay: each leaves a high-voltage head, lands on the liquid metal and wanders over it as in a plasma ball,
// until it is drawn too long, snaps, and another one strikes.
import {MathUtils, Vector3} from 'three';

const FOOT = {turn: 2.2, land: .5, glow: .85};                // how fast its wandering changes course; s between two ripples it makes; its light on the metal between flashes
const DYING = .22;                                   // s an arc takes to go out once it snaps
// source(foot, last): the head an arc to that foot would leave, or null: {at (Vector3, live or fresh), id}; last: the id it
// leaves now. pace: rad/s over the metal; reach: units it can be drawn to. onLand(foot, strength), onSnap(foot);
// onTouch(index, foot, strength): every frame, for each of the `many` that stands.
export function createRunners({arcs, many, seconds, wait, pace, reach, surface, source, onLand, onSnap, onTouch}) {
  const {randFloat} = MathUtils, runners = Array.from({length: many}, () => ({arc: null, foot: new Vector3(), way: new Vector3(), wish: new Vector3(), id: null, pause: randFloat(0, wait[1]), land: 0}));
  const aim = v => v.set(randFloat(-1, 1), randFloat(-1, 1), randFloat(-1, 1)).normalize();
  function begin(r) {
    aim(r.foot).multiplyScalar(surface);
    aim(r.way);
    aim(r.wish);
    const from = source(r.foot, null);
    if (!from || from.at.distanceTo(r.foot) > reach) { r.pause = .05; return; }
    r.id = from.id;
    r.land = 0;
    r.arc = arcs.strike(from.at, r.foot, randFloat(...seconds), {held: true, surface});
    onLand(r.foot, 1);
  }
  return {
    // power: of the core, 0 to 1: at night they rest longer.
    update(dt, power) {
      runners.forEach((r, index) => {
        if (!r.arc) { if ((r.pause -= dt * (.25 + power)) <= 0) begin(r); return; }
        if (r.arc.left <= 0) { r.arc = null; r.pause = randFloat(...wait); return; }
        if (Math.random() < dt * .7) aim(r.wish);
        r.way.lerp(r.wish, 1 - Math.exp(-FOOT.turn * dt)).addScaledVector(r.foot, -r.way.dot(r.foot) / r.foot.lengthSq());
        r.foot.addScaledVector(r.way, pace * surface * dt).setLength(surface);
        const from = source(r.foot, r.id);
        if (from) { r.id = from.id; r.arc.start.copy(from.at); }
        r.arc.end.copy(r.foot);
        if (r.arc.left > DYING && (!from || from.at.distanceTo(r.foot) > reach)) { r.arc.left = DYING; onSnap(r.foot); }
        if ((r.land += dt) > FOOT.land) { r.land = 0; onLand(r.foot, .22); }
        onTouch(index, r.foot, Math.min(1, r.arc.left / DYING) * (FOOT.glow + r.arc.flash));
      });
    },
  };
}
