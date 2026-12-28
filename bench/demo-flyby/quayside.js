import * as T from 'three';
import {createRocks} from '../../src/rocks/index.js';
import {seededRandom} from '../../src/core/hash.js';
import {createStripMesh} from './strip-mesh.js';
import {hull, hullMaterial} from './moorings.js';
import survey from './assets/networks.json' with {type: 'json'};

// Select the two joined BD TOPO lines by endpoint, independent of file order.
// Follow the inner harbour wall from the beach, taking +Z locally into port.
function pierLine() {
  const find = (x, z) =>
    survey.walls.find(
      ({kind, points}) => kind === 'quay' && Math.hypot(points[0][0] - x, points[0][1] - z) < 0.1,
    ).points;
  const root = find(52.8, 473.5),
    bend = find(104.6, 524.9);
  const knots = [root[1], ...bend.slice().reverse()];
  const path = knots.map(([x, z, y]) => new T.Vector3(x, y + 0.13, z));
  const lengths = [0];
  for (let i = 1; i < path.length; i++) lengths.push(lengths[i - 1] + path[i].distanceTo(path[i - 1]));
  const end = lengths.at(-1);
  function at(d, offset = 0) {
    const i = Math.max(
      1,
      lengths.findIndex((l) => l >= Math.min(d, end)),
    );
    const a = path[i - 1],
      b = path[i];
    const p = a.clone().lerp(b, (d - lengths[i - 1]) / (lengths[i] - lengths[i - 1]));
    p.angle = Math.atan2(b.z - a.z, b.x - a.x);
    p.x -= Math.sin(p.angle) * offset;
    p.z += Math.cos(p.angle) * offset;
    return p;
  }
  return {at, end, lengths};
}
export const pier = pierLine();

// Bake primitive colours and normals into one reusable geometry per fixture.
function template(build) {
  const xyz = [],
    rgb = [],
    normal = [],
    trim = [];
  function add(shape, x, y, z, tint) {
    const p = shape.attributes.position,
      n = shape.attributes.normal;
    const shade = new T.Color(tint ?? 0xffffff);
    for (let j = 0; j < (shape.index?.count ?? p.count); j++) {
      const k = shape.index ? shape.index.getX(j) : j;
      xyz.push(x + p.getX(k), y + p.getY(k), z + p.getZ(k));
      normal.push(n.getX(k), n.getY(k), n.getZ(k));
      rgb.push(shade.r, shade.g, shade.b);
      trim.push(tint == null ? 1 : 0);
    }
    shape.dispose();
  }
  const box = (x, y, z, w, h, d, c) => add(new T.BoxGeometry(w, h, d), x, y, z, c);
  const post = (x, y, z, r, h, c) => add(new T.CylinderGeometry(r, r, h, 8), x, y, z, c);
  build(add, box, post);
  const geometry = new T.BufferGeometry();
  for (const [name, arr, size] of [
    ['position', xyz, 3],
    ['normal', normal, 3],
    ['paint', rgb, 3],
    ['trim', trim, 1],
  ])
    geometry.setAttribute(name, new T.Float32BufferAttribute(arr, size));
  return geometry;
}
const steel = 0x84959a,
  iron = 0x31343b,
  orange = 0xf35019;
