// How the UFO is flown and seen, the same in both worlds. A saucer has no front: ahead is where the eye looks, and the stick
// goes by the picture, always level: only the buttons go up and down. It flies with Flyby's hover pilot
// (demo-flyby/fleet.js), whose heading is turned at once to wherever the stick points. Only the pilot turns the view; the craft leans the way it goes, and never has to turn first.
// In the craft's own axes: metres, x east, y up, z south.
import {MathUtils, Quaternion, Vector3} from 'three';
import {WELL} from '../demo-core/layout.js';

const {clamp, damp} = MathUtils;
// lens: degrees; opens: degrees a second; distance, near, far: m from the eye to the craft; pitch: rad that the eye looks down.
// aim: how far over the craft it looks, rad. ease: how fast the eye goes to its own distance until the pilot sets one.
export const SAUCER_VIEW = Object.freeze({lens: 72, opens: 22, distance: 44, near: 13, far: 400, pitch: .32, least: -1.2, most: 1.35, aim: .13, ease: 1.1});
const LEAN = 9;              // per second: how fast it leans the other way
// Seconds from rest to all that the stick asks for, and back to rest: nothing jumps off, nothing stops dead.
const GATHERS = 2.2, EASES = .8;
const share = (dt, more) => dt / (more ? GATHERS : EASES);
const HELD = WELL.radius - 5;   // m from the eye to the craft at most, in the lift: inside its well
const WISH = .01;            // of the stick: below it nothing is asked for
const UP = new Vector3(0, 1, 0);

export function createSaucer() {
  const view = {yaw: 0, pitch: SAUCER_VIEW.pitch, distance: SAUCER_VIEW.distance}, lean = new Quaternion(), wanted = new Quaternion(), turn = new Quaternion();
  const push = {x: 0, y: 0, lift: 0};   // the stick and the buttons as the craft follows them
  let heading = 0, face = 0, easing = true;   // heading: of the pilot; face: how the craft itself stands turned, which nothing changes
  return {
    view,
    // A new flight. The axes it is counted in face the way the eye looks. seen: carry() of the craft it takes over from.
    reset(seen) {
      Object.assign(view, {yaw: 0, pitch: SAUCER_VIEW.pitch, distance: SAUCER_VIEW.distance});
      face = 0;
      if (seen) ({pitch: view.pitch, distance: view.distance, face} = seen);
      heading = 0;
      easing = true;
      Object.assign(push, {x: 0, y: 0, lift: 0});
      lean.identity();
    },
    carry: () => ({pitch: view.pitch, distance: view.distance, face: face - view.yaw}),
    look(x, y) { view.yaw += x; view.pitch = clamp(view.pitch + y, SAUCER_VIEW.least, SAUCER_VIEW.most); },
    zoom(change) { easing = false; view.distance = clamp(view.distance * Math.exp(change), SAUCER_VIEW.near, SAUCER_VIEW.far); },
    // The stick (x to the right, y ahead) and the up and down buttons, into the pilot's `input`. turn: the pilot's rate.
    // Returns how much of up or down has gathered so far, -1 to 1.
    steer(dt, {x, y, lift}, input, rate) {
      const more = x * push.x + y * push.y >= 0 && Math.hypot(x, y) > Math.hypot(push.x, push.y), left = Math.hypot(x - push.x, y - push.y), step = Math.min(1, share(dt, more) / Math.max(left, 1e-9));
      push.x += (x - push.x) * step;
      push.y += (y - push.y) * step;
      const most = share(dt, lift * push.lift >= 0 && Math.abs(lift) > Math.abs(push.lift));
      push.lift += clamp(lift - push.lift, -most, most);
      const strength = Math.min(1, Math.hypot(push.x, push.y));
      const wish = strength > WISH ? view.yaw + Math.atan2(-push.x, push.y) : heading, by = Math.atan2(Math.sin(wish - heading), Math.cos(wish - heading));
      heading += by;
      Object.assign(input, {yaw: by / (rate * dt), pitch: strength, roll: 0, power: .5 + .5 * push.lift});
      if (easing) view.distance = damp(view.distance, SAUCER_VIEW.distance, SAUCER_VIEW.ease, dt);
      return push.lift;
    },
    // Held by the lift: it asks for nothing. The eye stays where the pilot has it, if it fits in the well.
    rest(dt, input) {
      if (view.distance > HELD) view.distance = damp(view.distance, HELD, SAUCER_VIEW.ease, dt);
      Object.assign(input, {yaw: 0, pitch: 0, roll: 0, power: .5});
      Object.assign(push, {x: 0, y: 0, lift: 0});
    },
    // How the craft stands, from the pilot's own attitude, into `out`.
    pose(dt, attitude, out) {
      wanted.copy(attitude).multiply(turn.setFromAxisAngle(UP, -heading));
      lean.slerp(wanted, 1 - Math.exp(-LEAN * dt));
      return out.copy(lean).multiply(turn.setFromAxisAngle(UP, face));
    },
    // The same for its lamps, which shine where the eye looks.
    lamps: out => out.copy(lean).multiply(turn.setFromAxisAngle(UP, view.yaw)),
    // Which way the eye looks, level.
    ahead: out => out.set(-Math.sin(view.yaw), 0, -Math.cos(view.yaw)),
    // Where the eye is, and how far down it looks, rad.
    eye: out => out.set(Math.sin(view.yaw) * Math.cos(view.pitch), Math.sin(view.pitch), Math.cos(view.yaw) * Math.cos(view.pitch)).multiplyScalar(view.distance),
    get down() { return view.pitch - SAUCER_VIEW.aim * Math.min(1, Math.cos(view.pitch)); },
  };
}
