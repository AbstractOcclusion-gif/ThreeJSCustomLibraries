// Bench-only: what the pages that grow the grass turf share (vegetation/createGrassTurf).

import {groundScatterLayer, GROUND_SCATTER_DEFAULTS} from '../../src/vegetation/index.js';

// Ring sets of the turf, nearest first: the tool's own, and the lighter one that Flyby draws on a tablet.
// reach: m. density: blades per square metre. parts: pieces of a blade. tile: m.
const LIGHT = [{reach: 9, density: 230, parts: 3, tile: 3}, {reach: 24, density: 60, parts: 2, tile: 6}, {reach: 50, density: 6, parts: 1, tile: 12}];
// The extra ring is a sparse silhouette. Start it inside the last ring's fade, entirely outside the scatter.
const OUTER = {reach: 90, density: 2, parts: 1, tile: 12, from: 30, full: 46, widthScale: 2};
export const TURF_RINGS = {Full: undefined, Light: LIGHT, Extended: [...LIGHT, OUTER]};
export const TURF_EXTENT = OUTER.reach;
// Ground windows for a terrain that is costly to read: coarser than the turf's own, so that moving samples a few hundred
// places at a time. They reach as far as the Light rings. size, cell: m.
export const TURF_LIGHT_WINDOWS = [{size: 48, cell: .5}, {size: 132, cell: 1.5}];
// The same for a camera that looks from afar (an orbit): as coarse, and reaching as far as the Full rings.
export const TURF_FAR_WINDOWS = [{size: 48, cell: .5}, {size: 208, cell: 2}];
export const GRASS_KINDS = ['Turf', 'Clumps'];   // the two grasses a mixed demo can show
// The blades of a mixed demo's turf. height, width: m, the tallest blade and its half width. clumping: 0 to 1. clumpSize: m.
export const TURF_LOOK = Object.freeze({height: .42, width: .0052, clumping: .45, clumpSize: .46});
// What the turf strews besides blades, by the four shares a page's ground gives it (out.scatter of its sample).
// density: per square metre where the share is full.
export const TURF_SHARE = {flowers: 0, woodFloor: 1, stones: 2, seed: 3};
export const SCATTER_DENSITY = Object.freeze({min: 0, max: 3, step: .05});
export const TURF_SCATTER = [
  {kind: 'seedStalk', density: 2.5, channel: TURF_SHARE.seed},
  {kind: 'daisy', density: .5, channel: TURF_SHARE.flowers}, {kind: 'dandelion', density: .35, channel: TURF_SHARE.flowers}, {kind: 'clover', density: .8, channel: TURF_SHARE.flowers},
  {kind: 'fern', density: .3, channel: TURF_SHARE.woodFloor}, {kind: 'leafLitter', density: 1.5, channel: TURF_SHARE.woodFloor},
  {kind: 'stone', density: .35, channel: TURF_SHARE.stones},
];
// The scatter option of the turf for a share of those densities (0 leaves the layer out).
export const turfScatter = (share = 1) => share > 0 ? {layers: TURF_SCATTER.map(layer => ({...layer, density: layer.density * share}))} : undefined;

// The bench can switch individual kinds without moving the others, sampling the ground again or clearing tracks.
// Each turf owns one selection. Its layer hook uses the kit's usual generator, tile, shader and disposal.
export function createTurfPlants({stones = true} = {}) {
  const settings = {plants: true, plantDensity: 1};
  const kinds = TURF_SCATTER.map(layer => layer.kind).filter(kind => stones || kind !== 'stone');
  for (const kind of kinds) settings[kind] = true;
  const active = new Set();

  function layers(extended = false) {
    const scatter = turfScatter(settings.plants ? settings.plantDensity : 0);
    if (!scatter) return [];
    const bands = [scatter];
    if (extended) bands.push({...scatter, reach: TURF_EXTENT / 2, beyond: GROUND_SCATTER_DEFAULTS.reach});
    return bands.map(options => context => {
      const result = groundScatterLayer(options)(context);
      const apply = () => result.select(kind => settings[kind]);
      active.add(apply);
      result.geometry.addEventListener('dispose', () => active.delete(apply));
      apply();
      return result;
    });
  }
  return {settings, kinds, layers, apply() { for (const select of active) select(); }};
}
