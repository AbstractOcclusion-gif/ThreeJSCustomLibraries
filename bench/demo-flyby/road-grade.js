import {MathUtils} from 'three';
import {BAY, SOUTH} from './coast.js';

// Level each road across its width, the way airfield.js grades the practice
// strip, and keep trees off it. The road's own height comes from a smoothed
// copy of the relief: sampled raw, the 8 m survey grid makes a road ripple
// every few metres, while a smoothed one cuts through bumps and fills dips.
export const GRADE = {
  minHalf: 1.2, // m, footpaths narrower than this follow the ground as it is
  verge: 1, // m of level ground kept beyond the carriageway edge
  shoulder: 3.5, // m over which the cut or fill eases back into the hillside
  treeGap: 1.5, // m of clear ground beside any road or path
  maxCell: 3, // m, terrain rings coarser than this keep the surveyed relief
  // A mesh cannot hold a bench narrower than its own cells, so on a coarser
  // ring the level part and the shoulder never shrink below these many cells.
  cellFlat: 0.75,
  cellEase: 1.5,
  cell: 8, // m, spacing of the smoothed copy, the survey's own
  passes: 3, // box blurs of one cell each way: about 11 m of smoothing
};

// The bay's relief, blurred, with a bilinear lookup.
function smoothRelief(heightAt) {
  const size = Math.round(BAY / GRADE.cell);
  let grid = new Float32Array(size * size),
    spare = new Float32Array(size * size);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++)
      grid[j * size + i] = heightAt(((i + 0.5) / size - 0.5) * BAY, ((j + 0.5) / size - 0.5) * BAY + SOUTH);
  const blur = (step, count) => {
    for (let line = 0; line < size; line++)
      for (let k = 0; k < size; k++) {
        const at = step === 1 ? line * size + k : k * size + line;
        const before = k ? at - step : at,
          after = k < count - 1 ? at + step : at;
        spare[at] = (grid[before] + grid[at] + grid[after]) / 3;
      }
    [grid, spare] = [spare, grid];
  };
  for (let pass = 0; pass < GRADE.passes; pass++) {
    blur(1, size);
    blur(size, size);
  }
  return (x, z) => {
    const gx = MathUtils.clamp((x / BAY + 0.5) * size - 0.5, 0, size - 1.001),
      gz = MathUtils.clamp(((z - SOUTH) / BAY + 0.5) * size - 0.5, 0, size - 1.001);
    const i = Math.floor(gx),
      j = Math.floor(gz),
      at = j * size + i;
    const north = MathUtils.lerp(grid[at], grid[at + 1], gx - i),
      south = MathUtils.lerp(grid[at + size], grid[at + size + 1], gx - i);
    return MathUtils.lerp(north, south, gz - j);
  };
}

// sample(x, z, out) is the road field lookup of networks.js.
export function gradeRoads(world, sample) {
  const {heightAt, canopy} = world;
  const level = smoothRelief(heightAt);
  const road = {distance: 0, half: 0, x: 0, z: 0};
  function grade(x, z, cell, ground) {
    if (cell > GRADE.maxCell || !sample(x, z, road) || road.half < GRADE.minHalf) return ground;
    const beyond = road.distance - Math.max(road.half + GRADE.verge, cell * GRADE.cellFlat),
      ease = Math.max(GRADE.shoulder, cell * GRADE.cellEase);
    if (beyond >= ease) return ground;
    return MathUtils.lerp(level(road.x, road.z), ground, MathUtils.smoothstep(beyond, 0, ease));
  }
  world.referenceHeight = (x, z) => grade(x, z, 0, heightAt(x, z));
  world.heightAt = (x, z, cell = 0) => {
    const delta = cell && world.relief ? world.relief.offset(x, z, cell) : 0;
    return grade(x, z, cell, heightAt(x, z, cell) + delta);
  };
  // Metres from the nearest carriageway's edge, below zero on it. Footpaths don't count: branches may cross those.
  world.roadGap = (x, z, out = road) =>
    sample(x, z, out) && out.half >= GRADE.minHalf ? out.distance - out.half : Infinity;
  world.canopy = (x, z) => (sample(x, z, road) && road.distance < road.half + GRADE.treeGap ? 0 : canopy(x, z));
}
