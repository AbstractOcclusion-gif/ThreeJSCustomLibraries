// The bench's cut through the ground: a slab of soil seen from its side, with an upper pond, a lip and a pool below.
// Authored layout only: plain meshes, so the water is the one thing this page shows.
import * as THREE from 'three';
import {createSoil, createBedProfile as makeBedProfile} from '../../src/water-section/index.js';

// x: the span drawn (m). z: [back, front] of the slab the cut shows. bottom: where the cut faces end, deep enough to
// fill an upright phone screen. far: how far the land runs on behind the slab. columns: samples along x.
export const SECTION = Object.freeze({x: [-9, 13], z: [-1.5, 1.5], bottom: -30, far: -45, columns: 300});
// The cut's outline, [x, y] in m: the stream's bed, the pond, a ramp a creature can climb up to its lip at the sill, the cliff, the
// pool and its bank, the cistern, then the beach going down into the sea.
const GROUND = Object.freeze([[-9, 2.6], [-6.5, 2.08], [-6.2, 1.2], [-5.6, .6], [-4.6, .55], [-1.5, 2], [-1, 2],
  [-.85, -1.25], [.2, -1.35], [3.2, -1.3], [4.8, -.7], [6.2, .1], [6.8, .32], [7.15, .36], [7.3, -1], [8.6, -1], [8.75, .42], [9.2, .45], [13, -2.2]]);
// The same land with its hollows filled: the ground behind the slab, and the top of its back wall.
const LAND = Object.freeze([[-9, 2.78], [-6.5, 2.3], [-1, 2.3], [-.85, .35], [6.8, .32], [7.15, .36], [8.75, .42], [9.2, .45], [13, -2.2]]);
export const POND = Object.freeze({x: [-6.5, -1], level: 1.95});
// The stream that feeds the pond: from its source at the edge of the cut down to the pond's bank.
export const STREAM = Object.freeze({x: [-8.9, -6.5]});
export const POOL = Object.freeze({x: [-.85, 6.8], level: -.35, outlet: .2});   // outlet: an overflow in the bank, m
export const LIP = Object.freeze({at: -1, sill: 2});
// The cistern past the pool's bank, dry at the start; goal: the level the page asks the visitor to bring it to.
export const CISTERN = Object.freeze({x: [7.15, 8.75], goal: -.3});
// The sea at the end of the cut, over the beach: its span and its level at the start.
export const SEA = Object.freeze({x: [9.2, 13], level: 0});
// The pipe under the bank, from the pool's slope to the cistern's wall: x of its two mouths, its height, its bore (m2).
export const PIPE = Object.freeze({x: [4.85, 7.3], height: -.68, bore: .05});
// The plate on the bank that opens the pipe's gate while something stands on it: its span along x.
export const PLATE = Object.freeze({x: [6.3, 6.95]});
// The part of the cut that can be dug: its span up (m). Under it the ground is solid.
export const SOIL = Object.freeze({y: [-2.6, 3]});
const FIELD_TEXEL = Object.freeze({ground: 128, perCell: 64});   // the soil field as bytes: the outline's value, and a cell's worth of depth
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

// The section's soil: its ground at the start, as a field that can be dug.
export function createSectionSoil() {
  const span = SECTION.x[1] - SECTION.x[0], cell = span / Math.round(span / .05);
  return createSoil({origin: [SECTION.x[0], SOIL.y[0]], size: [Math.round(span / cell), Math.round((SOIL.y[1] - SOIL.y[0]) / cell)], heightAt: groundAt, cell});
}

// The ground seen from above, column by column of the soil, kept until refresh(): what a basin reads as its bed.
export function createBedProfile(soil) { return makeBedProfile(soil, SOIL.y[1]); }

