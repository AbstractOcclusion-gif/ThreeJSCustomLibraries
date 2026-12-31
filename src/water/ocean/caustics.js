import * as THREE from 'three';
import {FFT_SAMPLE_GLSL} from './fft.js';
import {SIM_SAMPLE_GLSL} from './sim-window.js';
import {createPass, createTargetScope, QV} from './passes.js';
import {WIND_WAVE_GLSL} from '../waves.js';
import {WATER_IOR} from '../water-optics.js';
import {sunCovers} from '../../core/lighting.js';

// WebAquarium ocean/caustics.js. Each ocean owns the projected grid and map. Two passes: how far the surface throws the light at each
// grid point, then the grid drawn where it lands. The brightness is worked out per pixel from that first map, so a line of light is
// as smooth as the waves and not as the triangles.
export const OCEAN_CAUSTIC_DEFAULTS = Object.freeze({
  on: true,
  resolution: 512,
  halfSize: 40, // m, seen from near; it grows with the distance to the point looked at (WaterSimWindow.ResolveHalfSize does with speed)
  // and the map keeps its fine cells in the middle, wider and wider towards its sides
  reach: 1.5, // half size per metre of that distance
  farthestHalfSize: 160,
  edgeFade: 0.1, // share of the map, at each side, over which it gives way to plain light
  referenceDepth: 6,
  strength: 1,
  depthFade: 0.06,
  normalStrength: 1,
  gridSegments: 200,
  minDepth: 0.8, // m: the light is focused at the depth of the bed, from this to referenceDepth
  ripples: 2, // share of the small wind ripples, the light that dances in the shallows
  rippleSpeed: 1, // of those ripples as the light sees them, 1: as drawn. WebGpuWater's largeCausticTimeScale: .5 is calmer
  every: 1, // frames between two maps: 2 halves the cost, the light then moves at half the frame rate
});
const RESIZE_SHARE = 0.1; // the size holds until the wanted one is this much off, so a small move does not redraw every line of light
// Metres from the middle of the map <-> its own coordinates, -1 to 1 on each axis. The middle is as fine as in a map of uCausticNear.
const CAUSTIC_MAP_GLSL = `
 uniform float uCausticHalf, uCausticNear;
 vec2 causticMapToMetres(vec2 at) { return at * uCausticNear / (1.0 - (1.0 - uCausticNear / uCausticHalf) * abs(at)); }
 vec2 causticMetresToMap(vec2 metres) { return metres / (uCausticNear + (1.0 - uCausticNear / uCausticHalf) * abs(metres)); }`;
export const OCEAN_CAUSTIC_GLSL = `
 #define COAST_CAUSTICS
 ${CAUSTIC_MAP_GLSL}
 uniform sampler2D tCaustics;
 uniform vec2 uCausticCenter;
 uniform vec3 uRefrLight;
 uniform float uCausticStrength, uCausticOn, uCausticDepthFade, uCausticEdgeFade;
 float causticRawLevel(vec3 p, float lod) {
  if (uCausticOn < .5) return 1.0;
  vec2 mapXZ = p.xz - uRefrLight.xz * p.y / uRefrLight.y;
  vec2 metres = mapXZ - uCausticCenter, side = metres / (2.0 * uCausticHalf) + .5;
  vec2 e = smoothstep(0.0, uCausticEdgeFade, side) * (1.0 - smoothstep(1.0 - uCausticEdgeFade, 1.0, side));
  return mix(1.0, textureLod(tCaustics, causticMetresToMap(metres) * .5 + .5, lod).r, e.x * e.y);
 }
 float causticRaw(vec3 p) { return causticRawLevel(p, 0.0); }
 float causticLight(vec3 p) {
  return 1.0 + (causticRaw(p) - 1.0) * uCausticStrength * exp(-uCausticDepthFade * max(0.0, -p.y)) * smoothstep(0.0, .3, -p.y);
 }`;

