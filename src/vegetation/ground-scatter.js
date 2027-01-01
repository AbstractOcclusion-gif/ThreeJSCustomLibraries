// A layer of small things on the turf's tiles: plants, litter and stones (ground-kinds.js) rooted on the same ground as the
// blades, all in one draw call. What stands where comes from the host's sample: a kind grows by one of the four shares of
// out.scatter, or where the grass itself stands.
import * as THREE from 'three';
import {seededRandom} from '../core/hash.js';
import {GROUND_KINDS} from './ground-kinds.js';

// reach: m to the farthest thing drawn. tile: m of a repeated tile. seed: of the scatter. sizes: the range an instance is scaled by.
export const GROUND_SCATTER_DEFAULTS = Object.freeze({reach: 26, tile: 6, seed: 7, sizes: [.75, 1.3]});
const FADE_FROM = .7;   // share of the reach from which the things shrink away
const ROUGHNESS = .9;
const SKY_LEAN = 1;      // how far the normals of what sways lean to the sky, so that thin leaves take the light of the ground

// layers: [{kind, density, channel?}]: a name of GROUND_KINDS (or a kind function), instances per square metre, and the
// share of out.scatter (0 to 3) it grows by; without a channel it grows where the grass stands.
// Returns what the turf's `layers` option takes.
export function groundScatterLayer({layers, reach = GROUND_SCATTER_DEFAULTS.reach, tile = GROUND_SCATTER_DEFAULTS.tile,
  seed = GROUND_SCATTER_DEFAULTS.seed, sizes = GROUND_SCATTER_DEFAULTS.sizes}) {
  if (!layers?.length || !(reach > 0) || !(tile > 0)) throw RangeError('A ground scatter needs layers, a reach and a tile size');
  const random = seededRandom(seed), position = [], normal = [], color = [], root = [], sway = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (const {kind, density, channel = -1} of layers) {
    const make = typeof kind === 'function' ? kind : GROUND_KINDS[kind];
    if (!make || !(density >= 0) || !(channel >= -1 && channel <= 3)) throw RangeError(`Ground scatter layer: unknown kind, density or channel (${kind}, ${density}, ${channel})`);
    for (let count = Math.round(density * tile * tile); count > 0; count--) {
      const part = make(random), x = random() * tile, z = random() * tile, chance = random();
      const yaw = random() * Math.PI * 2, cos = Math.cos(yaw), sin = Math.sin(yaw), size = THREE.MathUtils.lerp(sizes[0], sizes[1], random());
      const turned = part.position.slice();
      for (let k = 0; k < turned.length; k += 3) {
        const px = part.position[k] * size, pz = part.position[k + 2] * size;
        turned[k] = px * cos - pz * sin; turned[k + 1] = part.position[k + 1] * size; turned[k + 2] = px * sin + pz * cos;
      }
      for (let k = 0; k < turned.length; k += 9) {
        // One normal a triangle, turned to the sky: the material lights both sides.
        n.crossVectors(b.fromArray(turned, k + 3).sub(a.fromArray(turned, k)), c.fromArray(turned, k + 6).sub(a)).normalize();
        if (n.y < 0) n.negate();
        if (part.sway > 0) { n.y += SKY_LEAN; n.normalize(); }
        for (let corner = 0; corner < 3; corner++) { normal.push(n.x, n.y, n.z); root.push(x, z, chance, channel); sway.push(part.sway); }
      }
      position.push(...turned);
      color.push(...part.color);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setAttribute('root', new THREE.Float32BufferAttribute(root, 4));
  geometry.setAttribute('sway', new THREE.Float32BufferAttribute(sway, 1));
  const side = tile.toFixed(2), far = reach.toFixed(2);
  return ({uniforms, glsl}) => {
    const material = new THREE.MeshStandardMaterial({vertexColors: true, side: THREE.DoubleSide, roughness: ROUGHNESS});
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 root; attribute float sway;
        ${glsl}`).replace('#include <begin_vertex>', `
        // The root on its tile, as the blades find theirs; the instance carries the tile's place.
        vec2 tileAt = instanceMatrix[3].xz; float salt = turfHash(tileAt * .137);
        vec2 local = mod(root.xy + vec2(salt, fract(salt * 7.31)) * ${side}, ${side}), rootAt = tileAt + local, grade;
        vec4 field = turfInside(uNearBox, rootAt) ? turfCell(uNear, uNearBox, rootAt, grade) : turfInside(uWideBox, rootAt) ? turfCell(uWide, uWideBox, rootAt, grade) : vec4(0.);
        float share = root.w < 0. ? field.z * step(.02, field.y) : turfScatter(rootAt)[int(root.w)];
        float away = distance(uEye, vec3(rootAt.x, field.x, rootAt.y));
        float size = step(root.z, share) * (1. - smoothstep(${(reach * FADE_FROM).toFixed(2)}, ${far}, away + (root.z - .5) * ${(reach * (1 - FADE_FROM)).toFixed(2)}));
        vec3 transformed = vec3(local.x, field.x, local.y) + position * size;
        transformed.xz += turfWind(rootAt, root.z) * sway * position.y * size;`);
      // Both sides take the light of the normal as built (turned to the sky), as the blades do: a leaf seen from below stays lit.
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
        'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.;');
    };
    material.customProgramCacheKey = () => `ground-scatter:${side}:${far}:${glsl}`;
    return {ring: {reach, tile}, geometry, material};
  };
}
