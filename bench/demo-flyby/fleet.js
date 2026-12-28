import {addGear} from './alloy.js';
import * as T from 'three';

// Only the development server and the private offline build resolve these.
export const sources = {
  helicopter: '/flyby/animated_civilian_helicopter.glb',
  drone: '/flyby/s9_drone.glb',
  ufo: '/flyby/bob_lazar_ufo.glb',
};
export const jetSource = '/flyby/f-14_tomcat_top_gun_gear_up_downloadable.glb';
const specs = {
  jet: {
    name: 'F-14',
    yaw: Math.PI / 2,
    scale: 0.0764,
    origin: [148, 85, 29.7],
    frame: {preview: 20, flight: 27, width: 17},
  },
  helicopter: {
    name: 'Helicopter',
    yaw: -Math.PI / 2,
    scale: 4.7,
    origin: [-0.28, 0.93, 0.023],
    frame: {preview: 17, flight: 21, width: 16},
    speed: 57,
    climb: 22,
    lift: 3.4,
    turn: 0.89,
    bank: 0.48,
    response: 1.55,
    drift: 0.21,
  },
  drone: {
    name: 'S9 drone',
    yaw: Math.PI,
    scale: 0.072,
    origin: [0.03, -0.12, -0.23],
    frame: {preview: 1.65, flight: 2.45, width: 1.5},
    speed: 32,
    climb: 16,
    lift: 5.5,
    turn: 1.85,
    bank: 0.56,
    response: 3.7,
    drift: 0.31,
  },
  ufo: {
    name: 'UFO',
    yaw: 0,
    scale: 5.7,
    origin: [0, 0, 0],
    frame: {preview: 16, flight: 20, width: 15},
    speed: 185,
    climb: 68,
    turn: 1.52,
    bank: 0.26,
    response: 2.55,
    drift: 0.018,
  },
};
const liftAxis = new T.Vector3(0, 1, 0),
  xAxis = new T.Vector3(1, 0, 0);
const p = new T.Vector3();
function freezeMesh(mesh, transform) {
  const g = mesh.geometry.clone();
  if (mesh.isSkinnedMesh) {
    // Bake the supplied neutral skin. The two rotor pivots are driven
    // independently so the FBX presentation track cannot move the cabin.
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      mesh.getVertexPosition(i, p);
      pos.setXYZ(i, p.x, p.y, p.z);
    }
    g.deleteAttribute('skinIndex');
    g.deleteAttribute('skinWeight');
    g.computeVertexNormals();
  }
  g.applyMatrix4(new T.Matrix4().multiplyMatrices(transform, mesh.matrixWorld));
  g.computeBoundingSphere();
  const m = new T.Mesh(g, mesh.material);
  m.name = mesh.name;
  return m;
}
export function prepareVehicle(id, {scene}) {
  const spec = specs[id],
    model = new T.Group(),
    spinners = [];
  model.name = id;
  scene.updateMatrixWorld(true);
  const transform = new T.Matrix4()
    .makeRotationY(spec.yaw)
    .multiply(new T.Matrix4().makeScale(spec.scale, spec.scale, spec.scale))
    .multiply(new T.Matrix4().makeTranslation(...spec.origin.map((x) => -x)));
  function pivot(name, axis, rate) {
    const node = scene.getObjectByName(name);
    const mount = new T.Group();
    mount.position.copy(node.getWorldPosition(new T.Vector3()).applyMatrix4(transform));
    model.add(mount);
    spinners.push({mount, axis, rate});
    return mount;
  }
  const main = id === 'helicopter' && pivot('Blades_01', liftAxis, 35);
  const tail = id === 'helicopter' && pivot('Screw_02', xAxis, -143);
  const propellers = new Map();
  if (id === 'drone')
    for (const [i, name] of ['Circle002', 'Circle003', 'Circle004', 'Circle005'].entries()) {
      propellers.set(name, pivot(name, liftAxis, [178, -178, 178, -178][i]));
    }
  scene.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const m = freezeMesh(mesh, transform);
    let mount = propellers.get(mesh.parent.name);
    if (main && ['Object_28', 'Object_42', 'Object_48'].includes(mesh.name)) mount = main;
    if (tail && mesh.name === 'Object_38') mount = tail;
    if (id === 'ufo') {
      m.material.metalness = 0.47;
      m.material.roughness = 0.36;
    }
    if (mount) {
      m.position.copy(mount.position).negate();
      if (id === 'drone' || mesh.name === 'Object_28' || mesh.name === 'Object_38') {
        m.material = mesh.material.clone();
        m.material.transparent = true;
        m.material.opacity = 0.62;
        m.material.depthWrite = false;
        m.material.side = T.DoubleSide;
        m.material.forceSinglePass = true;
      }
    }
    (mount || model).add(m);
  });
  const gear = id === 'jet' ? addGear(model) : null;
  const running = new T.Group();
  running.name = 'running';
  model.add(running);
  if (id === 'ufo') {
    const lights = new T.InstancedMesh(
      new T.SphereGeometry(0.078, 8, 5),
      new T.MeshBasicMaterial({color: new T.Color(0.17, 2, 3), toneMapped: false}),
      24,
    );
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI) / 12;
      lights.setMatrixAt(i, new T.Matrix4().makeTranslation(5.66 * Math.cos(a), -0.515, 5.66 * Math.sin(a)));
    }
    lights.userData.trim = true;
    running.add(lights);
  }
  return {
    id,
    ...spec,
    model,
    gear,
    sound: new T.Vector3(),
    update(dt, sim) {
      for (const {mount, axis, rate} of spinners) mount.rotateOnAxis(axis, dt * rate * (0.68 + 0.46 * sim.rpm));
      running.rotation.y += dt * (0.6 + sim.rpm);
    },
  };
}

