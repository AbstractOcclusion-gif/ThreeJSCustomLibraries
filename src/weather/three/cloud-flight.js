import * as THREE from 'three';
import {CLOUD_GLSL, CLOUD_LIGHT_GLSL} from './cloud-density.js';

// Fly-through clouds. The sky capture (dynamic-sky.js) paints the cloud layer on the dome, which only holds from under
// it. This pass marches the same density field with the same light along every view ray, up to what the scene put in
// front, so the camera can climb to the layer, cross it and look down on it. It runs at a share of the screen and keeps
// premultiplied light with the matching transmittance; sun-scattering.js lays that over the scene (CLOUD_LAYER_GLSL).

// Per sky quality (settings.quality): share of the screen the march runs at, each way, and samples per ray.
export const CLOUD_FLIGHT_QUALITY = Object.freeze({
  mobile: {share: 0.25, steps: 24},
  low: {share: 0.5, steps: 32},
  medium: {share: 0.5, steps: 48},
  high: {share: 0.5, steps: 72},
});
const MAX_STEPS = Math.max(...Object.values(CLOUD_FLIGHT_QUALITY).map(q => q.steps));

// For the pass that lays the layer over the scene. That pass declares sceneDepth and inverseProjection.
export const CLOUD_LAYER_GLSL = /* glsl */ `
uniform sampler2D cloudLayer;   // rgb: cloud light, a: what the clouds let through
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
// The same for the pixel being drawn. Each layer pixel marched up to the depth at its own centre, so along a
// silhouette (a ridge against cloud) the four around a screen pixel disagree: those that saw this pixel's distance count.
vec3 underCloudsAt(vec3 color, vec2 uv, float depth) {
 if (!hasCloudLayer) return color;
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
 clouds /= total;
 return color * clouds.a + clouds.rgb;
}`;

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
  };
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: /* glsl */ `
   varying vec2 screenUV;
   varying vec3 skyAmbient;
   uniform samplerCube tDynamicSky, tDynamicSkyPrev;
   uniform float uDynamicSkyBlend, uCloudAmbient;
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
   void main() { screenUV = uv; skyAmbient = skyLight() * uCloudAmbient; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
   varying vec2 screenUV;
   varying vec3 skyAmbient;
   uniform highp sampler2D sceneDepth;
   uniform mat4 inverseProjection, cameraWorld;
   uniform vec3 sunDirection;
   uniform float uEnvI, flightSteps;
   const int MAX_STEPS = ${MAX_STEPS};
   const int SUN_SHARE = 2;         // lit samples in a row that share one march toward the sun: its depth changes slowly along a view ray
   const float LEVEL_RAY = .0001;   // view direction y under which a ray never leaves its height
   ${CLOUD_GLSL}
   ${CLOUD_LIGHT_GLSL}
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
    float cirrusShadow = 1.0 - cirrusOpacityAt(mid.xz + sunDirection.xz * max(0.0, (uCirrusAltitude - mid.y) / max(sunDirection.y, .005)));
    // Steps lengthen with the distance from the eye (even in its square root): the cloud around the camera keeps its
    // detail, the far one costs few samples.
    float nearRoot = sqrt(start), rootSpan = sqrt(end) - nearRoot;
    float dither = stepDither(floor(gl_FragCoord.xy));
    float transmittance = 1.0, sunDepth = 0.0;
    int lit = 0;
    vec3 light = vec3(0.0);
    for (int i = 0; i < MAX_STEPS; i++) {
     if (float(i) >= flightSteps || transmittance < CLOUD_MIN_TRANSMITTANCE) break;
     float from = nearRoot + rootSpan * float(i) / flightSteps, to = nearRoot + rootSpan * float(i + 1) / flightSteps;
     from *= from; to *= to;
     float stepLength = to - from, travelled = from + dither * stepLength;
     vec3 p = origin + direction * travelled;
     float density = cloudDensityAt(p) * (1.0 - smoothstep(CLOUD_FADE_RANGE.x, CLOUD_FADE_RANGE.y, travelled));
     if (density <= 0.0) continue;
     float through = exp(-density * stepLength);
     // The march toward the sun is most of what a lit sample costs.
     if (lit % SUN_SHARE == 0) sunDepth = cloudSunOpticalDepth(p, sunDirection);
     lit++;
     light += transmittance * (1.0 - through) * cloudSampleLight(p, density, sunDepth, mu, phases, skyAmbient, cirrusShadow);
     transmittance *= through;
    }
    gl_FragColor = vec4(light * uEnvI, transmittance);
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
    // draws next, restores the renderer.
    draw(renderer, camera, depth, quality) {
      const tier = CLOUD_FLIGHT_QUALITY[quality];
      if (!tier) throw Error('Unknown cloud quality: ' + quality);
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
