import * as THREE from 'three';
import {CLOUD_GLSL, CLOUD_LIGHT_GLSL} from './cloud-density.js';

// Fly-through clouds. The sky capture (dynamic-sky.js) paints the cloud layer on the dome, which only holds from under
// it. This pass marches the same density field with the same light along every view ray, up to what the scene put in
// front, so the camera can climb to the layer, cross it and look down on it. It runs at a share of the screen and keeps
// premultiplied light with the matching transmittance; sun-scattering.js lays that over the scene (CLOUD_LAYER_GLSL).
// Two things the capture never needs, since it only sees the layer from under it:
// - with the eye inside a cloud, the cloud around it is as thick as a real one (a visibility in metres: the field alone
//   lets the eye see a kilometre) and is lit by the sunlight diffused in it, grey-white, not by the blue of the sky;
// - the sun on the clouds grows with the eye's height in the layer, from the weather's sunlight at the ground (under
//   the base: exactly the capture) to the full sun (over the top), so a storm is dark from under it and bright from
//   over it, and the light comes up while climbing through it.

// Per sky quality (settings.quality): share of the screen the march runs at, each way, and samples per ray.
export const CLOUD_FLIGHT_QUALITY = Object.freeze({
  mobile: {share: 0.25, steps: 24},
  low: {share: 0.5, steps: 32},
  medium: {share: 0.5, steps: 48},
  high: {share: 0.5, steps: 72},
});
const MAX_STEPS = Math.max(...Object.values(CLOUD_FLIGHT_QUALITY).map(q => q.steps));
const INSIDE_REACH = 2; // visibilities from the eye over which the cloud around it is thickened and lit from inside
// How solid the cloud is at a density (0 clear air .. 1): the eye counts as inside a cloud, and a sample as cloud to
// thicken, from SOLID_FROM of the full density. Both shader stages use it.
const SOLID_CLOUD_GLSL = /* glsl */ `
   const float SOLID_FROM = .35;
   float solidCloud(float density) { return smoothstep(0.0, max(SOLID_FROM * uCloudDensity, .000001), density); }`;

// For the pass that lays the layer over the scene. That pass declares sceneDepth and inverseProjection.
export const CLOUD_LAYER_GLSL = /* glsl */ `
uniform sampler2D cloudLayer;   // rgb: cloud light, a: what the clouds let through; 0 only where cloud close to the eye hides all behind it
uniform vec2 cloudLayerSize;    // its size in pixels
uniform bool hasCloudLayer;
const float CLOUD_EDGE_SHARPNESS = 30.0;   // how fast a layer pixel that saw another distance loses its say (per relative difference)
const float CLOUD_EDGE_FLOOR = .0001;      // weight left to every layer pixel, so the four never all drop out
float cloudViewDepth(float depth) {
 vec4 view = inverseProjection * vec4(0.0, 0.0, depth * 2.0 - 1.0, 1.0);
 return -view.z / view.w;
}
// The scene with the clouds over it, read straight: for the many taps of a blur.
vec3 underClouds(vec3 color, vec2 uv) {
 if (!hasCloudLayer) return color;
 vec4 clouds = texture2D(cloudLayer, uv);
 return color * clouds.a + clouds.rgb;
}
// The layer at the pixel being drawn (no cloud without a layer). Each layer pixel marched up to the depth at its own
// centre, so along a silhouette (a ridge against cloud) the four around a screen pixel disagree: those that saw this
// pixel's distance count.
vec4 cloudLayerAt(vec2 uv, float depth) {
 if (!hasCloudLayer) return vec4(0.0, 0.0, 0.0, 1.0);
 vec2 texel = uv * cloudLayerSize - .5, cell = floor(texel), f = texel - cell;
 float here = cloudViewDepth(depth), total = 0.0;
 vec4 clouds = vec4(0.0);
 for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
  vec2 centre = (cell + vec2(float(i), float(j)) + .5) / cloudLayerSize;
  float bilinear = (i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y);
  float seen = cloudViewDepth(texture2D(sceneDepth, centre).r);
  float weight = bilinear * exp(-CLOUD_EDGE_SHARPNESS * abs(seen - here) / here) + CLOUD_EDGE_FLOOR;
  clouds += texture2D(cloudLayer, centre) * weight;
  total += weight;
 }
 return clouds / total;
}
// Cloud close to the eye hides the air behind it: its shafts, fog bank and rainbow are not worth drawing.
bool cloudHidesAir(vec4 clouds) { return clouds.a <= 0.0; }`;

