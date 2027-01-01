// A layer of small things on the turf's tiles: plants, litter and stones (ground-kinds.js) rooted on the same ground as the
// blades, one draw per occupied detail level. What stands where comes from the host's sample: a kind grows by one of the four shares of
// out.scatter, or where the grass itself stands.
import * as THREE from 'three';
import {seededRandom} from '../core/hash.js';
import {GROUND_KINDS} from './ground-kinds.js';

// reach: m to the farthest thing drawn. tile: m of a repeated tile. seed: of the scatter. sizes: the range an instance is scaled by.
export const GROUND_SCATTER_DEFAULTS = Object.freeze({reach: 26, tile: 6, seed: 7, sizes: [.75, 1.3]});
// Limit the change to small foliage. At a 50° vertical FOV a 2 cm leaflet spans roughly one to three
// pixels on an 800-line display at these distances. Keep each whole tile detailed up to its nearest edge.
const DETAIL_METRES = {low: 6, high: 14, referenceFov: 50};
const DETAIL_SCALE = Math.tan(THREE.MathUtils.degToRad(DETAIL_METRES.referenceFov / 2));
const REDUCIBLE = new Set(['clover', 'leafLitter']);
const TALL = new Set(['seedStalk', 'daisy', 'dandelion']);
const FADE_FROM = .7;   // share of the reach from which the things shrink away
const ROUGHNESS = .9;
const SKY_LEAN = 1;      // how far the normals of what sways lean to the sky, so that thin leaves take the light of the ground

