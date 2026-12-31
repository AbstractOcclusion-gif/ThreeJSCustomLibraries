// The track tool drawn with Three: the ribbons of a road as meshes, with physically based materials that extend
// Three's own, so the host's lights, shadows, fog, sky reflection and tone mapping apply. The asphalt's grain is a
// small generated texture; its painted lines and the kerb's stripes are drawn in the shader from the road's own
// coordinates (across it, and metres along it), so they stay sharp at any distance and need no image.
import * as THREE from 'three';
import {createDataTexture} from '../core/data-texture.js';
import {hash2} from '../core/hash.js';
import {createRibbon} from './ribbon.js';

export const ROAD_LOOK_DEFAULTS = Object.freeze({
  asphalt: 0x2b2d30, asphaltRoughness: .92,
  grainSize: 1.6,          // m, one tile of the asphalt's grain
  grainDepth: 1.1,         // strength of its relief
  paint: 0xe9e6dc,         // colour of the lines
  paintWear: .35,          // share of the paint the grain has worn away
  edgeLine: .18,           // m, width of the line along each edge; 0: none
  edgeInset: .35,          // m from the edge of the asphalt to that line
  centreLine: .16,         // m, width of the dashes down the middle; 0: none
  dash: 3, dashGap: 6,     // m painted, m left bare
  kerbA: 0xc8281e, kerbB: 0xe9e6dc, kerbStripe: 2.5,   // the two colours of a kerb and the length of a stripe, m
  kerbRoughness: .7,
  barrier: 0xb9bcc0, barrierRoughness: .55, barrierMetalness: .1,
  deck: 0x55585c, deckRoughness: .85,
  shoulder: 0x6f6252, shoulderRoughness: 1,
  wetRoughness: .16,       // roughness of the painted parts under standing water
  wetDarkening: .4,        // share of their colour the water takes
});
const GRAIN_TEXELS = 128;     // texels a side of the generated grain
const GRAIN_SEED = 71;
const ANISOTROPY = 8;         // the asphalt is seen at a grazing angle
const POLISH = 60;            // of 255: how much smoother the proudest stones are than the hollows

// A tileable grain: fine stones as a normal map (rgb) with their roughness in alpha's place (a second texture, g).
function createGrain(depth) {
  const size = GRAIN_TEXELS, height = new Float32Array(size * size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++)
    height[j * size + i] = .6 * hash2(i, j, GRAIN_SEED) + .4 * hash2(i >> 1, j >> 1, GRAIN_SEED + 1);
  const normal = new Uint8Array(size * size * 4), rough = new Uint8Array(size * size * 4);
  const at = (i, j) => height[((j + size) % size) * size + (i + size) % size];
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const dx = (at(i - 1, j) - at(i + 1, j)) * depth, dy = (at(i, j - 1) - at(i, j + 1)) * depth, scale = 1 / Math.hypot(dx, dy, 1), k = (j * size + i) * 4;
    normal[k] = (dx * scale * .5 + .5) * 255; normal[k + 1] = (dy * scale * .5 + .5) * 255; normal[k + 2] = (scale * .5 + .5) * 255; normal[k + 3] = 255;
    // Stones standing proud are polished by the tyres: a little less rough.
    rough[k] = rough[k + 1] = rough[k + 2] = 255 - POLISH * at(i, j); rough[k + 3] = 255;
  }
  const options = {wrap: THREE.RepeatWrapping, filter: 'mipmap', anisotropy: ANISOTROPY};
  return {normal: createDataTexture(normal, size, size, options), roughness: createDataTexture(rough, size, size, options)};
}

// Gives a standard material the road's coordinates in its fragment shader (vRoad: x 0..1 across, y metres along) and
// lets `paint` (GLSL) change diffuseColor with them. Rain then wets it: darker and smoother (uRoadWet: wetness 0..1,
// the roughness of a soaked surface, the share of its colour the water takes).
function paintWithRoadCoordinates(material, uniforms, declarations, paint) {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRoad;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = uv;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vRoad;\nuniform vec3 uRoadWet;\n' + declarations)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + paint + '\ndiffuseColor.rgb *= 1. - uRoadWet.x * uRoadWet.z;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, uRoadWet.y, uRoadWet.x);');
  };
  material.customProgramCacheKey = () => paint;
  return material;
}

