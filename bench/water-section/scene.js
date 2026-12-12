// The bench's cut through the ground: a slab of soil seen from its side, with an upper pond, a lip and a pool below.
// Authored layout only: plain meshes, so the water is the one thing this page shows.
import * as THREE from 'three';

// x: the span drawn (m). z: [back, front] of the slab the cut shows. bottom: where the cut faces end, deep enough to
// fill an upright phone screen. far: how far the land runs on behind the slab. columns: samples along x.
export const SECTION = Object.freeze({x: [-9, 9], z: [-1.5, 1.5], bottom: -30, far: -45, columns: 240});
// The cut's outline, [x, y] in m: the pond, a ramp a creature can climb up to its lip at the sill, the cliff, the
// pool and its bank.
const GROUND = Object.freeze([[-9, 2.45], [-7.3, 2.4], [-6.6, 1.2], [-5.6, .6], [-4.6, .55], [-1.5, 2], [-1, 2],
  [-.85, -1.25], [.2, -1.35], [3.2, -1.3], [4.8, -.7], [6.2, .1], [6.8, .32], [7.15, .36], [7.3, -1], [8.6, -1], [8.75, .42], [9, .45]]);
// The same land with its hollows filled: the ground behind the slab, and the top of its back wall.
const LAND = Object.freeze([[-9, 2.45], [-7.3, 2.4], [-1, 2.3], [-.85, .35], [6.8, .32], [7.15, .36], [8.75, .42], [9, .45]]);
export const POND = Object.freeze({x: [-7.3, -1], level: 1.95});
export const POOL = Object.freeze({x: [-.85, 6.8], level: -.35, outlet: .2});   // outlet: an overflow in the bank, m
export const LIP = Object.freeze({at: -1, sill: 2});
// The cistern past the pool's bank, dry at the start; goal: the level the page asks the visitor to bring it to.
export const CISTERN = Object.freeze({x: [7.15, 8.75], goal: -.3});
// The pipe under the bank, from the pool's slope to the cistern's wall: x of its two mouths, its height, its bore (m2).
export const PIPE = Object.freeze({x: [4.85, 7.3], height: -.68, bore: .05});
// The plate on the bank that opens the pipe's gate while something stands on it: its span along x.
export const PLATE = Object.freeze({x: [6.3, 6.95]});
const COLORS = Object.freeze({grass: [.2, .3, .11], bed: [.36, .3, .2], soil: [.2, .14, .09], deepSoil: [.1, .07, .05]});
const HOLLOW_FROM = .05;   // m under the land from which the ground is a bed, not grass

function along(outline, x) {
  if (x <= outline[0][0]) return outline[0][1];
  for (let i = 1; i < outline.length; i++) {
    const [x1, y1] = outline[i];
    if (x <= x1) { const [x0, y0] = outline[i - 1]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
  }
  return outline.at(-1)[1];
}
export const groundAt = x => along(GROUND, x);
export const landAt = x => along(LAND, x);

// A band of quads along x between two edges: edge(x) -> [y, z, colour].
function band(near, far) {
  const positions = [], colors = [], indices = [], [from, to] = SECTION.x;
  for (let column = 0; column <= SECTION.columns; column++) {
    const x = from + (to - from) * column / SECTION.columns;
    for (const [y, z, color] of [near(x), far(x)]) { positions.push(x, y, z); colors.push(...color); }
    if (column < SECTION.columns) { const a = column * 2; indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createSectionGround(scene) {
  const [back, front] = SECTION.z;
  const top = x => landAt(x) - groundAt(x) > HOLLOW_FROM ? COLORS.bed : COLORS.grass;
  const geometries = [
    band(x => [groundAt(x), front, top(x)], x => [groundAt(x), back, top(x)]),                          // the ground of the slab
    band(x => [SECTION.bottom, front, COLORS.deepSoil], x => [groundAt(x), front, COLORS.soil]),        // its cut face
    band(x => [SECTION.bottom, back, COLORS.deepSoil], x => [landAt(x), back, COLORS.soil]),            // the wall behind
    band(x => [landAt(x), back, COLORS.grass], x => [landAt(x), SECTION.far, COLORS.grass]),            // the land behind
  ];
  // Both faces: each band is seen from one side only, whichever way its triangles wind.
  const material = new THREE.MeshStandardMaterial({vertexColors: true, roughness: .95, side: THREE.DoubleSide});
  const group = new THREE.Group();
  for (const geometry of geometries) group.add(new THREE.Mesh(geometry, material));
  scene.add(group);
  // surface: the ground of the slab, for whoever needs its triangles (a collider).
  return {group, surface: geometries[0], dispose() { scene.remove(group); for (const geometry of geometries) geometry.dispose(); material.dispose(); }};
}
