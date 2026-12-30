// Fixed rocks in the shore: where each one stands, and the calm it leaves behind it. The calm (shelter, 0..1) goes into the shore
// texture, so everything that reads the shore sees it: the drawn waves, the swash, the spray, the caustics and what floats.
import * as THREE from 'three';

// The slope channel of the shore texture also carries the shelter: slope + SHELTER_UNIT x (shelter in 255 steps).
export const SHELTER_UNIT = 16;
const SHELTER_STEPS = 255, MAX_SLOPE = SHELTER_UNIT - .1;
const LEE = Object.freeze({
  minRadius: .7,          // m: a smaller stone stops no wave
  emergence: [-.4, .4],   // m of its top above still water, from no shelter to all of it
  strength: .9,           // calm right behind it
  length: 7, hold: .3,    // radii the calm reaches; share of that before it starts to fill in again
  narrowing: .5,          // the waves close in from both sides: width lost by the end
  edge: [.55, 1.35],      // of the half width: full calm, none
});
const {smoothstep} = THREE.MathUtils;
const DIRECTION_SPAN = 3;   // texels each way over which the way to the beach is read

// Every mesh under `object` as a stone: {x, z, radius, top} in metres, in the world.
export function rockFootprints(object) {
  object.updateWorldMatrix(true, true);
  const rocks = [], box = new THREE.Box3(), size = new THREE.Vector3(), centre = new THREE.Vector3();
  object.traverse(mesh => {
    if (!mesh.isMesh) return;
    box.setFromObject(mesh, true).getSize(size);
    box.getCenter(centre);
    rocks.push({x: centre.x, z: centre.z, radius: (size.x + size.z) / 4, top: box.max.y});
  });
  return rocks;
}

// Writes the shelter of `rocks` over the one already in the packed shore texels (any number of times), and gives each rock its
// `toBeach`, the way the waves are going there ([0, 0] where the shore has none).
export function bakeShelter({data, width: n}, {x: centreX, y: centreZ}, half, rocks) {
  const texel = 2 * half / n, column = x => (x - centreX + half) / texel - .5, row = z => (z - centreZ + half) / texel - .5;
  const clampIndex = i => THREE.MathUtils.clamp(Math.round(i), 0, n - 1), distance = (i, j) => data[(clampIndex(j) * n + clampIndex(i)) * 4 + 1];
  const calm = new Map();
  for (const rock of rocks) {
    const i = column(rock.x), j = row(rock.z), s = DIRECTION_SPAN;
    const dx = distance(i - s, j) - distance(i + s, j), dz = distance(i, j - s) - distance(i, j + s), d = Math.hypot(dx, dz);
    rock.toBeach = d > 0 ? [dx / d, dz / d] : [0, 0];
    const strength = LEE.strength * smoothstep(rock.top, ...LEE.emergence), reach = rock.radius * LEE.length;
    if (!d || rock.radius < LEE.minRadius || strength <= 0) continue;
    for (let b = clampIndex(row(rock.z - reach)); b <= clampIndex(row(rock.z + reach)); b++) for (let a = clampIndex(column(rock.x - reach)); a <= clampIndex(column(rock.x + reach)); a++) {
      const x = centreX - half + (a + .5) * texel - rock.x, z = centreZ - half + (b + .5) * texel - rock.z;
      const along = (x * rock.toBeach[0] + z * rock.toBeach[1]) / reach, across = Math.abs(x * rock.toBeach[1] - z * rock.toBeach[0]);
      if (along <= 0 || along >= 1) continue;
      const halfWidth = rock.radius * (1 - LEE.narrowing * along);
      const value = strength * smoothstep(along, 0, 1 / LEE.length) * (1 - smoothstep(along, LEE.hold, 1)) * (1 - smoothstep(across, LEE.edge[0] * halfWidth, LEE.edge[1] * halfWidth));
      const k = b * n + a;
      calm.set(k, 1 - (1 - (calm.get(k) ?? 0)) * (1 - value));
    }
  }
  for (let k = 0; k < n * n; k++) data[k * 4 + 3] = Math.min(data[k * 4 + 3] % SHELTER_UNIT, MAX_SLOPE) + SHELTER_UNIT * Math.round(SHELTER_STEPS * (calm.get(k) ?? 0));
}

// slopeAndShelter(texel's channel): x = beach slope, y = shelter.
export const SHELTER_GLSL = /* glsl */`
vec2 shoreSlopeShelter(float packed){ float steps = floor(packed / ${SHELTER_UNIT.toFixed(1)}); return vec2(packed - steps * ${SHELTER_UNIT.toFixed(1)}, steps / ${SHELTER_STEPS.toFixed(1)}); }`;
