// The track tool drawn with Three: the ribbons of a road as meshes, its posts as instances, with physically based
// materials that are Three's own standard ones given a surface finish (core's addSurfaceFinish), so the host's lights,
// shadows, fog, sky reflection and tone mapping apply. Nothing here is an image: the asphalt's stones, patches and
// rubbered line, its painted lines, the kerb's stripes, the galvanised steel and the fence's mesh are worked out in
// the shader from the road's own coordinates (vRoad: x 0..1 across a part, y metres along the road), so they stay
// sharp at any distance. A host with weather passes its own material factory (the surface tool's weather material)
// and the road wets, puddles and takes snow with the rest of its world.
import * as THREE from 'three';
import {addSurfaceFinish} from '../core/surface-finish.js';
import {createRibbon} from './ribbon.js';
import {createRoadPosts} from './road.js';

export const ROAD_LOOK_DEFAULTS = Object.freeze({
  asphalt: 0x34363a, asphaltRoughness: .86,
  grain: .06,              // relief of the asphalt's stones (slope of its normal)
  patches: .34,            // how much the asphalt's colour varies from patch to patch
  rubber: .3,              // how dark and smooth the cars have run the middle of the road; 0: a road nobody races on
  paint: 0xe6e3d8,         // colour of the lines
  paintWear: .45,          // share of the paint that traffic has worn away
  edgeLine: .2,            // m, width of the line along each edge; 0: none
  edgeInset: .35,          // m from the edge of the asphalt to that line
  centreLine: .16,         // m, width of the dashes down the middle; 0: none
  dash: 3, dashGap: 6,     // m painted, m left bare
  kerbA: 0xb3221a, kerbB: 0xe6e3d8, kerbStripe: 2.5,   // the two colours of a kerb and the length of a stripe, m
  kerbRoughness: .62,
  steel: 0xb4b9bd, steelRoughness: .34, steelMetalness: .9,   // guardrails and posts: galvanised
  concrete: 0x8c8e8f, concreteRoughness: .9,                  // walls, verges and the slab
  mesh: .1,                // m between the wires of the catch fence
  wire: .1,                // share of a mesh cell a wire covers
  meshHaze: .05,           // share of the view a fence too far to show its wires still covers
  shoulder: 0x6a5f50, shoulderRoughness: 1,
});
const ROAD_COORDINATES = {vertexDeclarations: 'varying vec2 vRoad;', vertex: 'vRoad = uv;'};
const FENCE_ALPHA_TEST = .5;