// A band of quads along x between two edges: edge(x) -> [y, z, colour].
function band(near, far, section = SECTION) {
  const positions = [], colors = [], indices = [], [from, to] = section.x;
  for (let column = 0; column <= section.columns; column++) {
    const x = from + (to - from) * column / section.columns;
    for (const [y, z, color] of [near(x), far(x)]) { positions.push(x, y, z); colors.push(...color); }
    if (column < section.columns) { const a = column * 2; indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// The soil's outline carried across the slab: a quad per stretch, the ground's side down. Also the ground's collider.
function outlineBand(soil, section = SECTION, land = landAt, palette = COLORS) {
  const [back, front] = section.z, positions = [], normals = [], colors = [], indices = [], out = {x: 0, y: 0};
  soil.outline((x0, y0, x1, y1) => {
    const a = positions.length / 3;
    for (const [x, y] of [[x0, y0], [x1, y1]]) {
      soil.outward(x, y, out);
      const color = land(x) - y > HOLLOW_FROM ? palette.bed : palette.grass;
      for (const z of [front, back]) { positions.push(x, y, z); normals.push(out.x, out.y, 0); colors.push(...color); }
    }
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
}

// soil: createSectionSoil(). Returns {group, surface (the ground's triangles, for a collider), refresh() (after a
// dig), dispose()}.
export function createSectionGround(scene, soil, {section = SECTION, land = landAt, palette = COLORS, maps = null} = {}) {
  const [back, front] = section.z, [columns, rows] = soil.size, {cell} = soil;
  // The cut face over the soil: one quad, shown where the soil's field says ground (a texel per node).
  const texels = new Uint8Array((columns + 1) * (rows + 1) * 4), fieldMap = new THREE.DataTexture(texels, columns + 1, rows + 1);
  fieldMap.magFilter = fieldMap.minFilter = THREE.LinearFilter;
  function readField() {
    for (let node = 0; node < soil.field.length; node++) texels.fill(Math.min(255, Math.max(0, FIELD_TEXEL.ground + soil.field[node] / cell * FIELD_TEXEL.perCell)), node * 4, node * 4 + 4);
    fieldMap.needsUpdate = true;
  }
  readField();
  const faceMaterial = new THREE.MeshStandardMaterial({color: new THREE.Color(...palette.soil), roughness: .95, alphaMap: fieldMap, alphaTest: FIELD_TEXEL.ground / 255});
  if(maps?.soil){faceMaterial.map=maps.soil.map;faceMaterial.normalMap=maps.soil.normalMap;faceMaterial.roughnessMap=maps.soil.roughnessMap;}
  const face = new THREE.Mesh(new THREE.PlaneGeometry((columns + 1) * cell, (rows + 1) * cell), faceMaterial);
  face.position.set(soil.origin[0] + columns * cell / 2, soil.origin[1] + rows * cell / 2, front);
  const geometries = [
    band(x => [section.bottom, front, palette.deepSoil], x => [soil.origin[1], front, palette.soil], section),          // the cut face under the soil
    band(x => [section.bottom, back, palette.deepSoil], x => [land(x), back, palette.soil], section),            // the wall behind
    band(x => [land(x), back, palette.grass], x => [land(x), section.far, palette.grass], section),            // the land behind
  ];
  // Both faces: each band is seen from one side only, whichever way its triangles wind.
  const material = new THREE.MeshStandardMaterial({vertexColors: true, roughness: .95, side: THREE.DoubleSide});
  // Metric UVs are derived from geometry, never from collider coordinates or field texture UVs.
  const applyUV = geometry => {const p=geometry.attributes.position,uv=[];for(let i=0;i<p.count;i++)uv.push(p.getX(i),p.getZ(i)+p.getY(i));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));return geometry;};
  if(maps?.top){material.map=maps.top.map;material.normalMap=maps.top.normalMap;material.roughnessMap=maps.top.roughnessMap;for(const geometry of geometries)applyUV(geometry);}
  const group = new THREE.Group();
  for (const geometry of geometries) group.add(new THREE.Mesh(geometry, material));
  const makeTop=()=>{const g=outlineBand(soil, section, land, palette);return maps?.top?applyUV(g):g;};
  const top = new THREE.Mesh(makeTop(), material);
  group.add(top, face);
  scene.add(group);
  return {
    group,
    get surface() { return top.geometry; },
    refresh() { top.geometry.dispose(); top.geometry = makeTop(); readField(); },
    dispose() { scene.remove(group); for (const geometry of [...geometries, top.geometry, face.geometry]) geometry.dispose(); material.dispose(); faceMaterial.dispose(); fieldMap.dispose(); },
  };
}
