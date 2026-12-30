// The bay: one terrain world, made of the kit's relief shapes and paint rules. Its beach faces +Z, the sea.
import {cloneBiome, createTerrainWorld, reliefShape} from '../../src/terrain/index.js';

const SEED = 29;
// Low tide: the sand runs out flat for a long way before it drops. Heights in metres, 0 = the still sea.
const RELIEF = [
  reliefShape('base', {height: 15}),
  reliefShape('rolling', {amplitude: 5, scale: 70}),
  reliefShape('warp', {strength: 38, scale: 150}),   // bends the shoreline: a bay between two headlands
  reliefShape('island', {inner: 90, outer: 330, sink: 11.5}),
  reliefShape('dunes', {amplitude: .5, spacing: 17, heading: 80, wander: .9}),
  reliefShape('micro', {amplitude: .07, size: 2.6}),
];
const PAINT = {sandBelow: 4.2, sandBlend: 1.1, rockSlope: .75, mudBelow: -20, snowLine: 300, forestCover: 0, bankHeight: 0, bankReach: 0, bedGravel: 0, scree: .4, bareSoil: .3};
const TEXTURES = {grass: 'sparse_grass', soil: 'gravelly_sand', mud: 'gravelly_sand', scree: 'gravelly_sand', forest: 'sparse_grass', rock: 'rock_wall_02'};

export function createBay() {
  const plains = cloneBiome('plains');
  const world = createTerrainWorld({seed: SEED, water: true, waterLevel: 0,
    biomes: [{...plains, id: 'beach', label: 'Beach', relief: RELIEF, paint: {...plains.paint, ...PAINT}, textures: {...plains.textures, ...TEXTURES}}]});
  let shoreZ = 0;
  while (world.heightAt(0, shoreZ) > 0) shoreZ += SHORE_STEP;
  return {world, shoreZ};
}
const SHORE_STEP = .5;   // m, looking for the waterline from the middle of the land

// What the sea needs to know of the ground: the square of it that is baked, around the beach.
export const SHORE_HALF = 230;
