import * as C from 'cannon-es';
import {createFixedStep} from '../../src/core/index.js';
import {GRAVITY} from './dust.js';

export const SCALE = 1.8; // of a real 8.8 m whale, so that it shows from the air
// Metres at true size, in the model's own space: y up, head towards +z, nose at the origin. ball: x, y, z, radius.
const TRUE_SIZE = [
  {name: 'head', mass: 34, balls: [[0, 0.1, -0.75, 0.62], [0, 0.1, -1.7, 0.82], [0, 0.1, -2.6, 0.88], [1.4, -0.6, -2.6, 0.18], [-1.4, -0.6, -2.6, 0.18], [2.2, -0.75, -3.1, 0.14], [-2.2, -0.75, -3.1, 0.14]]},
  {name: 'chest', mass: 20, balls: [[0, 0.12, -3.5, 0.9]], joint: [0, 0.1, -3, 0.24]},
  {name: 'waist', mass: 16, balls: [[0, 0.1, -4.6, 0.78], [0, 1.5, -4.1, 0.2], [0, 2.4, -4.6, 0.14]], joint: [0, 0.1, -4.02, 0.3]},
  {name: 'tail', mass: 9, balls: [[0, -0.05, -6, 0.55], [0, -0.22, -6.7, 0.42]], joint: [0, 0.02, -5.71, 0.42]},
  {name: 'stem', mass: 4, balls: [[0, -0.6, -7.6, 0.26]], joint: [0, -0.39, -7.06, 0.5]},
  {name: 'fluke', mass: 3, balls: [[0, -1, -8.2, 0.16], [0.6, -1.2, -8.5, 0.1], [-0.6, -1.2, -8.5, 0.1], [1.1, -1.4, -8.75, 0.09], [-1.1, -1.4, -8.75, 0.09]], joint: [0, -0.99, -8.1, 0.6]},
];
const sized = (list) => list.map((v) => v * SCALE);
const LIMP = TRUE_SIZE.map((part) => ({...part, balls: part.balls.map(sized), joint: part.joint && [...sized(part.joint.slice(0, 3)), part.joint[3]]}));
// The balls that throw a shadow: body and joint, large ones only.
export const SHADOW = [['head', 0], ['head', 1], ['head', 2], ['chest', 0], ['waist', 0], ['tail', 0], ['tail', 1], ['fluke', 0]];
const TWIST = 0.12,
  DROP = {height: 36, lean: 1.7, nose: -0.3, spin: [0.1, 0.15, 0.12]},
  GROUND = {friction: 0.62, bounce: 0.22, sample: 4},
  CALM = {linear: 0.02, angular: 0.34, speed: 24, turn: 6}, // damping, and limits that keep a squeezed joint sane
  SAUCER = {radius: 5.3, thickness: 1.1, sides: 18},
  BLAST = {push: 9, lift: 1.4, reach: 15, below: 48};

