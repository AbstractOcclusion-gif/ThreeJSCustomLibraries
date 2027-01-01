// Sea plants from the kit's grass: posidonia where the ground is smooth (sand), algae where it is not (rock), swayed by the swell.
import * as THREE from 'three';
import {hash2} from '../../src/core/hash.js';
import {sow} from './sow.js';
export {sow};
import {applyShoreWetness} from '../../src/terrain/index.js';
import {createGrassClumpGeometries, createGrassField} from '../../src/vegetation/index.js';
import {ALGAE, seaFlow} from './sea-plants.js';

const ATLAS_URL = new URL('../../assets/diorama/algae.webp', import.meta.url).href;
const GOLDEN_ANGLE = 2.39996;   // rad between two blades
const column = index => [index / 4, 0, 1 / 4, 1];   // of the atlas

// A tuft of ribbons that rise and lean out, near and far.
export function ribbonTuft({blades, rows, height, halfWidth, lean, root}, rect) {
  const build = (count, steps) => {
    const position = [], uv = [], bend = [], index = [];
    for (let blade = 0; blade < count; blade++) {
      const angle = blade * GOLDEN_ANGLE, x = Math.cos(angle), z = Math.sin(angle), tall = height * (.6 + .4 * hash2(blade, 1, ALGAE.seed)), out = lean * (.4 + .6 * hash2(blade, 2, ALGAE.seed)), first = position.length / 3;
      for (let row = 0; row <= steps; row++) {
        const t = row / steps, away = root * hash2(blade, 3, ALGAE.seed) + out * t * t, half = halfWidth * (count < blades ? blades / count : 1) * (t < 1 ? 1 : .3);
        for (const side of [-1, 1]) {
          position.push(x * away - z * side * half, tall * t, z * away + x * side * half);
          uv.push(rect[0] + rect[2] * (.2 + .6 * hash2(blade, 4, ALGAE.seed) + side * .1), t * .98);
          bend.push(t);
        }
        if (row) { const a = first + row * 2 - 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setAttribute('bendWeight', new THREE.Float32BufferAttribute(bend, 1));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    return geometry;
  };
  return [build(blades, rows), build(Math.ceil(blades / 2), 2)];
}

// bounds: of the drawn sea.
export async function createAlgae({scene, ocean, ground, bounds}) {
  const map = await new THREE.TextureLoader().loadAsync(ATLAS_URL), group = new THREE.Group(), {inset} = ALGAE.ground;
  map.colorSpace = THREE.SRGBColorSpace;
  const area = {minX: bounds.centerX - bounds.halfX + inset, maxX: bounds.centerX + bounds.halfX - inset, minZ: bounds.centerZ - bounds.halfZ + inset, maxZ: bounds.centerZ + bounds.halfZ - inset};
  const kinds = Object.values(ALGAE.kinds).map((kind, index) => {
    const geometries = kind.ribbons ? ribbonTuft(kind.ribbons, column(kind.column)) : createGrassClumpGeometries({...kind.cards, rect: column(kind.column)});
    const placements = sow(kind, ground, area, ALGAE.seed + index);
    return {geometries, count: placements.length, field: createGrassField({scene: group, geometries, map, color: '#ffffff', placements, tileSize: ALGAE.tileSize})};
  });
  const materials = new Set();
  group.traverse(({material}) => { if (material) materials.add(material); });
  for (const material of materials) applyShoreWetness(material, ocean.shoreBinding, {bounds, darken: 0});
  scene.add(group);
  const flow = {};
  let time = 0;
  return {
    group, get count() { return kinds.reduce((sum, kind) => sum + kind.count, 0); },
    // Something moves through the plants: they lie down along its way and rise again.
    touch(sweep) { for (const {field} of kinds) field.addSweep(sweep); },
    update(dt, camera) {
      time += dt;
      // The water goes to and fro under each wave, mostly along the way they run.
      const {pace, gust, view} = ALGAE.sway;
      seaFlow(flow, time);
      for (const {field} of kinds) field.update(dt * pace, {camera, windX: flow.x, windZ: flow.z, gust, ...view});
    },
    dispose() {
      for (const {field, geometries} of kinds) { field.dispose(); for (const geometry of geometries) geometry.dispose(); }
      map.dispose(); scene.remove(group);
    },
  };
}
