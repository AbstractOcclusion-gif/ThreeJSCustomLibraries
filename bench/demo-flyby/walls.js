import {MathUtils} from 'three';
import {createStripMesh} from './strip-mesh.js';

// BD TOPO walls, quays and ruins as one static batch. The surveyed line is
// the wall's axis and its altitude the top of the wall. The 8 m relief does
// not hold the terraces behind them, so each top is kept within a plausible
// height above the ground. Like the trees, they are visual only.
const WALL = {
  station: 6, // m between sections, so a wall follows the ground
  footing: 0.6, // m that a wall continues below ground
  shortest: 0.05, // m, shorter sections are skipped
  // colour: linear albedo, then 1 for masonry. half: half thickness, m.
  // typical: height where the survey has no altitude, m. height: least and
  // most above the ground, m. foot: lowest the base may sit, m of altitude.
  kinds: {
    retaining: {colour: [0.38, 0.3, 0.22, 1], half: 0.3, typical: 1.8, height: [0.8, 4]},
    wall: {colour: [0.45, 0.4, 0.33, 1], half: 0.2, typical: 1.6, height: [0.8, 3]},
    ruin: {colour: [0.33, 0.27, 0.2, 1], half: 0.35, typical: 1.5, height: [0.5, 3]},
    quay: {colour: [0.4, 0.38, 0.35, 1], half: 0.5, typical: 1, height: [0.3, 2.5], foot: -1.5},
  },
};

export function createWalls(runs, world, uniforms, lighting) {
  const {slab, finish} = createStripMesh('Walls', uniforms, lighting);
  for (const {kind, points} of runs) {
    const spec = WALL.kinds[kind];
    if (!spec) throw Error('Unknown wall kind: ' + kind);
    let previous = null;
    for (let i = 1; i < points.length; i++) {
      const [ax, az, aTop] = points[i - 1],
        [bx, bz, bTop] = points[i];
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / WALL.station));
      for (let k = i === 1 ? 0 : 1; k <= steps; k++) {
        const t = k / steps,
          x = MathUtils.lerp(ax, bx, t),
          z = MathUtils.lerp(az, bz, t),
          ground = world.heightAt(x, z);
        const surveyed = aTop == null || bTop == null ? spec.typical : MathUtils.lerp(aTop, bTop, t) - ground;
        const station = {
          x,
          z,
          top: ground + MathUtils.clamp(surveyed, ...spec.height),
          bottom: Math.min(ground - WALL.footing, spec.foot ?? Infinity),
        };
        if (previous && Math.hypot(x - previous.x, z - previous.z) >= WALL.shortest)
          slab(previous, station, 0, spec.half, [previous.bottom, station.bottom], [previous.top, station.top], spec.colour, {
            open: true,
          });
        previous = station;
      }
    }
  }
  return finish();
}