// The look of a road: its materials. width: m of asphalt, for the lines. material(parameters): makes each standard
// material; a host gives its own to have the road in its weather (default: a plain MeshStandardMaterial).
export function createRoadLook({width, material = parameters => new THREE.MeshStandardMaterial(parameters), ...options} = {}) {
  if (!(width > 0)) throw RangeError('A road look needs the width of the asphalt');
  const unknown = Object.keys(options).filter(key => !(key in ROAD_LOOK_DEFAULTS));
  if (unknown.length) throw Error('Unknown road look option: ' + unknown.join(', '));
  const o = {...ROAD_LOOK_DEFAULTS, ...options};
  const uniforms = {
    uRoadWidth: {value: width},
    uRoadLines: {value: new THREE.Vector4(o.edgeLine, o.edgeInset, o.centreLine, o.paintWear)},
    uRoadDash: {value: new THREE.Vector2(o.dash, o.dashGap)},
    uRoadPaint: {value: new THREE.Color(o.paint)},
    uRoadWear: {value: new THREE.Vector3(o.grain, o.patches, o.rubber)},
    uKerb: {value: [new THREE.Color(o.kerbA), new THREE.Color(o.kerbB)]},
    uKerbStripe: {value: o.kerbStripe},
    uFenceMesh: {value: new THREE.Vector3(o.mesh, o.wire, o.meshHaze)},
  };
  const finish = (base, key, declarations, code) => { addSurfaceFinish(base, {key: 'road-' + key, uniforms, ...ROAD_COORDINATES, declarations: 'varying vec2 vRoad;\n' + declarations, code}); return base; };
  const surface = finish(material({color: o.asphalt, roughness: o.asphaltRoughness}), 'asphalt',
    'uniform float uRoadWidth; uniform vec4 uRoadLines; uniform vec2 uRoadDash; uniform vec3 uRoadPaint, uRoadWear;', /* glsl */`
  vec2 metres = vec2((vRoad.x - 0.5) * uRoadWidth, vRoad.y);
  float pixel = length(fwidth(metres)) + 1e-4;
  // Stones near by, grain a little further, patches of older and newer asphalt far away.
  float stones = mix(0.5, valueNoise(vec3(metres * 60.0, 1.0)), 1.0 - smoothstep(0.008, 0.04, pixel));
  float grain = mix(0.5, valueNoise(vec3(metres * 11.0, 2.0)), 1.0 - smoothstep(0.05, 0.25, pixel));
  float patches = valueNoise(vec3(metres * vec2(0.5, 0.11), 3.0)) * 0.65 + valueNoise(vec3(metres * 1.9, 5.0)) * 0.35;
  // Where the cars run the stones are polished and rubbered: darker and smoother, in two broad tyre lines.
  float line = uRoadWear.z * exp(-pow((abs(metres.x) - uRoadWidth * 0.13) / (uRoadWidth * 0.11), 2.0)) * (0.55 + 0.45 * valueNoise(vec3(metres.y * 0.07, metres.x * 0.5, 7.0)));
  diffuseColor.rgb *= (1.0 - uRoadWear.y * 0.5 + uRoadWear.y * patches) * (0.84 + 0.32 * stones) * (1.0 - 0.55 * line);
  roughnessFactor = clamp(roughnessFactor + 0.12 * (stones - 0.5) - 0.3 * line, 0.05, 1.0);
  normal = normalize(normal - finishSlope(stones * 0.65 + grain * 0.35, normal) * uRoadWear.x * (1.0 - line));
  // The paint: a line along each edge and dashes down the middle, worn where the stones stand proud.
  float edge = 1.0 - smoothstep(uRoadLines.x * 0.5 - pixel, uRoadLines.x * 0.5 + pixel, abs(abs(metres.x) - (uRoadWidth * 0.5 - uRoadLines.y - uRoadLines.x * 0.5)));
  float along = mod(metres.y, uRoadDash.x + uRoadDash.y);
  float dash = smoothstep(0.0, pixel, along) * (1.0 - smoothstep(uRoadDash.x - pixel, uRoadDash.x, along));
  float centre = (1.0 - smoothstep(uRoadLines.z * 0.5 - pixel, uRoadLines.z * 0.5 + pixel, abs(metres.x))) * dash;
  float painted = max(edge * step(1e-4, uRoadLines.x), centre * step(1e-4, uRoadLines.z));
  painted *= 1.0 - uRoadLines.w * smoothstep(0.35, 0.75, stones * 0.5 + grain * 0.5 + 0.25 * (patches - 0.5));
  diffuseColor.rgb = mix(diffuseColor.rgb, uRoadPaint, clamp(painted, 0.0, 1.0));
  roughnessFactor = mix(roughnessFactor, 0.55, painted * 0.6);`);
  const kerb = finish(material({color: 0xffffff, roughness: o.kerbRoughness}), 'kerb', 'uniform vec3 uKerb[2]; uniform float uKerbStripe;', /* glsl */`
  float stripe = fract(vRoad.y / (uKerbStripe * 2.0)), soft = fwidth(vRoad.y) / (uKerbStripe * 2.0) + 1e-4;
  float scuff = valueNoise(vec3(vRoad.y * 3.0, vRoad.x * 4.0, 11.0));
  diffuseColor.rgb = mix(uKerb[0], uKerb[1], smoothstep(0.5 - soft, 0.5 + soft, stripe) * (1.0 - smoothstep(1.0 - soft, 1.0, stripe))) * (0.72 + 0.28 * scuff);
  roughnessFactor = clamp(roughnessFactor + 0.25 * (scuff - 0.5), 0.05, 1.0);`);
  // Galvanised steel: the zinc's crystals as faint patches, streaks of weather down it.
  const steel = finish(material({color: o.steel, roughness: o.steelRoughness, metalness: o.steelMetalness, side: THREE.DoubleSide}), 'steel', '', /* glsl */`
  float spangle = valueNoise(vec3(vRoad.y * 9.0, vRoad.x * 24.0, 13.0)), streak = valueNoise(vec3(vRoad.y * 2.5, 0.0, 17.0));
  diffuseColor.rgb *= 0.86 + 0.2 * spangle - 0.1 * streak * vRoad.x;
  roughnessFactor = clamp(roughnessFactor + 0.2 * (spangle - 0.5), 0.05, 1.0);`);
  const concrete = finish(material({color: o.concrete, roughness: o.concreteRoughness}), 'concrete', '', /* glsl */`
  float poured = valueNoise(vec3(vRoad.y * 0.6, vRoad.x * 3.0, 19.0)) * 0.6 + valueNoise(vec3(vRoad.y * 7.0, vRoad.x * 30.0, 23.0)) * 0.4;
  // The joints between the lengths it was poured in, every six metres.
  float joint = smoothstep(2.96 - fwidth(vRoad.y), 2.99, abs(mod(vRoad.y, 6.0) - 3.0));
  diffuseColor.rgb *= (0.8 + 0.3 * poured) * (1.0 - 0.3 * joint);`);
  // The catch fence: a woven wire mesh, see-through between its wires (alpha tested, so it sorts with everything).
  const fence = finish(material({color: o.steel, roughness: .5, metalness: .8, side: THREE.DoubleSide, alphaTest: FENCE_ALPHA_TEST}), 'fence',
    'uniform vec3 uFenceMesh;', /* glsl */`
  // Diamonds: two sets of wires at 45 degrees. vRoad.x runs up the fence over its height.
  vec2 wire = vec2(vRoad.y + vRoad.x * 2.4, vRoad.y - vRoad.x * 2.4) / uFenceMesh.x;
  vec2 cell = abs(fract(wire) - 0.5), thin = fwidth(wire);
  float weave = max(1.0 - smoothstep(uFenceMesh.y * 0.5, uFenceMesh.y * 0.5 + thin.x, cell.x), 1.0 - smoothstep(uFenceMesh.y * 0.5, uFenceMesh.y * 0.5 + thin.y, cell.y));
  // Far away a mesh is a haze of steel, not wires: its cover is kept, dithered.
  float far = smoothstep(0.35, 1.2, max(thin.x, thin.y));
  float dither = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
  diffuseColor.a = mix(weave, step(dither, uFenceMesh.z), far);`);
  const shoulder = finish(material({color: o.shoulder, roughness: o.shoulderRoughness}), 'shoulder', '', /* glsl */`
  float gravel = valueNoise(vec3(vRoad.y * 22.0, vRoad.x * 50.0, 29.0)), soil = valueNoise(vec3(vRoad.y * 0.8, vRoad.x * 2.0, 31.0));
  diffuseColor.rgb *= (0.7 + 0.35 * soil) * (0.8 + 0.4 * gravel);
  normal = normalize(normal - finishSlope(gravel, normal) * 0.05);`);
  const materials = {surface, kerb, steel, concrete, fence, shoulder};
  return {materials, uniforms, dispose() { for (const made of Object.values(materials)) made.dispose(); }};
}