// cloudUniforms, lightUniforms: the sky's (DynamicSky.cloudUniforms / .lightUniforms). skyUniforms: the capture without
// the cloud layer and its fade ({tDynamicSky, tDynamicSkyPrev, uDynamicSkyBlend, uEnvI}): the sky's light on the clouds.
export function createCloudFlight({cloudUniforms, lightUniforms, skyUniforms, sunDirection}) {
  const target = new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, depthBuffer: false});
  const uniforms = {
    ...cloudUniforms,
    ...lightUniforms,
    tDynamicSky: skyUniforms.tDynamicSky,
    tDynamicSkyPrev: skyUniforms.tDynamicSkyPrev,
    uDynamicSkyBlend: skyUniforms.uDynamicSkyBlend,
    uEnvI: skyUniforms.uEnvI,
    sceneDepth: {value: null},
    inverseProjection: {value: new THREE.Matrix4()},
    cameraWorld: {value: new THREE.Matrix4()},
    sunDirection: {value: sunDirection},
    flightSteps: {value: CLOUD_FLIGHT_QUALITY.low.steps},
    sunGain: {value: 1},
    insideExtinction: {value: 0},
    insideReach: {value: 1},
    insideSunlight: {value: 0},
  };
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: /* glsl */ `
   varying vec2 screenUV;
   varying vec3 skyAmbient;
   varying float inCloud;   // 0 with the eye in clear air, 1 with it in solid cloud
   uniform samplerCube tDynamicSky, tDynamicSkyPrev;
   uniform float uDynamicSkyBlend, uCloudAmbient;
   uniform mat4 cameraWorld;
   ${CLOUD_GLSL}
   ${SOLID_CLOUD_GLSL}
   const float SKY_LIGHT_LEAN = 1.0;   // how far the four side samples of the sky's light lean from straight up (1 = 45 degrees)
   vec3 skyAt(vec3 direction) {
    return mix(textureLod(tDynamicSkyPrev, direction, 0.0), textureLod(tDynamicSky, direction, 0.0), uDynamicSkyBlend).rgb;
   }
   // The sky's light on a cloud: the dome above it, read straight up and four ways around. One colour for every ray
   // (so read here, once per corner): the capture tints each cloud with the sky behind it, which from inside a cloud
   // would show the sky through it.
   vec3 skyLight() {
    vec3 side = normalize(vec3(SKY_LIGHT_LEAN, 1.0, 0.0));
    return (skyAt(vec3(0.0, 1.0, 0.0)) + skyAt(side) + skyAt(side * vec3(-1.0, 1.0, 1.0)) + skyAt(side.zyx) + skyAt(side.zyx * vec3(1.0, 1.0, -1.0))) / 5.0;
   }
   void main() {
    screenUV = uv;
    skyAmbient = skyLight() * uCloudAmbient;
    inCloud = uCloudOn < .5 ? 0.0 : solidCloud(cloudDensityAt(cameraWorld[3].xyz));
    gl_Position = vec4(position.xy, 0.0, 1.0);
   }`,
    fragmentShader: /* glsl */ `
   varying vec2 screenUV;
   varying vec3 skyAmbient;
   varying float inCloud;
   uniform highp sampler2D sceneDepth;
   uniform mat4 inverseProjection, cameraWorld;
   uniform vec3 sunDirection;
   uniform float uEnvI, flightSteps;
   uniform float sunGain;            // the sun on the clouds over the weather's sunlight at the ground, at the eye's height
   uniform float insideExtinction;   // per metre: what the cloud around an eye inside it adds, for the set visibility
   uniform float insideReach;        // m from the eye over which it is added
   uniform float insideSunlight;     // share of the sun's cloud light that reaches the eye diffused, from all around
   const vec3 LUMA = vec3(.2126, .7152, .0722);
   const int MAX_STEPS = ${MAX_STEPS};
   const int SUN_SHARE = 2;         // lit samples in a row that share one march toward the sun: its depth changes slowly along a view ray
   const float SEEN_THROUGH = .0001; // least transmittance written for a ray not blocked close to the eye: 0 is kept for those that are
   const float BLOCKED_NEAR = .05;   // a ray is blocked close to the eye when less than this is left of it at the reach around the eye
   const float LEVEL_RAY = .0001;   // view direction y under which a ray never leaves its height
   const vec2 FINE_RANGE = vec2(500.0, 3000.0);   // m from the eye: the fine erosion is whole up to the first, gone past the second
   const vec2 FINE_STRIDE = vec2(10.0, .035);     // m: shortest stride in cloud, and its growth per metre from the eye
   const float FINE_DEEPEN = .12;    // how much longer each stride gets, per stride already taken in the cloud: its face gets the detail
   const float FINE_SHARE = .6;      // most of a ray's samples that may be short strides in cloud; the rest still reach the end of the ray
   const float REFINE_FROM = 2.0;    // a long stride that finds cloud is gone over again when it is this many short ones
   const int FINE_LEAVE = 2;         // empty samples in a row after which the march is out of the cloud
   const float LOW_SUN = .005;      // sun direction y under which the shadow of the cirrus stops lengthening (as in the capture)
   ${CLOUD_GLSL}
   ${CLOUD_LIGHT_GLSL}
   ${SOLID_CLOUD_GLSL}
   // Interleaved gradient noise: a fixed dither per pixel that hides the steps of the march.
   float stepDither(vec2 pixel) { return fract(52.9829189 * fract(dot(pixel, vec2(.06711056, .00583715)))); }
   void main() {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    if (uCloudOn < .5 || uCloudCoverage <= 0.0) return;
    float depth = texture2D(sceneDepth, screenUV).r;
    vec4 view = inverseProjection * vec4(screenUV * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec3 ray = mat3(cameraWorld) * (view.xyz / view.w);
    vec3 direction = normalize(ray);
    vec3 origin = cameraWorld[3].xyz;
    // The sky has no surface: its rays run to where the clouds end.
    float reach = depth < 1.0 ? min(length(ray), CLOUD_FADE_RANGE.y) : CLOUD_FADE_RANGE.y;
    // The stretch of the ray between the cloud base and the cloud top.
    float top = uCloudBottom + uCloudThickness, start = 0.0, end = reach;
    if (abs(direction.y) > LEVEL_RAY) {
     float toBase = (uCloudBottom - origin.y) / direction.y, toTop = (top - origin.y) / direction.y;
     start = max(0.0, min(toBase, toTop));
     end = min(reach, max(toBase, toTop));
    } else if (origin.y < uCloudBottom || origin.y > top) end = 0.0;
    if (end <= start) return;
    float mu = dot(direction, sunDirection);
    vec3 phases = cloudOctavePhases(mu);
    vec3 mid = origin + direction * (start + end) * .5;
    float cirrusShadow = 1.0 - cirrusOpacityAt(mid.xz + sunDirection.xz * max(0.0, (uCirrusAltitude - mid.y) / max(sunDirection.y, LOW_SUN)));
    // Clear air is crossed in long strides, even in the square root of the distance: few samples reach far, and the
    // rest of a ray is always shared out over the samples it has left. A long stride that finds cloud is gone over
    // again in short ones, so the face of the cloud, which is what the eye sees, keeps its detail.
    float dither = stepDither(floor(gl_FragCoord.xy));
    // Around an eye inside a cloud the light is the sunlight diffused in it: no colour of the sky left.
    vec3 diffused = vec3(dot(skyAmbient, LUMA)) + uDynamicSunColor * (uCloudBrightness * sunGain * insideSunlight);
    float transmittance = 1.0, sunDepth = 0.0, travelledTo = start;
    float leftNear = 1.0;   // what is left of the ray at the reach around the eye
    int lit = 0, shortTaken = 0, shortInCloud = 0, empty = 0;
    bool inCloudStride = false;
    vec3 light = vec3(0.0);
    for (int i = 0; i < MAX_STEPS; i++) {
     if (float(i) >= flightSteps || travelledTo >= end) break;
     float rootStep = (sqrt(end) - sqrt(travelledTo)) / (flightSteps - float(i));
     float longStride = (2.0 * sqrt(travelledTo) + rootStep) * rootStep;
     float shortStride = max(FINE_STRIDE.x, travelledTo * FINE_STRIDE.y) * (1.0 + FINE_DEEPEN * float(shortInCloud));
     bool mayRefine = float(shortTaken) < flightSteps * FINE_SHARE && shortStride * REFINE_FROM < longStride;
     float stepLength = inCloudStride && mayRefine ? shortStride : longStride;
     float travelled = travelledTo + dither * stepLength;
     vec3 p = origin + direction * travelled;
     float field = cloudDensityNear(p, 1.0 - smoothstep(FINE_RANGE.x, FINE_RANGE.y, travelled)) * (1.0 - smoothstep(CLOUD_FADE_RANGE.x, CLOUD_FADE_RANGE.y, travelled));
     if (field <= 0.0) {
      if (inCloudStride && ++empty >= FINE_LEAVE) { inCloudStride = false; shortInCloud = 0; }
      travelledTo += stepLength;
      continue;
     }
     empty = 0;
     if (!inCloudStride && mayRefine) { inCloudStride = true; continue; }   // the same stretch again, in short strides
     if (inCloudStride && mayRefine) { shortTaken++; shortInCloud++; }
     // Around an eye inside a cloud: 1 at the eye, 0 past the reach and for an eye in clear air.
     float around = inCloud * (1.0 - smoothstep(0.0, insideReach, travelled));
     float through = exp(-(field + around * insideExtinction * solidCloud(field)) * stepLength);
     // The march toward the sun is most of what a lit sample costs.
     if (lit % SUN_SHARE == 0) sunDepth = cloudSunOpticalDepth(p, sunDirection);
     lit++;
     light += transmittance * (1.0 - through) * cloudSampleLight(p, field, sunDepth, sunGain, mu, phases, mix(skyAmbient, diffused, around), cirrusShadow);
     transmittance *= through;
     if (travelledTo < insideReach) leftNear = transmittance;
     travelledTo += stepLength;
     if (transmittance < CLOUD_MIN_TRANSMITTANCE) break;
    }
    gl_FragColor = vec4(light * uEnvI, leftNear < BLOCKED_NEAR ? 0.0 : max(transmittance, SEEN_THROUGH));
   }`,
  });
  const quad = new THREE.Mesh(geometry, material);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const screenCamera = new THREE.Camera();
  const size = new THREE.Vector2(),
    layerSize = new THREE.Vector2(1, 1);
  return {
    texture: target.texture,
    size: layerSize,
    // Draws the layer for a camera, up to the scene depth it is handed. Leaves its own target bound: the caller, who
    // draws next, restores the renderer. look: {quality (CLOUD_FLIGHT_QUALITY), sunAbove (the sun above the layer over
    // the weather's sunlight at the ground), insideVisibility (m an eye inside a cloud sees), insideExtinction (the
    // same per metre, by the host's fog convention), insideSunlight (share of the sun's cloud light diffused there)}.
    draw(renderer, camera, depth, look) {
      const tier = CLOUD_FLIGHT_QUALITY[look.quality];
      if (!tier) throw Error('Unknown cloud quality: ' + look.quality);
      const eyeHeight = (camera.matrixWorld.elements[13] - uniforms.uCloudBottom.value) / uniforms.uCloudThickness.value;
      uniforms.sunGain.value = THREE.MathUtils.lerp(1, look.sunAbove, THREE.MathUtils.clamp(eyeHeight, 0, 1));
      uniforms.insideExtinction.value = look.insideExtinction;
      uniforms.insideReach.value = look.insideVisibility * INSIDE_REACH;
      uniforms.insideSunlight.value = look.insideSunlight;
      renderer.getDrawingBufferSize(size);
      layerSize.set(Math.max(1, Math.round(size.x * tier.share)), Math.max(1, Math.round(size.y * tier.share)));
      target.setSize(layerSize.x, layerSize.y);
      uniforms.flightSteps.value = tier.steps;
      uniforms.sceneDepth.value = depth;
      uniforms.cameraWorld.value.copy(camera.matrixWorld);
      uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse);
      renderer.setRenderTarget(target);
      renderer.render(scene, screenCamera);
    },
    dispose() {
      target.dispose();
      material.dispose();
      geometry.dispose();
    },
  };
}