// A limp whale: six rigid parts on cone joints, over ground given as height(x, z) in metres.
export function createWhaleBody(height, onImpact = () => {}) {
  const world = new C.World({gravity: new C.Vec3(0, -GRAVITY, 0), allowSleep: true}),
    fixed = createFixedStep(),
    flesh = new C.Material(),
    soil = new C.Material(),
    parts = {};
  world.solver.iterations = 24;
  world.addContactMaterial(new C.ContactMaterial(flesh, soil, {friction: GROUND.friction, restitution: GROUND.bounce}));
  const floor = new C.Body({type: C.Body.STATIC, material: soil, shape: new C.Plane()});
  const saucer = new C.Body({type: C.Body.KINEMATIC, shape: new C.Cylinder(SAUCER.radius, SAUCER.radius, SAUCER.thickness, SAUCER.sides), collisionResponse: true});
  world.addBody(floor);
  const rest = {};
  for (const {name, mass, balls} of LIMP) {
    const centre = balls[0].slice(0, 3);
    if (name === 'head') centre[2] = -1.8 * SCALE;
    const body = new C.Body({mass, material: flesh, linearDamping: CALM.linear, angularDamping: CALM.angular, sleepSpeedLimit: 0.12, sleepTimeLimit: 1.5});
    for (const [x, y, z, r] of balls) body.addShape(new C.Sphere(r), new C.Vec3(x - centre[0], y - centre[1], z - centre[2]));
    body.addEventListener('collide', ({contact, body: other}) => {
      if (other !== floor) return;
      const speed = Math.abs(contact.getImpactVelocityAlongNormal());
      if (speed > 0.7) onImpact(body.position, speed, mass);
    });
    rest[name] = new C.Vec3(...centre);
    parts[name] = body;
    world.addBody(body);
  }
  const along = new C.Vec3(0, 0, 1);
  LIMP.forEach(({name, joint}, i) => {
    if (!joint) return;
    const before = LIMP[i - 1].name,
      pivot = new C.Vec3(...joint.slice(0, 3));
    world.addConstraint(
      new C.ConeTwistConstraint(parts[before], parts[name], {
        pivotA: pivot.vsub(rest[before]),
        pivotB: pivot.vsub(rest[name]),
        axisA: along,
        axisB: along,
        angle: joint[3],
        twistAngle: TWIST,
        collideConnected: false,
      }),
    );
  });
  const normal = new C.Vec3(),
    up = new C.Vec3(0, 0, 1),
    push = new C.Vec3(),
    list = Object.values(parts);
  function layFloor() {
    const {x, z} = parts.waist.position,
      d = GROUND.sample;
    normal.set(height(x - d, z) - height(x + d, z), 2 * d, height(x, z - d) - height(x, z + d));
    normal.normalize();
    floor.position.set(x, height(x, z), z);
    floor.quaternion.setFromVectors(up, normal);
    floor.aabbNeedsUpdate = true;
  }
  function limit(v, most) {
    const l = v.length();
    if (l > most) v.scale(most / l, v);
  }
  const api = {
    parts,
    rest,
    floor,
    get asleep() {
      return list.every((b) => b.sleepState === C.Body.SLEEPING);
    },
    drop() {
      const q = new C.Quaternion();
      q.setFromEuler(DROP.nose, 0.6, DROP.lean, 'YXZ');
      const base = height(0, 0) + DROP.height;
      for (const name in parts) {
        const b = parts[name];
        // Turn about the middle of the body.
        q.vmult(rest[name].vsub(rest.waist), b.position);
        b.position.y += base;
        b.quaternion.copy(q);
        b.velocity.setZero();
        b.angularVelocity.set(...DROP.spin);
        b.wakeUp();
      }
      for (const b of list) b.angularVelocity.cross(b.position.vsub(parts.waist.position), b.velocity);
      fixed.reset();
      layFloor();
    },
    // craft: {position, velocity, power} in this frame, or null when it is far away.
    update(dt, craft) {
      if (craft) {
        saucer.position.copy(craft.position);
        saucer.velocity.copy(craft.velocity);
        if (!saucer.world) world.addBody(saucer);
        // The downwash runs out along the ground, and takes a limp whale with it.
        for (const b of list) {
          push.set(b.position.x - craft.position.x, 0, b.position.z - craft.position.z);
          const r = push.length(),
            drop = craft.position.y - b.position.y;
          if (drop < 0 || drop > BLAST.below || craft.power < 0.02) continue;
          const force = craft.power * Math.exp(-r / BLAST.reach);
          if (force < 0.02) continue;
          b.wakeUp();
          push.scale((BLAST.push * force * b.mass) / Math.max(r, 0.5), push);
          push.y = BLAST.lift * force * b.mass;
          b.force.vadd(push, b.force);
          push.copy(b.force);
          b.blast = b.blast ?? new C.Vec3();
          b.blast.copy(push);
        }
      } else if (saucer.world) world.removeBody(saucer);
      layFloor();
      fixed.advance(dt, (step) => {
        for (const b of list) if (b.blast) b.force.copy(b.blast);
        world.step(step);
        for (const b of list) {
          limit(b.velocity, CALM.speed);
          limit(b.angularVelocity, CALM.turn);
        }
      });
      for (const b of list) {
        b.blast = null;
        b.force.setZero();
      }
    },
  };
  return api;
}
