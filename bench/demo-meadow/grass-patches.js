import {Color, MathUtils} from 'three';
import {seededRandom} from '../../src/core/hash.js';
import {valueNoise} from '../../src/core/value-noise.js';
import {TERRAIN_LAYERS} from '../../src/terrain/index.js';
import {GRASS_PATCHES, SITE} from './layout.js';
import {TURF_SHARE} from '../kit/turf.js';

const GRASS_LAYER = TERRAIN_LAYERS.indexOf('grass'), SNOW_LAYER = TERRAIN_LAYERS.indexOf('snow');
const ROCK_LAYER = TERRAIN_LAYERS.indexOf('rock'), FOREST_LAYER = TERRAIN_LAYERS.indexOf('forest');
const TURF = {seed: .6, shortest: .55, dryScale: 5};   // share of the stems gone to seed; blade length at a patch's edge; m of a dry spot
const PATCH = {attemptsPerClump: 12, edgeFrom: .68, edgeNoise: .16, noiseScale: .75, margin: .65, size: [.75, 1.65]};
const meadowNoise = valueNoise(SITE.seed);

export function createGrassPlacements(field, settings) {
 const random = seededRandom(SITE.seed), placements = [];
 const green = new Color(settings.color), straw = new Color(settings.soilColor), tint = new Color();
 const half = SITE.span / 2 - PATCH.margin;
 for (let attempt = 0; placements.length < settings.clumps && attempt < settings.clumps * PATCH.attemptsPerClump; attempt++) {
  const [cx, cz, rx, rz] = GRASS_PATCHES[attempt % GRASS_PATCHES.length];
  const angle = random() * Math.PI * 2, radius = Math.sqrt(random());
  const x = cx + rx * radius * Math.cos(angle), z = cz + rz * radius * Math.sin(angle);
  if (Math.max(Math.abs(x), Math.abs(z)) > half || Math.hypot(x, z) > settings.radius) continue;
  const y = field.heightAt(x, z);
  if (!(y > SITE.pond.level)) continue;
  const edge = radius + PATCH.edgeNoise * meadowNoise(x * PATCH.noiseScale, z * PATCH.noiseScale);
  const patch = 1 - MathUtils.smoothstep(edge, PATCH.edgeFrom, 1);
  const grass = field.layerWeightAt(x, z, GRASS_LAYER);
  const cover = patch * grass * (1 - field.sandWeightAt(x, z)) * (1 - field.layerWeightAt(x, z, SNOW_LAYER));
  if (random() > cover) continue;
  const variant = random();
  const scale = settings.size * MathUtils.lerp(1, MathUtils.lerp(...PATCH.size, variant), settings.sizeVariation);
  placements.push({x, y, z, scale, yaw: random() * Math.PI * 2, tint: tint.copy(green).lerp(straw, variant * settings.tintVariation).toArray()});
 }
 return placements;
}

// What the turf finds at a point: the grass of the same patches, as thick as the terrain paints grass there, with flowers
// and seed stems among it, ferns and dead leaves where the terrain paints forest, stones where it paints rock.
export function createTurfGround(field) {
 const half = SITE.span / 2 - PATCH.margin;
 return (x, z, out) => {
  out.cover = 0;
  if (Math.max(Math.abs(x), Math.abs(z)) > half) return;
  out.y = field.heightAt(x, z);
  if (!(out.y > SITE.pond.level)) return;
  const noise = meadowNoise(x * PATCH.noiseScale, z * PATCH.noiseScale);
  let patch = 0;
  for (const [cx, cz, rx, rz] of GRASS_PATCHES)
   patch = Math.max(patch, 1 - MathUtils.smoothstep(Math.hypot((x - cx) / rx, (z - cz) / rz) + PATCH.edgeNoise * noise, PATCH.edgeFrom, 1));
  const open = (1 - field.sandWeightAt(x, z)) * (1 - field.layerWeightAt(x, z, SNOW_LAYER));
  out.cover = patch * field.layerWeightAt(x, z, GRASS_LAYER) * open;
  out.grow = MathUtils.lerp(TURF.shortest, 1, patch);
  out.dry = MathUtils.smoothstep(meadowNoise(x / TURF.dryScale, z / TURF.dryScale), -.45, .45);
  out.scatter[TURF_SHARE.flowers] = out.cover;
  out.scatter[TURF_SHARE.seed] = out.cover * TURF.seed;
  out.scatter[TURF_SHARE.woodFloor] = field.layerWeightAt(x, z, FOREST_LAYER) * open;
  out.scatter[TURF_SHARE.stones] = field.layerWeightAt(x, z, ROCK_LAYER) * open;
 };
}

export function nearGrassPatch({x, z}, reach) {
 return GRASS_PATCHES.some(([cx, cz, rx, rz]) => Math.hypot((x - cx) / (rx + reach), (z - cz) / (rz + reach)) <= 1);
}
