// The valley stage's ground and the line of its road. The ground is the terrain tool's corridor world, in the shape
// the kit's valley demos share; the road runs down it beside the river, lifted just clear of the ground it crosses.
// No Three and no page: the race tests drive it.
import {cloneBiome, createTerrainWorld} from '../../../src/terrain/index.js';
import {VALLEY_SHAPE} from '../../kit/world-settings.js';

export const VALLEY_STAGE = Object.freeze({
 seed: 17, biome: 'valley',
 length: 2600,        // m of valley, closed at both ends
 bends: Object.freeze({bend: 36, bendScale: 112}),   // the corridor's bends, tighter than the kit's valley: a road to drive, m to each side and m long
 margin: 130,         // m of valley left before the road starts and after it ends: its closed ends rise there
 beside: 14,          // m from the valley's own route, which the river follows, to the centre of the road
 step: 16,            // m between two points of the road's line
 clearance: .25,      // m the asphalt lies above the highest ground under it
 probe: 4,            // m between the samples of that ground, along and across
 easing: 2,           // points each way the road's height is evened over, so it rises and falls gently
 route: Object.freeze({closed: false, bankSpeed: 12, maxBank: .12}),
 road: Object.freeze({width: 8, kerb: 0, deck: 0, shoulder: 2.5, rail: .75, sides: -1}),   // a guardrail on the river's side
 verge: Object.freeze({half: 36, step: 3}),   // the ground a car can leave the road onto: m each side, m between its samples across
 keepClear: 1.5,      // m past the shoulders that rocks, grass and trees leave free
 rivalCar: Object.freeze({cornerGrip: 10, braking: 8}),   // what the rivals' drivers count on here: a narrow road, no banking to lean on
});

export function createValleyStage() {
 const {seed, biome, length, bends, margin, beside, step, clearance, probe, easing, road} = VALLEY_STAGE;
 const worldOptions = {seed, biomes: [cloneBiome(biome)], water: true, corridor: {...VALLEY_SHAPE, ...bends, length, sectionMin: length, sectionMax: length, sections: [{biome: 0, length}]}};
 const land = createTerrainWorld(worldOptions), corridor = land.corridor;
 const centreX = z => corridor.routeX(z) + beside, reach = road.width / 2 + road.kerb + road.shoulder;
 // The highest ground under the road around each point, then evened: a road that never dips into the ground.
 const stations = [];
 for (let z = margin; z <= length - margin; z += step) stations.push(z);
 const tops = stations.map(z => {
  let top = -Infinity;
  for (let along = -step / 2; along <= step / 2; along += probe) for (let across = -reach; across <= reach; across += probe)
   top = Math.max(top, land.heightAt(centreX(z + along) + across, z + along));
  return top;
 });
 const around = (values, index) => values.slice(Math.max(0, index - easing), index + easing + 1);
 const raised = tops.map((_, index) => Math.max(...around(tops, index)));
 const points = stations.map((z, index) => {
  const near = around(raised, index);
  return [centreX(z), near.reduce((sum, value) => sum + value, 0) / near.length + clearance, z];
 });
 // The verge: a strip of the ground along the road, as a section that lies on it (the track tool's ribbon).
 const verge = [];
 for (let offset = VALLEY_STAGE.verge.half; offset >= -VALLEY_STAGE.verge.half; offset -= VALLEY_STAGE.verge.step) verge.push({offset, height: 0, ground: true});
 return {
  land, worldOptions, points, verge,
  // The dressing's hook: true within `radius` m of the road and its shoulders.
  keepClear: (x, z, radius) => z >= margin - radius && z <= length - margin + radius && Math.abs(x - centreX(z)) < reach + VALLEY_STAGE.keepClear + radius,
 };
}
