import {shortFinal} from './final.js';
import {Euler, Vector3} from 'three';
import {STEP} from '../../demo-flyby/physics.mjs';
import {makeLanding} from '../../demo-flyby/landing.js';
import {makeHoverPilot} from '../../demo-flyby/fleet.js';
import {createRotor} from '../../demo-flyby/rotor.js';
import {descent} from '../../demo-flyby/crash/vehicle.js';
import {approach, approaches} from '../../demo-flyby/crash/approaches.js';

// Search the Collioure collision grid, independent of decorative LOD.
export function ordinaryRoof(buildings) {
  for (let z = 280; z <= 1200; z += 40)
    for (let x = -600; x <= 380; x += 40)
      for (const b of buildings.near(x, z)) {
        if (b.site || b.rise || b.obstacle || b.top < 5 || Math.min(b.w, b.d) < 3.8) continue;
        let clear = true;
        for (let i = -3; i <= 3; i++)
          for (let j = -3; j <= 3; j++) if (buildings.surface(b.x + i, b.z + j)?.building !== b) clear = false;
        if (clear) return {...b, angle: b.angle || 0};
      }
  return null;
}
export function pilot(sim, air, scenery, aircraft, crash) {
  const landing = makeLanding(sim, scenery),
    hover = makeHoverPilot(),
    rotor = createRotor();
  const input = {pitch: 0, roll: 0, yaw: 0, power: 0, shear: 0};
  const parked = () => landing.grounded && aircraft.vehicle?.id === 'helicopter' && !crash.active;
  let guidance = null;
  let remainder = 0,
    trial = null;
  function reset() {
    remainder = 0;
    guidance = null;
    trial = null;
    crash.reset();
    rotor.reset();
    landing.reset(aircraft.craft?.id ?? 'cessna');
    air.last = -1;
  }
  function launch(code, site) {
    reset();
    crash.select(aircraft.craft);
    sim.reset(new Vector3(535, 230, 1020), air.mean, 0);
    sim.jet = aircraft.jet;
    const craft = aircraft.vehicle;
    if (code === 'here') {
      sim.pos.copy(site.start);
      const {x, z} = sim.pos;
      const floor = Math.max(site.ground(x, z), site.buildings.surface(x, z)?.y ?? 0);
      sim.q.setFromEuler(new Euler(craft ? 0 : 0.04, -site.heading, 0, 'YXZ'));
      if (craft) {
        sim.pos.y = floor + landing.height + (craft.id === 'drone' ? 4 : 12);
        hover.reset(sim);
        return 50;
      }
      sim.pos.y = Math.max(floor + 22, Math.min(floor + 110, sim.pos.y));
      sim.speed = aircraft.jet ? 85 : 51;
      sim.vel.set(0, 0, -sim.speed).applyQuaternion(sim.q);
      sim.rpm = 0.28;
      return 28;
    }
    if (code === 'final') {
      guidance = shortFinal(sim, landing, aircraft.jet);
      return 0;
    }
    if (code in approaches) {
      approach(sim, code, scenery, air.mean);
      if (craft) {
        trial = descent(code, craft);
        sim.q.setFromEuler(new Euler(trial.tilt, 0, trial.lean, 'YXZ'));
        sim.pos.y =
          Math.max(0, scenery.ground(sim.pos.x, sim.pos.z)) +
          (code === 'wheelTest' ? 3.3 : Math.abs(trial.drop) * 1.12 + 3);
        hover.reset(sim);
        sim.vel.set(0, trial.drop, -trial.forward * craft.speed);
        return 50;
      }
      if (code === 'wheelTest') {
        sim.pos.y = scenery.clearance(sim.pos.x, sim.pos.z) + landing.height + 0.47;
        sim.vel.set(0, -1.15, aircraft.jet ? -56 : -39);
        sim.q.setFromEuler(new Euler(0.054, 0, 0, 'YXZ'));
        return 0;
      }
      return 18;
    }
    if (code === 'runway') {
      landing.startRunway();
      return 0;
    }
    const pad =
      code === 'ordinary'
        ? ordinaryRoof(scenery.buildings)
        : scenery.buildings.pads.find((p) => p.site.code === code);
    if (pad) {
      sim.pos.set(pad.x, pad.top + landing.height + (craft.id === 'drone' ? 3 : 8), pad.z);
      sim.q.setFromAxisAngle(new Vector3(0, 1, 0), pad.angle);
    } else if (code === 'rain') {
      sim.pos.set(180, 152, 1120);
    } else sim.q.setFromAxisAngle(new Vector3(0, 1, 0), 0.97);
    if (craft) {
      hover.reset(sim);
      return 50;
    }
    sim.speed = aircraft.jet ? 130 : 68;
    sim.vel.set(0, 0, -sim.speed).applyQuaternion(sim.q);
    return 64;
  }
  function advance(dt, command, env, slow) {
    remainder += dt * (crash.slow && slow ? 0.34 : 1);
    let debris = 0;
    while (remainder + 1e-10 >= STEP) {
      remainder -= STEP;
      if (crash.active) {
        crash.step(STEP);
        debris += STEP;
        continue;
      }
      air.update(sim, STEP, env);
      env.time += STEP;
      Object.assign(input, command, {shear: air.shear, jet: aircraft.jet});
      if (Math.abs(input.pitch) + Math.abs(input.roll) + Math.abs(input.yaw) > 0.13) {
        trial = null;
        guidance = null;
      }
      if (input.power > 0.12) guidance = null;
      if (guidance) guidance(input);
      landing.prepare(input);
      if (parked()) rotor.step(STEP, input);
      const grounded = landing.grounded;
      if (!landing.advance(STEP, input)) {
        if (aircraft.vehicle) hover.advance(sim, STEP, input, air, aircraft.vehicle, trial);
        else sim.advance(STEP, input, air.vel);
      }
      if (crash.check(landing)) {
        remainder = 0;
        break;
      }
      if (landing.grounded) guidance = null;
      if (!grounded && landing.grounded && aircraft.vehicle) {
        trial = null;
        hover.reset(sim);
      }
    }
    return debris;
  }
  return {
    get final() {
      return !!guidance;
    },
    takeControl() {
      guidance = null;
    },
    advance,
    launch,
    input,
    landing,
    rotor,
    parked,
    alignHover: () => hover.align(sim),
    reset,
    hover() {
      if (landing.assist) landing.command();
      trial = null;
      hover.reset(sim);
    },
  };
}