export function ribbonGeometry(ribbon) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(ribbon.positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(ribbon.uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(ribbon.indices, 1));
  geometry.computeVertexNormals();
  return geometry;
}

// The road drawn: one mesh per part, and its posts as instances. sections: createRoadSections()'s; look:
// createRoadLook()'s; heightAt: the host's ground, for a section or a post that stands on it. The asphalt, kerbs and
// verges take shadows; what stands on the road casts them.
export function createRoadView({route, sections, look, heightAt} = {}) {
  if (!route || !sections || !look) throw TypeError('A road view needs a route, the road sections and a road look');
  const group = new THREE.Group(), geometries = [], {materials} = look;
  const add = (section, material, {cast = false} = {}) => {
    const geometry = ribbonGeometry(createRibbon(route, {section, heightAt}));
    geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true; mesh.castShadow = cast;
    group.add(mesh);
  };
  add(sections.surface, materials.surface);
  for (const section of sections.kerbs) add(section, materials.kerb);
  for (const section of sections.verges) add(section, materials.concrete);
  for (const section of sections.barriers) add(section, materials.concrete, {cast: true});
  for (const section of sections.rails) add(section, materials.steel, {cast: true});
  for (const section of sections.fences) add(section, materials.fence);
  for (const section of sections.deck) add(section, materials.concrete, {cast: true});
  for (const section of sections.shoulders) add(section, materials.shoulder);
  // Posts: one unit box, placed by the road's own post matrices.
  const box = new THREE.BoxGeometry(1, 1, 1);
  geometries.push(box);
  for (const stand of [...sections.posts.rail, ...sections.posts.fence]) {
    const {count, matrices} = createRoadPosts(route, stand, sections.posts.every, heightAt), posts = new THREE.InstancedMesh(box, materials.steel, count);
    posts.instanceMatrix.array.set(matrices);
    posts.instanceMatrix.needsUpdate = true;
    posts.castShadow = true; posts.receiveShadow = true;
    posts.computeBoundingSphere();
    group.add(posts);
  }
  return {group, dispose() { group.removeFromParent(); for (const geometry of geometries) geometry.dispose(); for (const child of group.children) child.dispose?.(); }};
}
