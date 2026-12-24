// The skeleton of the Moon, put together from the modules of the truss library (src/destruction/truss-library.js).
// A family is one module, drawn once in metres, and the places where it is bolted in.
import {Matrix4, Vector3} from 'three';
import {createTrussAssembly, ringPath, straightPath, towerPath, TRUSS_MODULES, TRUSS_SECTIONS} from '../../src/destruction/truss-library.js';
import {ANCHORS, CRADLE, EDGES, FACES, HULL, sideways, TOWER_LENGTH} from './layout.js';

export const METRE = .0582;                       // units: the girders of giants, 19 km of Moon for each metre of the library
const RIB = {outer: HULL - .1, modules: 8};
const NET_STEPS = 8;                       // girders along the edge of a face
const TOWER = {modules: 3, head: .206};    // head: share of the width of the foot
const CRADLE_MODULES = 4;
export const RING_HALF = TRUSS_MODULES.pierced.height * METRE / 2;
// Kinds of beam, for their colour and lamps.
export const KIND = Object.freeze({chord: 0, net: 1, web: 2, cradle: 3});

// An arc of a circle round the origin, its middle on x.
const arcPath = (radius, angle) => t => ringPath(radius)((t - .5) * angle / (Math.PI * 2));
const frame = (along, up, stretch = 1) => {
  const side = new Vector3().crossVectors(along, up);
  return new Matrix4().makeBasis(along.clone().multiplyScalar(METRE * stretch), up.clone().multiplyScalar(METRE), side.multiplyScalar(METRE));
};
function ribs() {
  const angle = ANCHORS[EDGES[0][0]].angleTo(ANCHORS[EDGES[0][1]]) / RIB.modules, middle = RIB.outer / METRE - TRUSS_MODULES.boxGirder.height / 2;
  const matrices = EDGES.flatMap(([i, j]) => {
    const pole = new Vector3().crossVectors(ANCHORS[i], ANCHORS[j]).normalize();
    return Array.from({length: RIB.modules}, (_, k) => {
      const out = ANCHORS[i].clone().applyAxisAngle(pole, (k + .5) * angle), along = new Vector3().crossVectors(pole, out);
      return new Matrix4().makeBasis(out, along, pole).scale(new Vector3(METRE, METRE, METRE));
    });
  });
  return {definition: createTrussAssembly({module: 'boxGirder', count: 1, path: arcPath(middle, angle), anchors: 'none', capped: false}), matrices};
}
// A straight light girder between two points, stretched a little to its length.
const girder = (a, b) => {
  const along = b.clone().sub(a), length = along.length(), middle = a.clone().add(b).multiplyScalar(.5), up = middle.clone().normalize();
  return frame(along.normalize(), up, length / (TRUSS_MODULES.light.length * METRE)).setPosition(middle);
};
function net() {
  const matrices = [], n = NET_STEPS;
  for (const face of FACES) {
    const [a, b, c] = face.map(i => ANCHORS[i]);
    const at = (i, j) => new Vector3().addScaledVector(a, n - i - j).addScaledVector(b, i).addScaledVector(c, j).setLength(RIB.outer);
    // Edges between faces already carry a rib.
    for (let i = 0; i < n; i++) for (let j = 0; i + j < n; j++) {
      const p = at(i, j), q = at(i + 1, j), r = at(i, j + 1);
      if (j) matrices.push(girder(p, q));
      if (i) matrices.push(girder(p, r));
      if (i + j + 1 < n) matrices.push(girder(q, r));
    }
  }
  return matrices;
}
const cradle = () => EDGES.flatMap(([i, j]) => {
  const [a, b] = [i, j].map(k => ANCHORS[k].clone().multiplyScalar(CRADLE.radius)), at = k => a.clone().lerp(b, k / CRADLE_MODULES);
  return Array.from({length: CRADLE_MODULES}, (_, k) => girder(at(k), at(k + 1)));
});
function towers() {
  const definition = createTrussAssembly({module: 'tower', count: TOWER.modules, path: towerPath(TOWER_LENGTH / METRE), taper: t => 1 - (1 - TOWER.head) * t ** .7, anchors: 'none'});
  // The library builds a tower upwards; here up is towards the core.
  const matrices = ANCHORS.map(up => {
    const [one] = sideways(up), down = up.clone().negate();
    return new Matrix4().makeBasis(one, down, new Vector3().crossVectors(one, down)).scale(new Vector3(METRE, METRE, METRE)).setPosition(up.clone().multiplyScalar(HULL));
  });
  return {definition, matrices};
}
const light = () => createTrussAssembly({module: 'light', count: 1, path: straightPath(TRUSS_MODULES.light.length), anchors: 'none', capped: false});
// {rib, tower, net, cradle}: {definition, matrices (metres of the module to units of the Moon)}
export const createSkeleton = () => ({rib: ribs(), tower: towers(), net: {definition: light(), matrices: net()}, cradle: {definition: light(), matrices: cradle()}});

// A ring of the core as one curved module, in metres, and its places round the circle.
export function createRing(radius) {
  const count = Math.round(2 * Math.PI * radius / METRE / TRUSS_MODULES.pierced.length), angle = Math.PI * 2 / count;
  return {
    definition: createTrussAssembly({module: 'pierced', count: 1, path: arcPath(radius / METRE, angle), anchors: 'none', capped: false}),
    matrices: Array.from({length: count}, (_, i) => new Matrix4().makeRotationZ((i + .5) * angle).scale(new Vector3(METRE, METRE, METRE))),
  };
}
// The skeleton as lines for a distance: {a, b, radius, kind}, and ranges: for each family, how many beams a module has
// and where its first one is. The slim girders show their three chords only.
export function createBeams(skeleton) {
  const beams = [], ranges = {}, at = p => new Vector3(...p);
  const kinds = {rib: null, tower: null, cradle: KIND.cradle, net: KIND.net};   // the web last, so that it can be left out
  for (const [name, kind] of Object.entries(kinds)) {
    const {definition: {nodes, members}, matrices} = skeleton[name], slim = kind !== null;
    const corners = slim ? skeleton[name].definition.metadata.truss.module.corners : 0;
    const lines = slim
      ? Array.from({length: corners}, (_, c) => ({a: nodes[c].position, b: nodes[nodes.length - corners + c].position, radius: TRUSS_SECTIONS.tube.width / 2, kind}))
      : members.map(m => ({a: nodes[m.a].position, b: nodes[m.b].position, radius: TRUSS_SECTIONS[m.section].width / (m.role === 'chord' ? 2 : 3) * Math.sqrt((nodes[m.a].size + nodes[m.b].size) / 2), kind: m.role === 'chord' ? KIND.chord : KIND.web}));
    ranges[name] = {first: beams.length, count: lines.length};
    for (const matrix of matrices) for (const {a, b, radius, kind: k} of lines) beams.push({a: at(a).applyMatrix4(matrix), b: at(b).applyMatrix4(matrix), radius: radius * METRE, kind: k});
  }
  return {beams, ranges};
}
