import {MathUtils} from 'three';

// Level each road across its width at the height of its own centreline,
// the way airfield.js grades the practice strip, and keep trees off it.
export const GRADE = {
  minHalf: 1.2, // m, footpaths narrower than this follow the ground as it is
  verge: 0.6, // m of level ground kept beyond the carriageway edge
  shoulder: 2.5, // m over which the cut or fill eases back into the hillside
  treeGap: 1.5, // m of clear ground beside any road or path
  maxCell: 6, // m, terrain rings coarser than this keep the surveyed relief
};

// sample(x, z, out) is the road field lookup of networks.js.
export function gradeRoads(world, sample) {
  const {heightAt, canopy} = world;
  const road = {distance: 0, half: 0, x: 0, z: 0};
  world.heightAt = (x, z, cell = 0) => {
    const ground = heightAt(x, z, cell);
    if (cell > GRADE.maxCell || !sample(x, z, road) || road.half < GRADE.minHalf) return ground;
    const beyond = road.distance - road.half - GRADE.verge;
    if (beyond >= GRADE.shoulder) return ground;
    return MathUtils.lerp(heightAt(road.x, road.z, cell), ground, MathUtils.smoothstep(beyond, 0, GRADE.shoulder));
  };
  world.canopy = (x, z) => (sample(x, z, road) && road.distance < road.half + GRADE.treeGap ? 0 : canopy(x, z));
}
