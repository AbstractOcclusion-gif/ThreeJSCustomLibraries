import * as T from 'three';
import {strip} from './airfield.js';

const {clamp, damp} = T.MathUtils;
// Game limits in metres and m/s. Check both skids against the same roof.
const setups = {
  helicopter: {height: 1.55, halfX: 1.02, halfZ: 1.42, maxSink: 3.3, side: 3.6},
  drone: {height: 0.099, halfX: 0.22, halfZ: 0.18, maxSink: 2.9, side: 2.8},
  ufo: {height: 1.88, halfX: 1.85, halfZ: 1.85, maxSink: 4, side: 5},
  cessna: {height: 1.31, halfX: 1.4, halfZ: 1.3, maxSink: 3.7, side: 5, rotate: 41, maxSpeed: 59},
  jet: {height: 2.21, halfX: 2.25, halfZ: 3.6, maxSink: 4.2, side: 6, rotate: 55, maxSpeed: 88},
};
export function makeLanding(sim, scenery) {
  const angles = new T.Euler(0, 0, 0, 'YXZ');
  let type = 'cessna',
    s = setups.cessna,
    grounded = false,
    roll = 0,
    heading = 0,
    roof = null,
    assist = '',
    pitch = 0;
  const base = (x, z) => scenery.clearance(x, z);
  const surface = (x, z) => scenery.buildings?.surface(x, z);
  const deck = () => surface(sim.pos.x, sim.pos.z);
  const gap = () => sim.pos.y - s.height - Math.max(0, deck()?.y ?? -Infinity, base(sim.pos.x, sim.pos.z));
  function reset(id = type) {
    type = id;
    s = setups[id];
    grounded = false;
    assist = '';
    roof = null;
    roll = 0;
    pitch = 0;
  }
  function settle() {
    sim.rate.setScalar(0);
    sim.g = 1;
    sim.loss = sim.alpha = sim.slip = sim.buffet = 0;
    sim.stall = false;
    sim.q.setFromEuler(angles.set(pitch, heading, 0, 'YXZ'));
    sim.vel.set(-Math.sin(heading) * roll, 0, -Math.cos(heading) * roll);
    sim.speed = roll;
    // Rotate about the main wheels, not the centre of mass.
    const axle = type === 'jet' ? 1.26 : -0.61;
    sim.pos.y = (roof?.top ?? base(sim.pos.x, sim.pos.z)) + s.height * Math.cos(pitch) + axle * Math.sin(pitch);
  }
  function accept(hit) {
    if (
      hit.wet ||
      hit.key !== 'gear' ||
      hit.wall ||
      hit.normal.y < 0.982 ||
      hit.closing > s.maxSink ||
      sim.vel.y < -s.maxSink ||
      sim.vel.y > 1.2
    )
      return false;
    angles.setFromQuaternion(sim.q, 'YXZ');
    if (Math.abs(angles.z) > 0.17 || angles.x < -0.105 || angles.x > 0.24) return false;
    const cos = Math.cos(angles.y),
      sin = Math.sin(angles.y);
    const lateral = sim.vel.x * cos - sim.vel.z * sin;
    const forward = -sim.vel.z * cos - sim.vel.x * sin;
    if (s.rotate) {
      if (hit.building || Math.abs(lateral) > s.side || forward < -1 || forward > s.maxSpeed) return false;
    } else if (Math.hypot(lateral, forward) > s.side) return false;
    const b = hit.building;
    if (b && (b.rise > 0 || b.obstacle)) return false;
    const {x, z} = sim.pos;
    if (!b && base(x, z) <= 0) return false;
    for (const a of [-s.halfX, s.halfX])
      for (const c of [-s.halfZ, s.halfZ]) {
        const px = x + a * cos + c * sin,
          pz = z - a * sin + c * cos;
        if (b) {
          if (surface(px, pz)?.building !== b) return false;
        } else if (Math.abs(base(px, pz) - base(x, z)) > s.halfX * 0.17) return false;
      }
    heading = angles.y;
    pitch = 0;
    roll = s.rotate ? Math.max(0, forward) : 0;
    grounded = true;
    assist = '';
    roof = b;
    settle();
    return true;
  }
  function startRunway() {
    sim.pos.set(strip.x, strip.y, strip.z + strip.length / 2 - 60);
    heading = 0;
    roll = 0;
    grounded = true;
    roof = null;
    pitch = 0;
    sim.rpm = 0;
    settle();
  }
  function command() {
    if (assist) {
      assist = '';
      return;
    }
    if (grounded) assist = s.rotate ? 'roll' : 'rise';
    else if (!s.rotate) assist = 'sink';
  }
  function prepare(input) {
    if (
      Math.abs(input.pitch) + Math.abs(input.roll) + Math.abs(input.yaw) > 0.14 ||
      (!s.rotate && Math.abs(input.power - 0.5) > 0.055)
    )
      assist = '';
    input.precision = false;
    if (s.rotate) {
      if (assist === 'climb') {
        const v = Math.max(sim.speed, 32);
        const incidence = clamp((1180 / (v * v) - 0.166) / 4.75, -0.025, 0.16);
        const climb = clamp((65 - gap()) * 0.25, 0, 7);
        const travel =
          0.204 + 0.22 * (1 - T.MathUtils.smoothstep(v, 30, 78)) + 0.24 * (1 - T.MathUtils.smoothstep(v, 31, 48));
        angles.setFromQuaternion(sim.q, 'YXZ');
        input.pitch = clamp(
          incidence / travel + (incidence + climb / v - angles.x) * 2.1 - 0.47 * sim.rate.x,
          -0.4,
          0.63,
        );
        input.roll = clamp(angles.z * 1.1 + 0.19 * sim.rate.z, -0.6, 0.6);
        if (gap() > 60) assist = '';
      }
      return;
    }
    const agl = gap();
    if (assist === 'rise' && agl > 5) assist = '';
    if (assist === 'sink') {
      if (agl > 42 || agl < -0.1) {
        assist = '';
        return;
      }
      input.power = 0.5 - 0.5 * (0.06 + (0.94 * clamp(agl * 0.48 + 0.72, 0.72, 3.8)) / setupsClimb[type]);
    } else if (assist === 'rise') input.power = 0.5 + 0.5 * (0.06 + (0.94 * 4.5) / setupsClimb[type]);
    else if (agl < 12) input.precision = true;
  }
  // Returns true if the ground constraint advanced this tick.
  function advance(dt, input) {
    if (!grounded) return false;
    if (!s.rotate) {
      if (input.power > 0.54) {
        grounded = false;
        roof = null;
        return false;
      }
      sim.rpm = damp(sim.rpm, 0.37, 4, dt);
    } else {
      if (assist === 'roll') input.power = 1;
      sim.rpm = damp(sim.rpm, input.power, 2.4, dt);
      const accel = (type === 'jet' ? 10 : 7.8) * sim.rpm - 0.00062 * roll * roll - (input.power < 0.23 ? 3.7 : 0.56);
      roll = Math.max(0, roll + dt * accel);
      heading += (dt * input.yaw * Math.min(0.66, roll * 0.075)) / (1 + 0.038 * roll);
      sim.rudder = input.yaw;
      sim.vel.set(-Math.sin(heading) * roll, 0, -Math.cos(heading) * roll);
      const previous = base(sim.pos.x, sim.pos.z);
      sim.pos.addScaledVector(sim.vel, dt);
      const next = base(sim.pos.x, sim.pos.z);
      // Release the wheel constraint at drop-offs and shorelines. Keep the
      // previous altitude so the impact detector can see the next contact.
      if (next <= 0 || Math.abs(next - previous) > 0.17 * roll * dt + 1e-5) {
        grounded = false;
        assist = '';
        sim.speed = roll;
        sim.time += dt;
        return true;
      }
      const pull = assist === 'roll' ? 1 : Math.max(0, input.pitch);
      pitch = damp(pitch, roll > s.rotate * 0.86 ? pull * 0.16 : 0, 4, dt);
      if (roll >= s.rotate && pitch > 0.09) {
        settle();
        sim.pos.y += 0.035;
        sim.vel.y = 2 + roll * 0.049;
        sim.elevator = 0.26;
        grounded = false;
        assist = assist === 'roll' ? 'climb' : '';
        return true;
      }
    }
    sim.time += dt;
    settle();
    return true;
  }
  return {
    reset,
    accept,
    prepare,
    advance,
    command,
    startRunway,
    gap,
    get height() {
      return s.height;
    },
    get grounded() {
      return grounded;
    },
    get assist() {
      return assist;
    },
    get action() {
      return assist === 'climb'
        ? 'Take control'
        : assist
          ? 'Cancel'
          : grounded
            ? s.rotate
              ? 'Take off'
              : 'Lift off'
            : !s.rotate &&
                gap() < 40 &&
                base(sim.pos.x, sim.pos.z) > 0 &&
                !deck()?.building.rise &&
                !deck()?.building.obstacle
              ? 'Land'
              : null;
    },
    get status() {
      if (grounded)
        return s.rotate
          ? roll > 1
            ? 'Roll · ' + Math.round(roll * 3.6) + ' km/h · Rotate at ' + Math.round(s.rotate * 3.6)
            : 'Parked · Ready for takeoff'
          : 'Landed · ' + (roof?.site?.name ?? (roof ? 'Rooftop' : 'Ground'));
      if (assist === 'climb') return 'Climbing · Move stick to take control';
      if (assist === 'rise') return 'Lifting off';
      const agl = gap();
      if (agl > 36 || agl < -0.1) return '';
      const b = deck()?.building;
      return (
        (assist === 'sink' ? 'Landing · ' : '') +
        (b?.site
          ? 'Pad ' + b.site.code
          : b
            ? b.rise
              ? 'Pitched roof'
              : b.obstacle
                ? 'Obstacle'
                : 'Rooftop'
            : base(sim.pos.x, sim.pos.z) > 0
              ? 'Ground'
              : 'Water') +
        ' · ' +
        Math.max(0, agl).toFixed(1) +
        ' m'
      );
    },
  };
}
const setupsClimb = {helicopter: 14, drone: 11, ufo: 68};

export function makeContactShadow(scene, scenery) {
  const mesh = new T.Mesh(
    new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {opacity: {value: 0}},
      vertexShader:
        'varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 p;uniform float opacity;void main(){gl_FragColor=vec4(.025,.037,.06,opacity*pow(max(0.,1.-dot(p,p)),1.6));}',
    }),
  );
  scene.add(mesh);
  return {
    update(sim, id, agl, hide) {
      mesh.visible = !hide && agl < 26;
      if (!mesh.visible) return;
      const {x, z} = sim.pos,
        b = scenery.buildings?.surface(x, z);
      const y = b?.y ?? scenery.clearance(x, z);
      if (y <= 0 || b?.building.rise) {
        mesh.visible = false;
        return;
      }
      const width = {drone: 0.36, ufo: 6, jet: 6, helicopter: 3, cessna: 4}[id] ?? 3;
      const r = width + 0.17 * Math.max(0, agl);
      mesh.position.set(x, y + 0.075, z);
      mesh.scale.set(r, 1, r * (id === 'jet' ? 1.5 : 1));
      mesh.material.uniforms.opacity.value = 0.57 * Math.exp(-agl * 0.135);
    },
    dispose() {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}