// The look of a road: one object of materials and the uniforms behind them. Pass it to several road views and they
// stay in step. width: m of asphalt, for the lines.
export function createRoadLook({width, ...options} = {}) {
  if (!(width > 0)) throw RangeError('A road look needs the width of the asphalt');
  const unknown = Object.keys(options).filter(key => !(key in ROAD_LOOK_DEFAULTS));
  if (unknown.length) throw Error('Unknown road look option: ' + unknown.join(', '));
  const o = {...ROAD_LOOK_DEFAULTS, ...options}, grain = createGrain(o.grainDepth);
  for (const texture of Object.values(grain)) texture.repeat.set(width / o.grainSize, 1 / o.grainSize);
  const uniforms = {
    uRoadWidth: {value: width},
    uRoadLines: {value: new THREE.Vector4(o.edgeLine, o.edgeInset, o.centreLine, o.paintWear)},
    uRoadDash: {value: new THREE.Vector2(o.dash, o.dashGap)},
    uRoadPaint: {value: new THREE.Color(o.paint)},
    uKerb: {value: [new THREE.Color(o.kerbA), new THREE.Color(o.kerbB)]},
    uKerbStripe: {value: o.kerbStripe},
    uRoadWet: {value: new THREE.Vector3(0, o.wetRoughness, o.wetDarkening)},
  };
  const surface = paintWithRoadCoordinates(
    new THREE.MeshStandardMaterial({color: o.asphalt, roughness: o.asphaltRoughness, normalMap: grain.normal, roughnessMap: grain.roughness}), uniforms,
    'uniform float uRoadWidth; uniform vec4 uRoadLines; uniform vec2 uRoadDash; uniform vec3 uRoadPaint;', `
    {
      float across = (vRoad.x - .5) * uRoadWidth, soft = fwidth(across) + 1e-4, softAlong = fwidth(vRoad.y) + 1e-4;
      float edge = 1. - smoothstep(uRoadLines.x * .5 - soft, uRoadLines.x * .5 + soft, abs(abs(across) - (uRoadWidth * .5 - uRoadLines.y - uRoadLines.x * .5)));
      float along = mod(vRoad.y, uRoadDash.x + uRoadDash.y);
      float dash = smoothstep(0., softAlong, along) * (1. - smoothstep(uRoadDash.x - softAlong, uRoadDash.x, along));
      float centre = (1. - smoothstep(uRoadLines.z * .5 - soft, uRoadLines.z * .5 + soft, abs(across))) * dash;
      float painted = max(edge * step(1e-4, uRoadLines.x), centre * step(1e-4, uRoadLines.z));
      // The grain wears the paint: less of it where the stones stand proud.
      #ifdef USE_ROUGHNESSMAP
        painted *= 1. - uRoadLines.w * (1. - texture2D(roughnessMap, vRoughnessMapUv).g) * ${(255 / POLISH).toFixed(3)};
      #endif
      diffuseColor.rgb = mix(diffuseColor.rgb, uRoadPaint, clamp(painted, 0., 1.));
    }`);
  const kerb = paintWithRoadCoordinates(new THREE.MeshStandardMaterial({roughness: o.kerbRoughness}), uniforms,
    'uniform vec3 uKerb[2]; uniform float uKerbStripe;', `
    {
      float stripe = fract(vRoad.y / (uKerbStripe * 2.)), soft = fwidth(vRoad.y) / (uKerbStripe * 2.) + 1e-4;
      diffuseColor.rgb = mix(uKerb[0], uKerb[1], smoothstep(.5 - soft, .5 + soft, stripe) * (1. - smoothstep(1. - soft, 1., stripe)));
    }`);
  const barrier = new THREE.MeshStandardMaterial({color: o.barrier, roughness: o.barrierRoughness, metalness: o.barrierMetalness});
  const deck = new THREE.MeshStandardMaterial({color: o.deck, roughness: o.deckRoughness});
  const shoulder = new THREE.MeshStandardMaterial({color: o.shoulder, roughness: o.shoulderRoughness});
  const materials = {surface, kerb, barrier, deck, shoulder};
  return {materials, uniforms,
    // 0 dry .. 1 soaked: the asphalt and the kerbs darken and shine. A host with weather sets it each frame.
    setWetness(wetness) { uniforms.uRoadWet.value.x = Math.max(0, Math.min(1, wetness)); },
    dispose() {
    for (const material of Object.values(materials)) material.dispose();
    for (const texture of Object.values(grain)) texture.dispose();
  }};
}

export function ribbonGeometry(ribbon) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(ribbon.positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(ribbon.uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(ribbon.indices, 1));
  geometry.computeVertexNormals();
  return geometry;
}

// The road drawn: one mesh per part. sections: createRoadSections()'s; look: createRoadLook()'s; heightAt: the
// host's ground, for a section that lies on it. The asphalt and the kerbs take shadows; the walls and the slab cast them.
export function createRoadView({route, sections, look, heightAt} = {}) {
  if (!route || !sections || !look) throw TypeError('A road view needs a route, the road sections and a road look');
  const group = new THREE.Group(), geometries = [];
  const add = (section, material, {cast = false} = {}) => {
    const geometry = ribbonGeometry(createRibbon(route, {section, heightAt}));
    geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true; mesh.castShadow = cast;
    group.add(mesh);
  };
  add(sections.surface, look.materials.surface);
  for (const section of sections.kerbs) add(section, look.materials.kerb);
  for (const section of sections.barriers) add(section, look.materials.barrier, {cast: true});
  for (const section of sections.deck) add(section, look.materials.deck, {cast: true});
  for (const section of sections.shoulders) add(section, look.materials.shoulder);
  return {group, dispose() { group.removeFromParent(); for (const geometry of geometries) geometry.dispose(); }};
}
