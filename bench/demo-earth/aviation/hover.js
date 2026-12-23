import {Euler, MathUtils} from 'three';
import {STEP} from '../../demo-flyby/physics.mjs';
import {makeHoverPilot} from '../../demo-flyby/fleet.js';

const attitude = new Euler(0, 0, 0, 'YXZ');
const {clamp} = MathUtils;
const approachHeight = 24, landingPower = 0.39;
const surveySpeed = 30; // m/s with Auto engaged
export function startHover(f, craft) {
  f.helicopter = craft;
  f.hover = makeHoverPilot();
  f.aim = surveySpeed;
  f.pitch = 0;
  f.sim.q.setFromEuler(attitude.set(0, -f.heading, 0));
  f.hover.reset(f.sim);
  f.sim.rpm = 0.42;
}

// Keep Journey's route, guide, fixed-step collision and rebasing. The
// underlying Flyby controller owns inertia, collective, steering and gusts.
export function stepHover(f, stick) {
  const {sim, controls, air, helicopter} = f;
  air.step(sim, STEP, f.time);
  if (f.auto) {
    const delta = f.course - f.heading;
    controls.roll = clamp(Math.atan2(Math.sin(delta), Math.cos(delta)) * 1.8, -1, 1);
    controls.pitch = (f.aim / helicopter.speed) * Math.max(0, Math.cos(delta));
    const climb = clamp((f.alt - sim.pos.y) * 0.65, -helicopter.climb, helicopter.climb);
    controls.power = 0.5 + 0.5 * climb / helicopter.climb;
  } else {
    controls.roll = clamp(stick.x, -1, 1);
    controls.pitch = clamp(stick.y, -1, 1);
    controls.power = 0.5 + 0.5 * clamp(stick.throttle, -1, 1);
    // A held tablet button has no analogue travel. Ease down on final
    // when hovering, retaining full descent in forward flight.
    if (sim.pos.y - f.ground < approachHeight && Math.hypot(sim.vel.x, sim.vel.z) < 3)
      controls.power = Math.max(landingPower, controls.power);
  }
  f.hover.advance(sim, STEP, controls, air, helicopter);
  attitude.setFromQuaternion(sim.q, 'YXZ');
  f.heading = -attitude.y;
  f.pitch = attitude.x;
  f.bank = -attitude.z;
  f.time += STEP;
}
