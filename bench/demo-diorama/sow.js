import * as THREE from 'three';
import {hash2} from '../../src/core/hash.js';
import {valueNoise} from '../../src/core/value-noise.js';
import {ALGAE} from './sea-plants.js';

const TRIES=14; // Candidate budget per requested plant.
// Where one kind grows: under `depth[0]` m of water, over ground as smooth or as rough as it likes, in patches.
export function sow({count, on, depth, patch, scale}, ground, {minX, maxX, minZ, maxZ}, seed, substrate = ALGAE.ground) {
  const places = [], {reach, sand} = substrate, patches = valueNoise(seed);
  for (let i = 0; i < count * TRIES && places.length < count; i++) {
    const x = THREE.MathUtils.lerp(minX, maxX, hash2(i, 1, seed)), z = THREE.MathUtils.lerp(minZ, maxZ, hash2(i, 2, seed)), y = ground(x, z);
    if (-y < depth[0] || -y > depth[1] || patches(x / patch.size, z / patch.size) < patch.bare) continue;
    const around = [[reach, 0], [-reach, 0], [0, reach], [0, -reach]].map(([u, v]) => ground(x + u, z + v)), rough = Math.max(y, ...around) - Math.min(y, ...around);
    if (on === 'sand' ? rough > sand : rough < sand || rough > substrate.cliff) continue;
    const shade = .75 + .45 * hash2(i, 4, seed);
    places.push({x, y: y - substrate.sunk, z, yaw: hash2(i, 5, seed) * Math.PI * 2, scale: scale[0] + scale[1] * hash2(i, 6, seed), tint: [shade, shade, shade]});
  }
  return places;
}