// Fly-by-wire velocity control. A centred stick and half collective hold
// station. Inertia, gust response, bank and turn rate vary by vehicle.
export function makeHoverPilot() {
  const angles = new T.Euler(0, 0, 0, 'YXZ'),
    target = new T.Vector3();
  const {damp, clamp} = T.MathUtils;
  let heading = 0,
    pitch = 0,
    roll = 0;
  function align(sim) {
    angles.setFromQuaternion(sim.q, 'YXZ');
    heading = angles.y;
    pitch = angles.x;
    roll = angles.z;
  }
  return {
    align,
    reset(sim) {
      align(sim);
      pitch = angles.x;
      roll = angles.z;
      sim.vel.setScalar(0);
      sim.rate.setScalar(0);
      sim.speed = sim.buffet = sim.alpha = sim.loss = 0;
      sim.stall = false;
    },
    advance(sim, dt, input, air, craft, trial) {
      // lift: how quickly the vertical speed follows the stick, per second.
      const {turn, bank, speed, response, climb, drift, lift = response} = craft;
      const axis = input.power * 2 - 1;
      const vertical = Math.abs(axis) < 0.06 ? 0 : (Math.sign(axis) * (Math.abs(axis) - 0.06)) / 0.94;
      const forward = trial ? trial.forward : input.pitch;
      const lateral = input.strafe && !trial ? input.roll * speed * 0.52 : 0;
      const yawRate = (input.yaw - (input.strafe ? 0 : input.roll)) * turn;
      heading += yawRate * dt;
      const tilt = trial?.tilt ?? -forward * bank * 0.65;
      const lean = trial?.lean ?? -input.roll * bank;
      const nextPitch = damp(pitch, tilt, response * 2.2, dt),
        nextRoll = damp(roll, lean, response * 2.2, dt);
      sim.rate.set((nextPitch - pitch) / dt, yawRate, (nextRoll - roll) / dt);
      pitch = nextPitch;
      roll = nextRoll;
      sim.q.setFromEuler(angles.set(pitch, heading, roll, 'YXZ'));
      const scale =
        input.precision && !trial ? 0.13 + 0.87 * Math.pow(Math.max(Math.abs(forward), Math.abs(input.roll)), 3) : 1;
      const horizontal = scale * speed * forward * (forward < 0 ? 0.45 : 1);
      const sin = Math.sin(heading),
        cos = Math.cos(heading);
      target.set(
        -sin * horizontal + cos * lateral * scale,
        trial?.drop ?? vertical * (input.precision ? Math.min(climb, 4.4) : climb),
        -cos * horizontal - sin * lateral * scale,
      );
      if (!trial && !input.precision) target.addScaledVector(p.subVectors(air.vel, air.mean), drift);
      const oldY = sim.vel.y;
      // A landing trial keeps the single response it was tuned with.
      const follow = 1 - Math.exp(-response * dt),
        rise = trial ? follow : 1 - Math.exp(-lift * dt);
      sim.vel.x += (target.x - sim.vel.x) * follow;
      sim.vel.y += (target.y - sim.vel.y) * rise;
      sim.vel.z += (target.z - sim.vel.z) * follow;
      sim.pos.addScaledVector(sim.vel, dt);
      sim.g = 1 + (sim.vel.y - oldY) / (dt * 9.81);
      sim.rpm = damp(sim.rpm, clamp(0.42 + Math.abs(forward) * 0.3 + Math.max(0, vertical) * 0.27, 0, 1), 3, dt);
      sim.time += dt;
      sim.speed = sim.vel.length();
      sim.alpha = 0;
      sim.buffet = 0;
      sim.stall = false;
    },
  };
}
