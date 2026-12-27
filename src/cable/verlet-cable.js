// A cable on the Verlet rope: hangs between two points the host may move, sways in the wind, lies on a floor and comes
// down when an end lets go. No physics engine. It has the links and the profile createThreeCableView draws.
import {Quaternion, Vector3} from 'three';
import {CABLE_PRESETS} from './cable.js';
import {createVerletRope, resolveContact, UP} from './verlet-rope.js';

export const VERLET_CABLE_DEFAULTS = Object.freeze({
  gravity: 9.82,        // m/s2
  segments: 8,
  slack: 1.015,         // length as a share of the span
  floor: -Infinity,     // m: height it lies down on
  friction: .35,        // of that floor
  iterations: 10,
  damping: .006,        // share of the speed lost in 1/120 s
  bendStiffness: .12,
  tear: 1.25,           // stretched to this share of its length it lets go of its second end
});
const WIND = {drag: .5 * 1.225 * 1.2, gust: .5, hertz: .35, phase: .7};    // half air density x drag coefficient; swing, pace and phase along the cable of a gust
const STILL = 1e-5, REST_SECONDS = .5;                                    // m a frame; s without moving more, after which it sleeps
const X = new Vector3(1, 0, 0);

// from, to: its two ends, Vector3. Move them and call step(): the ends follow.
export function createVerletCable({from, to, preset = 'rope', ...options}) {
  const profile = CABLE_PRESETS[preset], o = {...VERLET_CABLE_DEFAULTS, ...options};
  if (!profile) throw Error('Unknown cable preset: ' + preset);
  for (const [name, value] of Object.entries(o)) {
    if (!(name in VERLET_CABLE_DEFAULTS)) throw Error('Unknown Verlet cable option: ' + name);
    if (typeof value !== 'number' || Number.isNaN(value)) throw Error(`Verlet cable ${name} must be a number`);
  }
  const span = from.distanceTo(to), {segments} = o;
  if (!(span > 0) || !(o.slack >= 1) || !Number.isInteger(segments) || segments < 2) throw Error('A Verlet cable needs two apart ends, slack from 1 and at least two segments');
  // Hung as the shallow parabola of its length, so that it starts at rest. Upright, it bows to a side.
  const along = to.clone().sub(from).divideScalar(span), down = UP.clone().negate();
  down.addScaledVector(along, -down.dot(along));
  if (down.lengthSq() < 1e-6) down.set(1, 0, 0).addScaledVector(along, -along.x);
  const sag = span * Math.sqrt(3 * (o.slack - 1) / 8), points = Array.from({length: segments + 1}, (_, i) => {
    const t = i / segments;
    return from.clone().lerp(to, t).addScaledVector(down.normalize(), 4 * sag * t * (1 - t));
  });
  const rope = createVerletRope({
    points, gravity: [0, -o.gravity, 0], iterations: o.iterations, damping: o.damping, bendStiffness: o.bendStiffness, radius: profile.radius, selfCollision: false,
    collide: o.floor === -Infinity ? null : (position, previous) => { const depth = o.floor + profile.radius - position.y; if (depth > 0) resolveContact(position, previous, UP, depth, o.friction); },
  });
  const ends = [from, to], held = [true, true], seen = ends.map(end => end.clone()), before = rope.points.map(p => p.clone()), length = span * o.slack, push = new Vector3(), way = new Vector3();
  const links = Array.from({length: segments}, () => ({length: length / segments, body: {position: new Vector3(), quaternion: new Quaternion()}}));
  rope.pin(0, from);
  rope.pin(segments, to);
  let time = 0, still = 0;
  function pose() {
    links.forEach(({body}, i) => {
      const a = rope.points[i], b = rope.points[i + 1];
      body.position.addVectors(a, b).multiplyScalar(.5);
      body.quaternion.setFromUnitVectors(X, way.subVectors(b, a).normalize());
    });
  }
  pose();
  const cable = {
    links, profile, points: rope.points, length,
    get resting() { return still >= REST_SECONDS; },
    // end 0 or 1 comes loose.
    release(end) { if (!held[end]) return; held[end] = false; rope.pin(end ? segments : 0, null); still = 0; },
    // wind: null or {x, z, speed, gust}, m/s, as in the core environment. Costs nothing while it rests in still air.
    step(dt, wind = null) {
      if (ends.some((end, i) => held[i] && !end.equals(seen[i]))) still = 0;
      ends.forEach((end, i) => seen[i].copy(end));
      const blowing = wind?.speed > 0;
      if (dt <= 0 || (cable.resting && !blowing)) return;
      time += dt;
      if (blowing) for (let i = 1; i < segments; i++) {
        const strength = 1 + (wind.gust ?? 0) * WIND.gust * Math.sin(time * WIND.hertz * 2 * Math.PI + i * WIND.phase + from.x);
        push.set(wind.x, 0, wind.z).multiplyScalar(strength);
        rope.impulse(i, push.multiplyScalar(push.length() * WIND.drag * 2 * profile.radius / profile.massPerMetre * dt));
      }
      rope.step(dt);
      if (held[0] && held[1] && from.distanceTo(to) > length * o.tear) cable.release(1);
      let moved = 0;
      rope.points.forEach((p, i) => { moved = Math.max(moved, p.distanceToSquared(before[i])); before[i].copy(p); });
      still = moved < STILL * STILL ? still + dt : 0;
      pose();
    },
  };
  return cable;
}
