import * as T from 'three';
import {createStressGraph} from '../../../src/destruction/stress-graph.js';

// Coordinates measured on the prepared GLB in metres. The boxes are compact
// collision proxies. Joint capacities and masses are gameplay tuning.
export const parts = {
  cabin: {center: [0, 0, 0], half: [0.64, 0.78, 1.58], mass: 670},
  port: {center: [-3.45, 0.84, -0.59], half: [2.83, 0.13, 0.73], mass: 91, limit: 19500},
  starboard: {center: [3.45, 0.84, -0.59], half: [2.83, 0.13, 0.73], mass: 91, limit: 19500},
  engine: {center: [0, -0.16, -2.8], half: [0.59, 0.53, 0.73], mass: 204, limit: 47500},
  tail: {center: [0, 0.16, 3.98], half: [0.29, 0.42, 1.36], mass: 112, limit: 38500},
  gear: {center: [0, -1, -1.34], half: [1.44, 0.29, 1.13], mass: 82, limit: 11000},
};
export const joints = Object.keys(parts).slice(1);
const probes = [
  ['port', -6.3, 0.73, -1.05],
  ['port', -6.3, 0.73, 0.02],
  ['starboard', 6.3, 0.73, -1.05],
  ['starboard', 6.3, 0.73, 0.02],
  ['engine', 0, 0, -3.62],
  ['engine', 0, -1.27, -3.31],
  ['engine', 0, 1.27, -3.31],
  ['gear', -1.4, -1.31, -0.61],
  ['gear', 1.4, -1.31, -0.61],
  ['gear', 0, -1.3, -2.48],
  ['tail', 0, 1.5, 5.4],
  ['tail', 0, -0.34, 4.95],
  ['tail', 2, -0.12, 4.35],
  ['tail', -2, -0.12, 4.35],
  ['cabin', 0, -0.78, 0],
  ['cabin', 0, 0.94, -0.6],
].map(([key, ...xyz]) => ({key, local: new T.Vector3(...xyz)}));

export function makeDetector(scenery, camera, samples = probes) {
  const p = new T.Vector3(),
    arm = new T.Vector3(),
    normal = new T.Vector3(),
    offset = new T.Vector3();
  const surface = (dx, dz) =>
    scenery.height(offset.copy(p).addScaledVector(axisX, dx).addScaledVector(axisZ, dz), camera);
  const axisX = new T.Vector3(1, 0, 0),
    axisZ = new T.Vector3(0, 0, 1);
  const buildings = scenery.buildings;
  return (sim, rolling = false) => {
    const terrain = !rolling && sim.pos.y <= Math.max(24, scenery.clearance(sim.pos.x, sim.pos.z)) + 14;
    const nearby = buildings && sim.pos.y < buildings.highest + 12 ? buildings.near(sim.pos.x, sim.pos.z) : null;
    if (!terrain && !nearby?.length) return;
    let structure;
    let deepest = 0,
      hit;
    for (const probe of samples) {
      arm.copy(probe.local).applyQuaternion(sim.q);
      p.copy(sim.pos).add(arm);
      if (nearby?.length) {
        const contact = buildings.contact(p, nearby);
        if (contact && (!structure || contact.depth > structure.depth)) {
          const velocity = sim.rate.clone().applyQuaternion(sim.q).cross(arm).add(sim.vel);
          structure = {
            ...contact,
            key: probe.key,
            point: p.clone().addScaledVector(contact.normal, contact.depth),
            wet: false,
            speed: velocity.length(),
            closing: Math.max(0, -velocity.dot(contact.normal)),
          };
        }
      }
      if (!terrain) continue;
      const depth = scenery.height(p, camera) - p.y;
      if (depth > deepest) {
        deepest = depth;
        hit = probe;
      }
    }
    if (structure) return structure;
    if (!hit) return;
    arm.copy(hit.local).applyQuaternion(sim.q);
    p.copy(sim.pos).add(arm);
    normal.set(surface(-0.5, 0) - surface(0.5, 0), 1, surface(0, -0.5) - surface(0, 0.5)).normalize();
    const velocity = sim.rate.clone().applyQuaternion(sim.q).cross(arm).add(sim.vel);
    const closing = Math.max(0, -velocity.dot(normal));
    const wet = scenery.clearance(p.x, p.z) < p.y + deepest - 1e-4;
    p.y += deepest;
    return {
      key: hit.key,
      point: p.clone(),
      depth: deepest,
      normal: normal.clone(),
      closing,
      wet,
      speed: velocity.length(),
    };
  };
}

// A single cabin anchor carries five cantilevers. Apply the acceleration of
// the cabin as an inertial load, plus the local strike on the contacted joint.
export function makeJoints(layout = parts) {
  const graph = createStressGraph({
    nodes: [
      {anchor: true, position: [0, 0, 0]},
      ...joints.map((key) => ({position: layout[key].center, mass: layout[key].mass})),
    ],
    members: joints.map((key, i) => {
      const {limit} = layout[key];
      return {
        a: 0,
        b: i + 1,
        area: 0.005,
        iy: 3e-5,
        iz: 3e-5,
        torsion: 5e-5,
        E: 7e10,
        G: 2.6e10,
        capacity: {axial: limit * 1.1, shear: limit, bendingY: limit * 1.8, bendingZ: limit * 1.8},
      };
    }),
  });
  return ({key, normal, closing, speed, wet}, q) => {
    const node = joints.indexOf(key) + 1;
    const axis = normal.clone().applyQuaternion(q.clone().invert());
    const wheel = key === 'gear' && !wet;
    const shock = (closing + speed * (wheel ? 0.012 : 0.085)) / (wet ? 0.23 : 0.12);
    const local = shock * (wheel ? 215 : 310) * (layout === parts ? 1 : layout[key].mass / 95);
    const result = graph.solve({
      gravity: axis
        .clone()
        .multiplyScalar(-shock * (key === 'port' || key === 'starboard' ? 0.36 : 0.72))
        .toArray(),
      nodalLoads: node ? [{node, force: axis.multiplyScalar(local).toArray()}] : [],
    });
    const broken = [];
    for (const demand of result.demands)
      if (demand.utilisation >= 1) {
        graph.setActive(demand.member, false);
        broken.push(joints[demand.member]);
      }
    return broken;
  };
}