export function createOceanCaustics(fft, sun, settings, wake, cover, ripples) {
  const renderer = fft.renderer;
  const scope = createTargetScope(renderer);
  const s = {...OCEAN_CAUSTIC_DEFAULTS, ...settings};
  const target = new THREE.WebGLRenderTarget(s.resolution, s.resolution, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: true,   // the sunbeams of a water chunk read it blurred
    minFilter: THREE.LinearMipmapLinearFilter,
  });
  const geometry = new THREE.PlaneGeometry(2, 2, s.gridSegments, s.gridSegments).rotateX(-Math.PI / 2);
  const uniforms = {
    tCaustics: {value: target.texture},
    uCausticCenter: {value: new THREE.Vector2()},
    uCausticHalf: {value: s.halfSize},
    uCausticNear: {value: s.halfSize},
    uCausticDepth: {value: s.referenceDepth},
    uRefrLight: {value: new THREE.Vector3(0, -1, 0)},
    uCausticOn: {value: 0},
    uCausticStrength: {value: s.strength},
    uCausticDepthFade: {value: s.depthFade},
    uCausticEdgeFade: {value: s.edgeFade},
  };
  const covers = sunCovers(cover);
  const coverUniforms = Object.assign({}, ...covers.map(part => part.uniforms));
  const glsl =
    OCEAN_CAUSTIC_GLSL +
    (covers.length
      ? `
 #define OCEAN_SUN_COVER
 ${covers.map(part => part.glsl).join('\n')}
 vec3 oceanSunVisibility(vec3 p) {
  vec2 entry = p.xz - uRefrLight.xz * p.y / uRefrLight.y;
  vec3 worldPosition = vec3(entry.x, 0.0, entry.y);
  vec3 n = vec3(0.0);
  return ${covers.map(part => `(${part.air ?? part.read})`).join(' * ')};
 }`
      : '\n vec3 oceanSunVisibility(vec3 p) { return vec3(1.0); }');
  const rippleTime = {value: 0};   // the light's own clock, slower than the ripples that are drawn
  const cells = s.gridSegments + 1;
  const thrown = new THREE.WebGLRenderTarget(cells, cells, {type: THREE.HalfFloatType, depthBuffer: false});
  const pass = createPass(renderer);
  // xy: m the light lands from where it would through flat water, at the depth of the bed below. One texel per grid point.
  const throwMaterial = new THREE.ShaderMaterial({
    defines: {...fft.defines},
    uniforms: {
      ...fft.uniforms,
      ...wake?.uniforms,
      ...ripples?.uniforms,
      uWindTime: rippleTime,
      ...uniforms,
      uLight: sun,
      uNormalStrength: {value: s.normalStrength},
      uMinDepth: {value: s.minDepth},
      uRippleShare: {value: s.ripples},
    },
    depthTest: false,
    depthWrite: false,
    vertexShader: QV,
    fragmentShader: `
   uniform vec2 uCausticCenter;
   uniform float uCausticDepth, uNormalStrength, uMinDepth, uRippleShare;
   ${CAUSTIC_MAP_GLSL}
   uniform vec3 uLight;
   ${FFT_SAMPLE_GLSL}
   ${wake ? SIM_SAMPLE_GLSL : ''}
   ${ripples ? WIND_WAVE_GLSL : ''}
   #define SURF_CAUSTIC_SHARE 0.25   // a breaking face scatters its light: at full slope it burns a ribbon into the bed
   #define DRY_ABOVE 0.5             // m up the beach: no light through water there
   #define RIPPLE_CALM 1.2           // m of water from which the ripples are at their full height
   vec2 landing(vec3 r, float fall) { return r.xz * (fall / max(.05, -r.y)); }
   void main() {
    vec2 grid = (gl_FragCoord.xy - .5) / ${(cells - 1).toFixed(1)} * 2.0 - 1.0;
    vec2 xz = uCausticCenter + causticMapToMetres(grid);
    ShoreData shore = shoreSample(xz);
    if (shore.influence > 0.0 && shore.depth < -DRY_ABOVE) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
    SurfWaveSample surf = surfSampleAt(xz, shore);
    float h = oceanDisplacementShore(xz, uCausticCenter, 1.0, shore, surf).y;
    OceanFftSum wave = oceanFftNormalSumShore(xz, shore);
    vec2 tilt = wave.tilt * surfAmbientWeight(surf.mask) - surf.slopeXZ * SURF_CAUSTIC_SHARE;
    float depth = mix(uCausticDepth, clamp(shore.depth, uMinDepth, uCausticDepth), shore.influence);
    ${ripples ? 'vec2 small; windWaveHeight(xz, small); tilt -= small * uRippleShare * mix(1.0, smoothstep(0.0, RIPPLE_CALM, shore.depth), shore.influence);' : ''}
    vec3 n = normalize(vec3(tilt.x * uNormalStrength, 1.0, tilt.y * uNormalStrength));
    ${wake ? 'float fade; vec4 ripple = sampleRipple(xz, fade); h += ripple.r; n = normalize(n + vec3(ripple.b, 0.0, ripple.a));' : ''}
    vec2 offset = landing(refract(-uLight, n, 1.0 / ${WATER_IOR}), depth + h) - landing(refract(-uLight, vec3(0, 1, 0), 1.0 / ${WATER_IOR}), depth);
    gl_FragColor = vec4(offset, 0.0, 1.0);
   }`,
  });
  const material = new THREE.ShaderMaterial({
    uniforms: {tThrown: {value: thrown.texture}, uCausticHalf: uniforms.uCausticHalf, uCausticNear: uniforms.uCausticNear},
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    vertexShader: `
   uniform sampler2D tThrown;
   ${CAUSTIC_MAP_GLSL}
   varying vec2 vCell;
   void main() {
    vCell = (position.xz * .5 + .5) * ${(cells - 1).toFixed(1)} + .5;
    gl_Position = vec4(causticMetresToMap(causticMapToMetres(position.xz) + texelFetch(tThrown, ivec2(vCell), 0).xy), 0.0, 1.0);
   }`,
    fragmentShader: `
   uniform sampler2D tThrown;
   ${CAUSTIC_MAP_GLSL}
   varying vec2 vCell;
   #define CAUSTIC_PEAK 8.0   // where the light folds over it would be endless
   vec2 thrownAt(vec2 cell) { return textureLod(tThrown, cell / ${cells.toFixed(1)}, 0.0).xy; }
   void main() {
    vec2 at = (vCell - .5) * ${(2 / (cells - 1)).toPrecision(9)} - 1.0, step = vec2(${(2 / (cells - 1)).toPrecision(9)});
    vec2 metres = causticMapToMetres(at + step) - causticMapToMetres(at - step);   // across two cells
    vec2 dx = (thrownAt(vCell + vec2(1.0, 0.0)) - thrownAt(vCell - vec2(1.0, 0.0))) / metres.x;
    vec2 dz = (thrownAt(vCell + vec2(0.0, 1.0)) - thrownAt(vCell - vec2(0.0, 1.0))) / metres.y;
    float spread = abs((1.0 + dx.x) * (1.0 + dz.y) - dx.y * dz.x);
    gl_FragColor = vec4(1.0 / max(spread, 1.0 / CAUSTIC_PEAK), 0.0, 0.0, 1.0);
   }`,
  });
  const scene = new THREE.Scene(),
    camera = new THREE.Camera();
  scene.background = new THREE.Color(0);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  let skipped = Infinity;   // frames since the last map: the first is always drawn
  let first;   // {x, z} of the first map
  return {
    settings: s,
    map: target,
    uniforms: {...uniforms, ...coverUniforms},
    glsl,
    // position: the point the map stands round. eye: where it is seen from.
    update(position, eye = position) {
      const direction = sun.value;
      const active = s.on && s.strength > 0 && direction.y > 0.025;
      uniforms.uCausticOn.value = active ? 1 : 0;
      if (!active) { skipped = Infinity; return; }
      uniforms.uCausticStrength.value = s.strength;
      if (++skipped < s.every) return;   // the last map stays where it was drawn
      skipped = 0;
      const distance = Math.hypot(eye.x - position.x, eye.y - position.y, eye.z - position.z), half = uniforms.uCausticHalf;
      const wanted = Math.max(s.halfSize, Math.min(distance * s.reach, s.farthestHalfSize));
      if (Math.abs(wanted - half.value) > half.value * RESIZE_SHARE) half.value = wanted;
      // From where it first stood, in whole cells of the middle: its lines of light would tremble as the map slides.
      first ??= {x: position.x, z: position.z};
      const cell = 2 * s.halfSize / s.gridSegments, slid = axis => first[axis] + Math.round((position[axis] - first[axis]) / cell) * cell;
      uniforms.uCausticCenter.value.set(slid('x'), slid('z'));
      if (ripples) rippleTime.value = ripples.uniforms.uWindTime.value * s.rippleSpeed;
      const eta = 1 / WATER_IOR;
      uniforms.uRefrLight.value.set(
        -direction.x * eta,
        -Math.sqrt(1 - eta * eta * (1 - direction.y ** 2)),
        -direction.z * eta,
      );
      scope(() => {
        pass.render(throwMaterial, thrown);
        renderer.setRenderTarget(target);
        renderer.clear();
        renderer.render(scene, camera);
      });
    },
    dispose() {
      target.dispose();
      thrown.dispose();
      pass.dispose();
      throwMaterial.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