// layers: [{kind, density, channel?}]: a name of GROUND_KINDS (or a kind function), instances per square metre, and the
// share of out.scatter (0 to 3) it grows by; without a channel it grows where the grass stands.
// Returns what the turf's `layers` option takes.
export function groundScatterLayer({layers, reach = GROUND_SCATTER_DEFAULTS.reach, tile = GROUND_SCATTER_DEFAULTS.tile,
  lod = true, beyond = 0, seed = GROUND_SCATTER_DEFAULTS.seed, sizes = GROUND_SCATTER_DEFAULTS.sizes}) {
  if (!layers?.length || !(reach > 0) || !(tile > 0)) throw RangeError('A ground scatter needs layers, a reach and a tile size');
  if (!(beyond >= 0 && beyond < reach)) throw RangeError('Outer scatter needs a nearer band inside its reach');
  const random = seededRandom(seed);
  const near = tileBuilder(), farTile = !beyond && lod && layers.some(({kind}) => REDUCIBLE.has(kind)) ? tileBuilder() : null;
  let mask = 0;
  for (const {kind, density, channel = -1} of layers) {
    const make = typeof kind === 'function' ? kind : GROUND_KINDS[kind];
    if (!make || !Number.isFinite(density) || density < 0 || !Number.isInteger(channel) || channel < -1 || channel > 3)
      throw RangeError(`Ground scatter layer: unknown kind, density or channel (${kind}, ${density}, ${channel})`);
    // Replay only this plant's random values for its smaller model. All original random draws stay in order.
    const skip = beyond && !TALL.has(kind);
    const simplify = farTile && REDUCIBLE.has(kind), draws = [];
    let cursor = 0;
    const record = () => { const value = random(); draws.push(value); return value; };
    const replay = () => draws[cursor++];
    near.begin(kind, channel);
    farTile?.begin(kind, channel);
    for (let count = Math.round(density * tile * tile); count > 0; count--) {
      draws.length = cursor = 0;
      const part = beyond && !skip ? make(random, true) : make(simplify ? record : random);
      const x = random() * tile, z = random() * tile, chance = random();
      const yaw = random() * Math.PI * 2, cos = Math.cos(yaw), sin = Math.sin(yaw), size = THREE.MathUtils.lerp(sizes[0], sizes[1], random());
      if (skip) continue; // preserve the seed stream and all later root positions
      near.append(part, x, z, chance, channel, cos, sin, size, part.sway);
      farTile?.append(simplify ? make(replay, true) : part, x, z, chance, channel, cos, sin, size, part.sway);
    }
  }
  const geometry = near.finish(), distant = farTile?.finish();
  function select(enabled) {
    mask = near.select(enabled);
    farTile?.select(enabled);
  }
  select();
  function detailRange(camera, density) {
    if (!distant || !camera.isPerspectiveCamera) return Infinity;
    return THREE.MathUtils.lerp(DETAIL_METRES.low, DETAIL_METRES.high, density) * camera.projectionMatrix.elements[5] * DETAIL_SCALE;
  }
  const ring = {reach, tile};
  const inner = beyond * FADE_FROM;
  if (beyond) ring.from = Math.max(0, inner - (beyond - inner) / 2);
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
        // Most roots are absent on mixed terrain. Reject by the nearest share before four height reads,
        // wind, projection and shadow coordinates. Every vertex of the plant takes the same branch.
        if (root.w >= 0. && root.z > turfScatter(rootAt)[int(root.w)]) { gl_Position = vec4(2.,2.,2.,1.); return; }
        vec4 field = turfInside(uNearBox, rootAt) ? turfCell(uNear, uNearBox, rootAt, grade) : turfInside(uWideBox, rootAt) ? turfCell(uWide, uWideBox, rootAt, grade) : vec4(0.);
        if (root.w < 0. && root.z > field.z * step(.02, field.y)) { gl_Position = vec4(2.,2.,2.,1.); return; }
        float away = distance(uEye, vec3(rootAt.x, field.x, rootAt.y));
        float size = (1. - smoothstep(${(reach * FADE_FROM).toFixed(2)}, ${far}, away + (root.z - .5) * ${(reach * (1 - FADE_FROM)).toFixed(2)}));
        ${beyond ? `size *= smoothstep(${inner.toFixed(2)}, ${beyond.toFixed(2)}, away + (root.z - .5) * ${(beyond * (1 - FADE_FROM)).toFixed(2)});` : ''}
        if (size <= 0.) { gl_Position = vec4(2.,2.,2.,1.); return; }
        vec3 transformed = vec3(local.x, field.x, local.y) + position * size;
        transformed.xz += turfWind(rootAt, root.z) * sway * position.y * size;`);
      // Both sides take the light of the normal as built (turned to the sky), as the blades do: a leaf seen from below stays lit.
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
        'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.;');
    };
    material.customProgramCacheKey = () => `ground-scatter:${side}:${far}:${beyond}:${glsl}`;
    return {ring, geometry, material, distant, detailRange, select, channels: () => mask};
  };
}

// One static tile per level. Only the small index buffers change when the host switches species.
function tileBuilder() {
  const position = [], normal = [], color = [], root = [], sway = [], ranges = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  let geometry;
  function begin(kind, channel) { ranges.push({kind, channel, start: position.length / 3}); }
  function append(part, x, z, chance, channel, cos, sin, size, swing) {
    const turned = part.position.slice();
    for (let k = 0; k < turned.length; k += 3) {
      const px = part.position[k] * size, pz = part.position[k + 2] * size;
      turned[k] = px * cos - pz * sin; turned[k + 1] = part.position[k + 1] * size; turned[k + 2] = px * sin + pz * cos;
    }
    for (let k = 0; k < turned.length; k += 9) {
      // One normal a triangle, turned to the sky: the material lights both sides.
      n.crossVectors(b.fromArray(turned, k + 3).sub(a.fromArray(turned, k)), c.fromArray(turned, k + 6).sub(a)).normalize();
      if (n.y < 0) n.negate();
      if (swing > 0) { n.y += SKY_LEAN; n.normalize(); }
      for (let corner = 0; corner < 3; corner++) { normal.push(n.x, n.y, n.z); root.push(x, z, chance, channel); sway.push(swing); }
    }
    position.push(...turned);
    color.push(...part.color);
  }
  function finish() {
    geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    geometry.setAttribute('root', new THREE.Float32BufferAttribute(root, 4));
    geometry.setAttribute('sway', new THREE.Float32BufferAttribute(sway, 1));
    geometry.setIndex(Array.from({length: position.length / 3}, (_, i) => i));
    position.length = normal.length = color.length = root.length = sway.length = 0;
    return geometry;
  }
  function select(enabled) {
    const indices = geometry.index;
    let count = 0, mask = 0;
    for (let i = 0; i < ranges.length; i++) {
      const {kind, channel, start} = ranges[i], end = ranges[i + 1]?.start ?? indices.count;
      if (end === start || (enabled && !enabled(kind))) continue;
      mask |= 1 << (channel + 1); // bit zero is ordinary grass cover
      for (let k = start; k < end; k++) indices.array[count++] = k;
    }
    indices.needsUpdate = true;
    geometry.setDrawRange(0, count);
    return mask;
  }
  return {begin, append, finish, select};
}
