// The shapes the bench can build from one module, with the way a camera travels through each.
import {Quaternion, Vector3} from 'three';
import {archPath, createTrussAssembly, ringPath, straightPath, towerPath, TRUSS_MODULES} from '../../src/destruction/truss-library.js';

export const SHAPES = {Girder: 'girder', Arch: 'arch', Ring: 'ring', Tower: 'tower'};
const HANG = 9, ARCH_RISE = .3, TOWER_HEAD = [.3, .7];    // m a girder hangs above the ground; share of the span; of the foot, and the least width in m
const RING = {least: 8, gap: 1.2, held: .92};              // modules; m under it; share of the radius below which it is held
const OUTSIDE = .3, INSIDE = .03;                          // share of the length travelled before and after a girder; left out at the ends of the others

// {definition, path, from, to (of the path, for a trip), loop}
export function assemble({module, shape, count}) {
  const m = TRUSS_MODULES[module], length = m.length * count, build = (path, options) => createTrussAssembly({module, count, path, ...options});
  if (shape === 'girder') {
    const path = straightPath(length, HANG);
    return {definition: build(path), path, from: -OUTSIDE, to: 1 + OUTSIDE, loop: false};
  }
  if (shape === 'arch') {
    const path = archPath(length, length * ARCH_RISE, m.height / 2);
    return {definition: build(path), path, from: INSIDE, to: 1 - INSIDE, loop: false};
  }
  if (shape === 'tower') {
    const path = towerPath(length), head = Math.max(TOWER_HEAD[0], TOWER_HEAD[1] / Math.min(m.width, m.height));
    return {definition: build(path, {taper: t => 1 - (1 - head) * t, anchors: 'start'}), path, from: INSIDE, to: 1 + OUTSIDE, loop: false};
  }
  const modules = Math.max(RING.least, count), radius = m.length * modules / (2 * Math.PI), middle = radius + m.height / 2 + RING.gap, path = ringPath(radius, middle);
  return {definition: build(path, {count: modules, closed: true, anchors: ([, y]) => y < middle - radius * RING.held}), path, from: 0, to: 1, loop: true};
}
// The joints where modules meet: [[index of the node at each corner], ...], one entry for each meeting.
export function splices({nodes, metadata: {truss: {module, closed}}}) {
  const rows = nodes.flatMap((node, i) => (node.splice && i % module.corners === 0 ? [Array.from({length: module.corners}, (_, c) => i + c)] : []));
  return closed ? [...rows, rows[0]] : rows;
}
// A place fixed to a joint, `side` and `up` metres from it on the axes of the truss: it follows the joint when that falls.
export function createMount({nodes}, index, side, up) {
  const node = nodes[index], offset = new Vector3(...node.side).multiplyScalar(side * node.size).addScaledVector(new Vector3(...node.up), up * node.size), rest = new Vector3(...node.position).add(offset);
  const at = rest.clone(), turn = new Quaternion();
  let body = null, unturn = null;
  return {
    at,
    follow(hub) { body = hub; unturn = new Quaternion().copy(hub.quaternion).invert(); },
    // True when the place has moved.
    update(least) {
      if (!body) return false;
      const {x, y, z} = at;
      at.copy(offset).applyQuaternion(turn.copy(body.quaternion).multiply(unturn)).add(body.position);
      if (Math.hypot(at.x - x, at.y - y, at.z - z) > least) return true;
      at.set(x, y, z);
      return false;
    },
  };
}
