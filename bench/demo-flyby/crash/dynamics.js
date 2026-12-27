import * as C from 'cannon-es';
import * as T from 'three';
import {ActiveBodySolver} from '../../../src/destruction/active-solver.js';
import {createSurroundCollider} from '../../../src/terrain/colliders.js';
import {parts, joints, makeJoints} from './airframe.js';

const gravity = 9.81,
  groundPatch = {size: 160, cell: 4},
  maxDebrisSpeed = 54;
const vec = (v) => new C.Vec3(v.x, v.y, v.z);
const point = (v) => new T.Vector3(v.x, v.y, v.z);
const rotation = (q) => new T.Quaternion(q.x, q.y, q.z, q.w);
const clampSpeed = (v, max) => {
  if (v.lengthSquared() > max * max) v.scale(max / v.length(), v);
};

// Instantiate only at impact. Compound proxies stay bolted to the cabin
// until the destruction solver releases their joints.
export function simulateWreck(sim, first, scenery, camera, onHit, profile) {
  const layout = profile?.parts ?? parts;
  const world = new C.World({gravity: new C.Vec3(0, -gravity, 0), allowSleep: true});
  world.solver = new ActiveBodySolver();
  world.solver.iterations = 8;
  world.defaultContactMaterial.friction = 0.47;
  world.defaultContactMaterial.restitution = 0.12;
  const breakUnder = makeJoints(layout),
    free = new Map(),
    shapes = new Map();
  const hull = new C.Body({
    mass: Object.values(layout).reduce((sum, part) => sum + part.mass, 0),
    position: vec(sim.pos),
    velocity: vec(sim.vel),
    angularDamping: 0.55,
    linearDamping: 0.21,
  });
  hull.position.addScaledVector(first.depth + 0.025, vec(first.normal), hull.position);
  hull.quaternion.copy(sim.q);
  hull.angularVelocity.copy(sim.rate.clone().applyQuaternion(sim.q));
  const add = (key, half, center) => {
    const shape = new C.Box(new C.Vec3(...half));
    shapes.set(shape, key);
    hull.addShape(shape, new C.Vec3(...center));
  };
  for (const [key, def] of Object.entries(layout)) {
    if (profile || key !== 'gear') add(key, def.half, def.center);
  }
  if (!profile) {
    for (const x of [-1.4, 1.4]) add('gear', [0.1, 0.23, 0.22], [x, -1.08, -0.61]);
    add('gear', [0.09, 0.22, 0.21], [0, -1.08, -2.48]);
    add('tail', [1.96, 0.09, 0.43], [0, -0.03, 4.14]);
    add('tail', [0.1, 0.68, 0.44], [0, 0.8, 4.86]);
  }
  world.addBody(hull);
  const bodies = [hull];
  let patch,
    buildings = [];
  function ground() {
    if (patch) world.removeBody(patch.body);
    patch = createSurroundCollider({...groundPatch, heightAt: scenery.clearance, center: hull.position});
    world.addBody(patch.body);
    for (const body of buildings) world.removeBody(body);
    buildings = scenery.buildings?.bodies(hull.position, groundPatch.size / 2) ?? [];
    for (const body of buildings) world.addBody(body);
  }
  ground();
  const soft =
    !first.rejected && !first.building && first.key === 'gear' && !first.wet && first.closing < 3.7 && first.speed < 55;
  if (soft) {
    world.defaultContactMaterial.friction = 0.075;
    hull.linearDamping = 0.49;
    hull.angularDamping = 0.95;
  }
  const detach = (key, hit) => {
    const {center, half, mass} = layout[key];
    const arm = hull.quaternion.vmult(new C.Vec3(...center));
    const b = new C.Body({
      mass,
      shape: new C.Box(new C.Vec3(...half)),
      position: hull.position.vadd(arm),
      linearDamping: 0.37,
      angularDamping: 0.39,
    });
    b.quaternion.copy(hull.quaternion);
    hull.getVelocityAtWorldPoint(b.position, b.velocity);
    const side = Math.sign(center[0]),
      kick = Math.min(9, 2 + hit.closing * 0.2);
    b.velocity.scale(0.78, b.velocity);
    b.velocity.vadd(hull.quaternion.vmult(new C.Vec3(side * kick, 0, Math.sign(center[2]) * kick * 0.35)), b.velocity);
    b.velocity.y = Math.max(b.velocity.y, kick * (key === 'gear' ? 0.26 : 0.84));
    b.angularVelocity.copy(hull.angularVelocity);
    b.angularVelocity.vadd(new C.Vec3(side ? 2 : -4, side * 2.7, side * 4.3 + 1), b.angularVelocity);
    for (const [shape, id] of shapes)
      if (id === key) {
        hull.removeShape(shape);
        shapes.delete(shape);
      }
    hull.mass -= mass;
    hull.updateMassProperties();
    world.addBody(b);
    bodies.push(b);
    free.set(key, b);
  };
  let age = 0,
    lastHit = -1,
    pending;
  function impact(hit) {
    const broken = breakUnder(hit, rotation(hull.quaternion));
    for (const key of broken) detach(key, hit);
    if (broken.length || age - lastHit > 0.18) {
      onHit(hit, broken, point(hull.velocity), soft && free.size === 0);
      lastHit = age;
    }
  }
  // Resolve the initial impulse once, before the next Cannon step. Cap
  // post-crumple speed so a thin wing cannot cross the field in a single tick.
  const inward = hull.velocity.dot(first.normal);
  if (inward < 0) hull.velocity.addScaledVector(-inward * (soft ? 1 : 1.13), vec(first.normal), hull.velocity);
  if (!soft) {
    hull.velocity.scale(first.wet ? 0.49 : 0.7, hull.velocity);
    const arm = first.point.clone().sub(sim.pos);
    const torque = arm.cross(first.normal).multiplyScalar(Math.min(1.7, 0.19 + first.closing * 0.045));
    torque.add(new T.Vector3(-Math.min(3, first.speed * 0.032), 0, 0).applyQuaternion(sim.q));
    hull.angularVelocity.vadd(vec(torque), hull.angularVelocity);
  }
  clampSpeed(hull.velocity, maxDebrisSpeed);
  impact(first);
  hull.addEventListener('collide', ({contact: c, body}) => {
    if (body !== patch.body && body.mass !== 0) return;
    const closing = Math.abs(c.getImpactVelocityAlongNormal());
    if (closing < 4 || closing <= (pending?.closing ?? 0)) return;
    const a = c.bi === hull;
    pending = {
      key: shapes.get(a ? c.si : c.sj) ?? 'cabin',
      normal: point(c.ni).multiplyScalar(a ? -1 : 1),
      point: point(hull.position).add(point(a ? c.ri : c.rj)),
      closing,
      wet: false,
      speed: hull.velocity.length(),
    };
  });
  const sample = new T.Vector3();
  function float(b, dt) {
    if (b.position.y > Math.max(10, first.point.y + 10) || b.sleepState === C.Body.SLEEPING) return;
    sample.copy(b.position);
    const water = scenery.height(sample, camera);
    if (water <= scenery.clearance(sample.x, sample.z)) return;
    const draft = b === hull ? 0.85 : 0.35;
    const depth = water + draft - sample.y;
    if (depth <= 0) return;
    const wet = Math.min(1, depth / draft);
    b.velocity.y += dt * Math.min(55, (depth * gravity) / draft);
    b.velocity.scale(Math.exp(-dt * wet * 2.6), b.velocity);
    b.angularVelocity.scale(Math.exp(-dt * wet * 2.1), b.angularVelocity);
  }
  return {
    free,
    hull,
    soft,
    get age() {
      return age;
    },
    advance(dt) {
      age += dt;
      if (patch.inset(hull.position.x, hull.position.z) < 28) ground();
      for (const b of bodies) {
        float(b, dt);
        clampSpeed(b.angularVelocity, 9);
        clampSpeed(b.velocity, maxDebrisSpeed);
      }
      world.step(dt);
      if (pending) {
        impact(pending);
        pending = null;
      }
      sim.pos.copy(hull.position);
      sim.q.copy(hull.quaternion);
      sim.vel.copy(hull.velocity);
      sim.speed = sim.vel.length();
      sim.rpm = 0;
      sim.buffet = 0;
      sim.rate.set(0, 0, 0);
    },
    pose(groups) {
      for (const key of ['cabin', ...joints]) {
        const m = groups[key],
          b = free.get(key);
        m.quaternion.copy((b ?? hull).quaternion);
        if (b) m.position.copy(b.position);
        else m.position.fromArray(layout[key].center).applyQuaternion(m.quaternion).add(hull.position);
      }
    },
  };
}
