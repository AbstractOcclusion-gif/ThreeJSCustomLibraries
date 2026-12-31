// The reef fish: the kit's flock, with light meshes, kept over the rocks and lit by the sea like them.
import * as THREE from 'three';
import {createFishFlock, FISH_SPECIES} from '../../src/flocking/index.js';
import {applyShoreWetness} from '../../src/terrain/index.js';
import {REEF} from './layout.js';

const SPECIES = {...FISH_SPECIES, ...Object.fromEntries(Object.entries(REEF.species).map(([key, {like, ...own}]) => [key, {...FISH_SPECIES[like], ['aff_' + key]: FISH_SPECIES[like].pred ? 0 : 1, ...own, key}]))};
// Sea fish of 500 to 1100 triangles, for any page: the aquarium's own have 6000.
export const REEF_FISH = Object.freeze({modelsUrl: new URL('../../assets/diorama/reef-fish.json', import.meta.url).href, species: SPECIES});

// The ground a fish steers by: the highest around each point, then smoothed, so that a rock face is a slope to swim up, not a step.
export function smoothGround(ground, {min, max}, {cell, reach}) {
  const columns = Math.ceil((max.x - min.x) / cell) + 1, rows = Math.ceil((max.z - min.z) / cell) + 1;
  const around = (from, radius, blend) => Float32Array.from({length: columns * rows}, (_, at) => {
    const i = at % columns, j = Math.floor(at / columns), near = [];
    for (let v = -radius; v <= radius; v++) for (let u = -radius; u <= radius; u++) near.push(from(i + u, j + v));
    return blend(near);
  });
  const read = map => (i, j) => map[THREE.MathUtils.clamp(j, 0, rows - 1) * columns + THREE.MathUtils.clamp(i, 0, columns - 1)];
  const highest = around((i, j) => ground(min.x + i * cell, min.z + j * cell), reach + 1, near => Math.max(...near));   // a cell further than the smoothing, which then never cuts into it
  const smooth = read(around(read(highest), reach, near => near.reduce((sum, height) => sum + height) / near.length));
  return (x, z) => {
    const u = (x - min.x) / cell, v = (z - min.z) / cell, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j;
    return (smooth(i, j) * (1 - s) + smooth(i + 1, j) * s) * (1 - t) + (smooth(i, j + 1) * (1 - s) + smooth(i + 1, j + 1) * s) * t;
  };
}

// ground: (x, z) -> height. bounds: of the drawn sea. The flock swims in a world `scale` times smaller, so that larger fish keep their pace.
export async function createReefFish({ocean, ground, bounds}) {
  const {scale} = REEF, water = new THREE.Box3(new THREE.Vector3(...REEF.from), new THREE.Vector3(...REEF.to)), floor = smoothGround(ground, water, REEF.floor);
  const flock = await createFishFlock({...REEF_FISH, counts: REEF.counts, size: REEF.size, bounds: new THREE.Box3(water.min.clone().divideScalar(scale), water.max.clone().divideScalar(scale)),
    floorHeight: (x, z) => floor(x * scale, z * scale) / scale});
  flock.group.scale.setScalar(scale);
  for (const mesh of flock.group.children) {
    mesh.receiveShadow = true;
    applyShoreWetness(mesh.material, ocean.shoreBinding, {bounds, darken: 0});
  }
  return flock;
}
