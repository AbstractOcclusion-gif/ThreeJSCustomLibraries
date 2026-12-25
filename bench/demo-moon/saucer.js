// How the UFO is flown and seen, the same in both worlds. A saucer has no front: ahead is where the eye looks, and the stick
// goes by the picture. It flies with Flyby's hover pilot (demo-flyby/fleet.js), whose heading is turned at once to
// wherever the stick points. Only the pilot turns the view; the craft leans the way it goes, and never has to turn first.
// In the craft's own axes: metres, x east, y up, z south.
import {MathUtils, Quaternion, Vector3} from 'three';

const {clamp, damp} = MathUtils;
// lens: degrees; opens: degrees a second; distance, near, far: m from the eye to the craft; pitch: rad that the eye looks down.
// aim: how far over the craft it looks, rad. ease: how fast the eye goes to its own distance until the pilot sets one.
export const SAUCER_VIEW = Object.freeze({lens: 72, opens: 22, distance: 44, near: 13, far: 400, pitch: .32, least: -1.2, most: 1.35, aim: .13, ease: 1.1, ride: 24, follow: 5});
// Looking up or down by more than this from the usual pitch, ahead leads up or down too: straight at the ends of the view.
const LEVEL = .2;
const LEAN = 9;              // per second: how fast it leans the other way
const WISH = .01;            // of the stick: below it nothing is asked for
const UP = new Vector3(0, 1, 0);
// The angle at which ahead climbs, rad, below 0 down.
export function climbOf(pitch) {
  const {pitch: usual, least, most} = SAUCER_VIEW, off = pitch - usual, beyond = Math.max(0, Math.abs(off) - LEVEL);
  return -Math.sign(off) * beyond / ((off > 0 ? most - usual : usual - least) - LEVEL) * Math.PI / 2;
}

// dives: whether looking down or up leads there too. Without it ahead is always level, and only the buttons go up and down.
export function createSaucer({dives = true} = {}) {
  const view = {yaw: 0, pitch: SAUCER_VIEW.pitch, distance: SAUCER_VIEW.distance}, lean = new Quaternion(), wanted = new Quaternion(), turn = new Quaternion();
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
      lean.identity();
    },
    carry: () => ({pitch: view.pitch, distance: view.distance, face: face - view.yaw}),
    look(x, y) { view.yaw += x; view.pitch = clamp(view.pitch + y, SAUCER_VIEW.least, SAUCER_VIEW.most); },
    zoom(change) { easing = false; view.distance = clamp(view.distance * Math.exp(change), SAUCER_VIEW.near, SAUCER_VIEW.far); },
    // The stick (x to the right, y ahead) and the up and down buttons, into the pilot's `input`. turn: the pilot's rate.
    // Returns how much of up or down that asks for, -1 to 1.
    steer(dt, {x, y, lift}, input, rate) {
      const climb = dives ? climbOf(view.pitch) : 0, ahead = y * Math.cos(climb), up = clamp(lift + y * Math.sin(climb), -1, 1), strength = Math.min(1, Math.hypot(x, ahead));
      const wish = strength > WISH ? view.yaw + Math.atan2(-x, ahead) : heading, by = Math.atan2(Math.sin(wish - heading), Math.cos(wish - heading));
      heading += by;
      Object.assign(input, {yaw: by / (rate * dt), pitch: strength, roll: 0, power: .5 + .5 * up});
      if (easing) view.distance = damp(view.distance, SAUCER_VIEW.distance, SAUCER_VIEW.ease, dt);
      return up;
    },
    // Held by the lift: it asks for nothing, and the eye comes near.
    rest(dt, input) {
      Object.assign(input, {yaw: 0, pitch: 0, roll: 0, power: .5});
      view.distance = damp(view.distance, SAUCER_VIEW.ride, SAUCER_VIEW.follow, dt);
      easing = true;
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