function bollard(add, box, post) {
  box(0, 0.045, -0.04, 0.53, 0.09, 0.38, iron);
  post(0, 0.19, -0.04, 0.135, 0.27, iron);
  box(0, 0.345, -0.04, 0.49, 0.1, 0.32, 0xc5822e);
}
function fender(add, box) {
  for (const x of [-0.14, 0.14]) box(x, -0.23, 0.57, 0.047, 0.55, 0.06, iron);
  add(new T.TorusGeometry(0.32, 0.102, 5, 12), 0, -0.55, 0.65, 0x21232a);
}
function ladder(add, box, post) {
  for (const x of [-0.34, 0.34]) {
    post(x, -0.36, 0.74, 0.042, 2.1, steel);
    post(x, 0.33, 0.13, 0.042, 0.7, steel);
    add(new T.TorusGeometry(0.305, 0.042, 5, 9, Math.PI).rotateY(-Math.PI / 2), x, 0.67, 0.435, steel);
  }
  for (let i = 0; i < 6; i++) box(0, 0.08 - i * 0.29, 0.74, 0.68, 0.054, 0.083, steel);
}
function ring(add, box, post) {
  post(0, 0.77, 0, 0.056, 1.58, iron);
  box(0, 1.24, 0, 0.45, 0.54, 0.11, 0xf5ebca);
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    add(new T.TorusGeometry(0.355, 0.094, 6, 6, 1.26).rotateZ(angle + 0.31), 0, 1.2, 0.15, orange);
    add(new T.TorusGeometry(0.355, 0.095, 6, 2, Math.PI / 2 - 1.26).rotateZ(angle), 0, 1.2, 0.15, 0xfff8ec);
  }
}
function deck(shared, light) {
  const {slab, finish} = createStripMesh('Fort quay', shared, light);
  const {lengths, at} = pier;
  for (let i = 1; i < lengths.length; i++) {
    const d = lengths[i - 1],
      to = lengths[i],
      p = at(d),
      q = at(to);
    const heading = q.angle;
    const start = i === 1 ? 0 : Math.tan((heading - p.angle) * 0.5);
    const finishTurn = i === lengths.length - 1 ? 0 : -Math.tan((at(lengths[i + 1]).angle - heading) * 0.5);
    const joint = {miters: [start, finishTurn]};
    slab(p, q, -1.62, 2.13, [-4, -4], [p.y - 0.09, q.y - 0.09], [0.39, 0.31, 0.215, 1], joint);
    slab(
      p,
      q,
      -3.56,
      0.19,
      [p.y - 0.12, q.y - 0.12],
      [p.y + 0.31, q.y + 0.31],
      [0.39, 0.34, 0.284, 1],
      joint,
    );
    const count = Math.ceil((to - d) / 2.8);
    for (let j = 0; j < count; j++) {
      const a = at(d + ((to - d) * j) / count + 0.009),
        b = at(d + ((to - d) * (j + 1)) / count - 0.009);
      const edge = {miters: [j === 0 ? start : 0, j === count - 1 ? finishTurn : 0]};
      const k = 0.48 + 0.025 * Math.sin(j * 30 + i);
      slab(a, b, -1.58, 2.14, [a.y - 0.125, b.y - 0.125], [a.y, b.y], [k, k * 0.88, k * 0.7], edge);
      slab(a, b, 0.41, 0.13, [a.y, b.y], [a.y + 0.052, b.y + 0.052], [0.64, 0.57, 0.42], edge);
    }
  }
  return finish();
}
export function createQuayside(scene, terrain, options) {
  const {shared, illumination, seabed} = terrain;
  const deckBatch = deck(shared, illumination);
  const material = hullMaterial(shared, illumination);
  const batches = [];
  const {at, end} = pier;
  const pose = new T.Object3D();
  const random = seededRandom(175);
  const paint = new T.Color();
  function instances(key, g, placements, reach) {
    const mesh = new T.InstancedMesh(g, material, placements.length);
    mesh.name = key;
    placements.forEach(({p, size = 1, angle = p.angle, level = p.y, tint = 0xffffff}, i) => {
      pose.position.set(p.x, level, p.z);
      pose.rotation.set(0, -angle, 0);
      pose.scale.setScalar(size);
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
      mesh.setColorAt(i, paint.set(tint));
    });
    mesh.computeBoundingSphere();
    batches.push({mesh, key, reach});
    scene.add(mesh);
  }
  scene.add(deckBatch.mesh);
  const berths = [],
    ladders = [],
    rings = [],
    skiffs = [];
  const accents = [0xc43a25, 0x226675, 0x204486, 0x208576, 0xe29d25];
  // Gaps in the row leave room for the ladders and the bend.
  for (let i = 0, d = 13; d < end - 2; i++, d += 4.4) {
    const p = at(d);
    if (i % 6 === 4) {
      ladders.push({p});
      rings.push({p: at(d + 0.9, -0.6)});
      continue;
    }
    berths.push({p});
    if ((d < 26 || d > 52) && pier.lengths.every((turn) => Math.abs(turn - d) > 2.35)) {
      const size = 0.49 + 0.058 * random();
      skiffs.push({
        p: at(d, 6.85 * size),
        angle: p.angle - Math.PI / 2,
        level: 0.035,
        size,
        tint: accents[i % accents.length],
      });
    }
  }
  instances('bollards', template(bollard), berths, 260);
  instances('fenders', template(fender), berths, 260);
  instances('ladders', template(ladder), ladders, 220);
  instances('lifeRings', template(ring), rings, 320);
  instances('tenders', hull('tender'), skiffs, 550);
  const rocks = createRocks({seed: 113, environment: 'coast', mode: 'boulder', variation: 0.5});
  const g = template((add) => add(rocks.group.children[0].geometry.clone(), 0, 0, 0));
  rocks.dispose();
  const stone = [];
  for (let d = 19; d < end; d += 1.65) {
    const p = at(d, -4.05 - random() * 0.84);
    stone.push({
      p,
      angle: random() * Math.PI,
      size: 1.16 + random() * 0.84,
      level: -0.28 - random() * 0.29,
      tint: [0x76675b, 0x594a44, 0x978273, 0x68544d][stone.length % 4],
    });
  }
  instances('breakwater', g, stone, 600);
  return {
    update(camera) {
      const p = camera.position,
        range = Math.hypot(p.x - 49, p.y, p.z - 489);
      deckBatch.mesh.visible = options.quayDecks.value && range < 950;
      for (const {mesh, key, reach} of batches)
        mesh.visible = options[key].value && range < reach && !(key === 'tenders' && seabed.exposeBed.value);
    },
    dispose() {
      deckBatch.dispose();
      for (const {mesh} of batches) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        mesh.dispose();
      }
      material.dispose();
    },
  };
}
