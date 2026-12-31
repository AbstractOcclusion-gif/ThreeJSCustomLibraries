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
// Smoothing (look.smoothing): the dither moves every frame and each frame is blended with the ones before, found where
// the clouds were seen last frame and held inside the range of this frame's 3 x 3 neighbourhood, so what moved leaves
// no ghost. The method and these numbers are the volumetric light's (lighting/volumetric.js `temporal`).
const DITHER_STEP = 5.588238,
  DITHER_FRAMES = 64; // pixels the dither moves each frame, and the frames after which it starts over
const CLAMP_EXPANSION = 0.5,
  CLAMP_MARGIN = 0.001; // share of the neighbourhood's range, and a floor, added around it
const REPROJECT_NEAR = 200; // m: where the cloud is taken to be along a ray that starts inside the layer
// How solid the cloud is at a density (0 clear air .. 1): the eye counts as inside a cloud, and a sample as cloud to
// thicken, from SOLID_FROM of the full density. Both shader stages use it.
const SOLID_CLOUD_GLSL = /* glsl */ `
   const float SOLID_FROM = .35;
   float solidCloud(float density) { return smoothstep(0.0, max(SOLID_FROM * uCloudDensity, .000001), density); }`;

// Which small pixels belong together, after Tailfin by Felix Yang (MIT licence, github.com/felixpy/tailfin, cloud-depth.ts and
// cloud-resolve-shader.ts): the closer the logarithms of their distances to the scene, the more they count for each other.
// Sky, and sea and ground seen through the whole layer, are all as far as the clouds go: only what stands up into the
// clouds, such as a ridge, makes an edge. Needs inverseProjection, cameraWorld, uCloudBottom and CLOUD_RANGE.
const DEPTH_RULE = {
  under: 360, // m below the cloud base, from which on a surface seen from above counts as sky
  rough: 1.2e-6, // m that this height rises, times the distance and the way down: so roughly depth tells the height of the far sea
  closeness: 4.6, // how fast a neighbour loses its say, per doubling of the distance
  apart: [0.3, 1.3], // doublings, between which a neighbour stops being part of the range that holds the old frames
  least: 0.05, // of that part, under which it is left out
  edge: 0.05, // doublings that make no edge yet
  through: [0.05, 0.35], // share of the scene that shows through the clouds, over which its edges come to count. Cloud that hides
  // a mountain must not be cut along it (not in Tailfin)
};
const EARTH_BEND = 1 / (2 * 6371000); // per metre: how far the round sea falls away, over the distance squared
export const CLOUD_DEPTH_GLSL = /* glsl */ `
   float cloudLogDistance(highp sampler2D sceneDepth, vec2 uv) {
    const float infinityDepth = .9999999;   // as in cumulus-march.js
    float depth = textureLod(sceneDepth, uv, 0.0).r;
    vec4 view = inverseProjection * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec3 way = mat3(cameraWorld) * (view.xyz / view.w);
    float height = cameraWorld[3].y + way.y + dot(way.xz, way.xz) * ${EARTH_BEND.toExponential(4)};
    float away = length(way);
    bool open = depth >= infinityDepth || (way.y < 0.0 && height < uCloudBottom - ${DEPTH_RULE.under.toFixed(1)} - away * way.y * ${DEPTH_RULE.rough.toExponential(2)});
    return log2((open ? CLOUD_RANGE : min(away, CLOUD_RANGE)) + 1.0);
   }
   float cloudCloseness(float here, float beside) { return exp(-${DEPTH_RULE.closeness.toFixed(2)} * abs(here - beside)); }`;

// Over open sky the clouds fill the picture, and their small pixels show as squares. A bell curve over 4 x 4 of them, in four
// readings between their centres. Across an edge of the land only the small pixels on this pixel's side of it count.
// Needs cloudLayerAt's uniforms, cameraWorld and uCloudBottom.
const CLOUD_SMOOTH_GLSL = /* glsl */ `
uniform bool cloudLayerSmooth;      // a layer that goes on past the near march (cumulus.settleFar), with its depths
uniform highp sampler2D cloudDepths;
uniform float cloudLayerRange;      // m, to which the clouds are followed
#define CLOUD_RANGE cloudLayerRange
const float CLOUD_SIDE_FLOOR = .0001;   // weight left to every small pixel, so they never all drop out
${CLOUD_DEPTH_GLSL}
vec4 smoothAt(sampler2D layer,vec2 size,vec2 cell,vec2 f){
   vec2 g=1.-f,w0=g*g*g/6.,w1=2./3.-f*f*(2.-f)*.5,w3=f*f*f/6.,w2=1.-w0-w1-w3,low=w0+w1,high=w2+w3;
   vec2 a=(cell-.5+w1/low)/size,b=(cell+1.5+w3/high)/size;
   return low.y*(low.x*textureLod(layer,a,0.)+high.x*textureLod(layer,vec2(b.x,a.y),0.))+
     high.y*(low.x*textureLod(layer,vec2(a.x,b.y),0.)+high.x*textureLod(layer,b,0.));
}
vec4 smoothBeside(sampler2D layer,vec2 uv,vec2 size,vec2 cell,vec2 f){
   vec2 g=1.-f;
   vec4 wx=vec4(g.x*g.x*g.x/6.,2./3.-f.x*f.x*(2.-f.x)*.5,2./3.-g.x*g.x*(2.-g.x)*.5,f.x*f.x*f.x/6.);
   vec4 wy=vec4(g.y*g.y*g.y/6.,2./3.-f.y*f.y*(2.-f.y)*.5,2./3.-g.y*g.y*(2.-g.y)*.5,f.y*f.y*f.y/6.);
   float here=cloudLogDistance(sceneDepth,uv),counts=textureLod(cloudDepths,uv,0.).g,total=0.;
   vec4 sum=vec4(0.);
   for(int j=0;j<4;j++)for(int i=0;i<4;i++){
     ivec2 at=ivec2(clamp(cell+vec2(i,j)-1.,vec2(0.),size-1.));
     float weight=wx[i]*wy[j]*cloudCloseness(0.,counts*(here-texelFetch(cloudDepths,at,0).r))+CLOUD_SIDE_FLOOR;
     sum+=texelFetch(layer,at,0)*weight;
     total+=weight;
   }
   return sum/total;
}`;

// For the pass that lays the layer over the scene. That pass declares sceneDepth, inverseProjection, cameraWorld and uCloudBottom.
export const CLOUD_LAYER_GLSL = /* glsl */ `
uniform sampler2D cloudLayer;   // rgb: cloud light, a: what the clouds let through; 0 only where cloud close to the eye hides all behind it
uniform vec2 cloudLayerSize;    // its size in pixels
uniform bool hasCloudLayer;
const float CLOUD_EDGE_SHARPNESS = 30.0;   // how fast a layer pixel that saw another distance loses its say (per relative difference)
const float CLOUD_EDGE_FLOOR = .0001;      // weight left to every layer pixel, so the four never all drop out
#ifdef CLOUD_LAYER_SMOOTH   // only for such a layer: a tablet pays for long shaders even where it skips them
${CLOUD_SMOOTH_GLSL}
#endif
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
 #ifdef CLOUD_LAYER_SMOOTH
 if (cloudLayerSmooth) return textureLod(cloudDepths, uv, 0.0).g > 0.0 ? smoothBeside(cloudLayer, uv, cloudLayerSize, cell, f) : smoothAt(cloudLayer, cloudLayerSize, cell, f);
 #endif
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

const CAMERA_CUT = 400; // metres between frames: a jump, not a flight
// Way of the camera in a frame against the distance of a cloud: from the first on it keeps less of the frames before, from
// the second on about half as many. Close by and fast they show another side of it and smear, but without them a jet sees
// the grain of single frames.
const PASSING = {from: 0.003, to: 0.02, let: 0.45};
const CACHED_CLAMP = {expansion: 0.18, margin: 0.0008};
// cumulus.settleFar = [from, to] in metres: clouds in between go over to a steadier blend. A distant step is longer than
// a cloud, so each frame meets others of them, while the way of the camera hardly moves them on the screen.
const SETTLE = {near: 0.35, far: 0.55, kept: 0.94, expansion: 0.6}; // share of the 3 x 3 mean, near and far; then for the far ones

// cloudUniforms, lightUniforms: the sky's (DynamicSky.cloudUniforms / .lightUniforms). skyUniforms: the capture without
// the cloud layer and its fade ({tDynamicSky, tDynamicSkyPrev, uDynamicSkyBlend, uEnvI}): the sky's light on the clouds.
export function createCloudFlight({cloudUniforms, lightUniforms, skyUniforms, sunDirection, cumulus}) {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, depthBuffer: false, count: cumulus ? 2 : 1,
  });
  if (cumulus) target.textures[1].format = THREE.RedFormat;
  const lastEye = new THREE.Vector3(), eye = new THREE.Vector3(), lastWind = new THREE.Vector2();
  let revision = -1;
  const uniforms = {
    ...cloudUniforms,
    ...lightUniforms,
    ...cumulus?.uniforms,
    tDynamicSky: skyUniforms.tDynamicSky,
    tDynamicSkyPrev: skyUniforms.tDynamicSkyPrev,
    uDynamicSkyBlend: skyUniforms.uDynamicSkyBlend,
    uEnvI: skyUniforms.uEnvI,
    sceneDepth: {value: null},
    inverseProjection: {value: new THREE.Matrix4()},
    cameraWorld: {value: new THREE.Matrix4()},
    sunDirection: {value: sunDirection},
    flightSteps: {value: CLOUD_FLIGHT_QUALITY.low.steps},
    ditherShift: {value: 0},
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
    vertexShader: cumulus
      ? 'varying vec2 screenUV; void main(){screenUV=uv; gl_Position=vec4(position.xy,0.,1.);}'
      : /* glsl */ `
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
    fragmentShader: cumulus?.fragmentShader ?? /* glsl */ `
   varying vec2 screenUV;
   varying vec3 skyAmbient;
   varying float inCloud;
   uniform highp sampler2D sceneDepth;
   uniform mat4 inverseProjection, cameraWorld;
   uniform vec3 sunDirection;
   uniform float uEnvI, flightSteps;
   uniform float ditherShift;        // pixels the dither is moved by this frame (0 without smoothing)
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
    float dither = stepDither(floor(gl_FragCoord.xy) + ditherShift);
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
  // Smoothing: two targets in turn, this frame's blend and the last one; made on first use.
  const history = {targets: null, latest: 0, valid: false, frame: 0, viewProjection: new THREE.Matrix4()};
  const blendUniforms = {
    layerNow: {value: target.texture},
    hitNow: {value: target.textures[1]},
    sceneDepth: uniforms.sceneDepth,
    motion: {value: new THREE.Vector3()},
    moved: {value: 0},
    layerBefore: {value: null},
    layerSize: {value: layerSize},
    inverseProjection: uniforms.inverseProjection,
    cameraWorld: uniforms.cameraWorld,
    viewProjectionBefore: {value: history.viewProjection},
    uCloudBottom: uniforms.uCloudBottom,
    uCloudThickness: uniforms.uCloudThickness,
    kept: {value: 0},
  };
  const blend = new THREE.ShaderMaterial({
    uniforms: blendUniforms,
    defines: cumulus
      ? {
          CACHED_CLOUDS: 1,
          CLOUD_RANGE: cumulus.maxDistance.toFixed(1),
          ...(cumulus.settleFar && {SETTLE_FAR: cumulus.settleFar.map((m) => m.toFixed(1)).join(',')}),
        }
      : {},
    depthTest: false,
    depthWrite: false,
    vertexShader: `varying vec2 screenUV;
   void main() { screenUV = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
   varying vec2 screenUV;
   uniform sampler2D layerNow, layerBefore;
   #ifdef CACHED_CLOUDS
   uniform highp sampler2D hitNow, sceneDepth;
   layout(location = 1) out vec4 depths; // cloudLogDistance, and how much the edges of the scene count here, 0 to 1
   uniform vec3 motion;
   uniform float moved; // m, the way of the camera since the last frame
   #endif
   uniform vec2 layerSize;
   uniform mat4 inverseProjection, cameraWorld, viewProjectionBefore;
   uniform float uCloudBottom, uCloudThickness;
   uniform float kept;   // share of the frames before that is kept (0 on the first frame)
   const float LEVEL_RAY = .0001;   // view direction y under which a ray never leaves its height
   #ifdef CACHED_CLOUDS
   ${CLOUD_DEPTH_GLSL}
   #endif
   void main() {
    vec4 now = texture2D(layerNow, screenUV), low = now, high = now, mean = vec4(0.0);
    float total = 0.0;
    #ifdef CACHED_CLOUDS
    float here = cloudLogDistance(sceneDepth, screenUV), across = 0.0;
    vec2 approach = vec2(0.0);   // 1 / distance of the clouds, and the weight of it
    #endif
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
     vec2 at = screenUV + vec2(float(x), float(y)) / layerSize;
     vec4 beside = texture2D(layerNow, at);
     float share = float((2 - abs(x)) * (2 - abs(y)));
     #ifdef CACHED_CLOUDS
     float shows = smoothstep(${DEPTH_RULE.through.map((a) => a.toFixed(2)).join(', ')}, max(now.a, beside.a));
     float there = mix(here, cloudLogDistance(sceneDepth, at), shows);
     share *= cloudCloseness(here, there);
     bool together = smoothstep(${DEPTH_RULE.apart.map((d) => d.toFixed(2)).join(', ')}, abs(here - there)) < ${(1 - DEPTH_RULE.least).toFixed(2)};
     across = max(across, abs(here - there));
     approach += vec2(1.0 / max(texture2D(hitNow, at).r, .00001), 1.0) * share * (1.0 - beside.a);
     #else
     const bool together = true;
     #endif
     if (together) { low = min(low, beside); high = max(high, beside); }
     mean += beside * share;
     total += share;
    }
    mean /= total;
    #ifdef CACHED_CLOUDS
    depths = vec4(here, clamp(across - ${DEPTH_RULE.edge.toFixed(2)}, 0.0, 1.0), 0.0, 1.0);
    #endif
    // Where this pixel's cloud was last frame: the point where its ray enters the layer, or a little way out along
    // a ray that starts inside it.
    vec4 view = inverseProjection * vec4(screenUV * 2.0 - 1.0, 1.0, 1.0);
    vec3 direction = normalize(mat3(cameraWorld) * (view.xyz / view.w));
    vec3 origin = cameraWorld[3].xyz;
    #ifdef CACHED_CLOUDS
    // A gap has no distance of its own. Beside a cloud it moves with that cloud: taken for the far sky, it kept the frames
    // before for long, and at speed the holes stayed filled with what had already gone by. Each neighbour counts by its
    // opacity, as in Tailfin: the wisps in front of a cloud no longer take its steady blend away. What is averaged is the
    // way over the screen, which goes with 1 / distance.
    float distanceNow = CLOUD_RANGE * (approach.x > 0.0 ? approach.y / approach.x : 1.0);
    float settled = 0.0;
    #ifdef SETTLE_FAR
    settled = smoothstep(SETTLE_FAR, distanceNow);
    now = mix(now, mean, mix(${SETTLE.near.toFixed(2)}, ${SETTLE.far.toFixed(2)}, settled));
    #endif
    vec4 before = viewProjectionBefore * vec4(origin + direction * max(18., distanceNow) - motion, 1.);
    #else
    float enter = 0.0;
    if (abs(direction.y) > LEVEL_RAY) enter = max(0.0, min(uCloudBottom - origin.y, uCloudBottom + uCloudThickness - origin.y) / direction.y);
    vec4 before = viewProjectionBefore * vec4(origin + direction * max(enter, ${REPROJECT_NEAR.toFixed(1)}), 1.0);
    #endif
    vec2 beforeUV = before.xy / before.w * .5 + .5;
    if (kept <= 0.0 || before.w <= 0.0 || any(lessThan(beforeUV, vec2(0.0))) || any(greaterThan(beforeUV, vec2(1.0)))) { gl_FragColor = now; return; }
    #ifndef CACHED_CLOUDS
    const float settled = 0.0, passing = 0.0;
    #else
    float passing = ${PASSING.let.toFixed(2)} * smoothstep(${PASSING.from.toFixed(4)}, ${PASSING.to.toFixed(4)}, moved / max(18., distanceNow));
    #endif
    vec4 margin = (high - low) * mix(${(cumulus ? CACHED_CLAMP.expansion : CLAMP_EXPANSION).toFixed(3)}, ${SETTLE.expansion.toFixed(2)}, settled) + ${(cumulus ? CACHED_CLAMP.margin : CLAMP_MARGIN).toFixed(4)};
    gl_FragColor = mix(now, clamp(texture2D(layerBefore, beforeUV), low - margin, high + margin), mix(kept, max(kept, ${SETTLE.kept.toFixed(2)}), settled) * (1.0 - passing));
   }`,
  });
  let output = target.texture,
    depths = null;
  return {
    // The layer to lay over the scene: this frame's march, or its blend with the frames before. Read it after draw().
    get texture() {
      return output;
    },
    // For a smoothed cumulus layer: cloudLogDistance of each pixel, and over 0 beside an edge. Else null.
    get depths() {
      return depths;
    },
    // m, for a layer that goes on past the near march: the overlay then stretches it smoothly. Else 0.
    smoothRange: cumulus?.settleFar ? cumulus.maxDistance : 0,
    // Normalised hit distance, valid until the next draw.
    hit: cumulus ? target.textures[1] : null,
    size: layerSize,
    // Draws the layer for a camera, up to the scene depth it is handed. Leaves its own target bound: the caller, who
    // draws next, restores the renderer. look: {quality (CLOUD_FLIGHT_QUALITY), sunAbove (the sun above the layer over
    // the weather's sunlight at the ground), insideVisibility (m an eye inside a cloud sees), insideExtinction (the
    // same per metre, by the host's fog convention), insideSunlight (share of the sun's cloud light diffused there),
    // smoothing (share of the frames before kept, 0 = none)}.
    draw(renderer, camera, depth, look) {
      const tier = cumulus?.budget.tier ?? CLOUD_FLIGHT_QUALITY[look.quality];
      if (cumulus) {
        const wind = cloudUniforms.uCloudOffset.value;
        eye.setFromMatrixPosition(camera.matrixWorld);
        blendUniforms.motion.value.set(wind.x - lastWind.x, 0, wind.y - lastWind.y);
        if (eye.distanceToSquared(lastEye) > CAMERA_CUT ** 2 || revision !== cumulus.revision) history.valid = false;
        revision = cumulus.revision;
        blendUniforms.moved.value = eye.distanceTo(lastEye);
        lastEye.copy(eye);
        lastWind.copy(wind);
      }
      if (!tier) throw Error('Unknown cloud quality: ' + look.quality);
      const eyeHeight = (camera.matrixWorld.elements[13] - uniforms.uCloudBottom.value) / uniforms.uCloudThickness.value;
      uniforms.sunGain.value = THREE.MathUtils.lerp(1, look.sunAbove, THREE.MathUtils.clamp(eyeHeight, 0, 1));
      uniforms.insideExtinction.value = look.insideExtinction;
      uniforms.insideReach.value = look.insideVisibility * INSIDE_REACH;
      uniforms.insideSunlight.value = look.insideSunlight;
      renderer.getDrawingBufferSize(size);
      const width = Math.max(1, Math.round(size.x * tier.share)),
        height = Math.max(1, Math.round(size.y * tier.share));
      if (width !== layerSize.x || height !== layerSize.y) history.valid = false;
      layerSize.set(width, height);
      cumulus?.size.copy(layerSize);
      target.setSize(width, height);
      const smoothing = look.smoothing;
      if (smoothing > 0) {
        history.targets ??= [0, 1].map(
          () => new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, depthBuffer: false, count: cumulus ? 2 : 1}),
        );
        for (const kept of history.targets) kept.setSize(width, height);
      } else history.valid = false;
      history.frame++;
      uniforms.ditherShift.value = smoothing > 0 ? DITHER_STEP * (history.frame % DITHER_FRAMES) : 0;
      uniforms.flightSteps.value = tier.steps;
      uniforms.sceneDepth.value = depth;
      uniforms.cameraWorld.value.copy(camera.matrixWorld);
      uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse);
      quad.material = material;
      renderer.setRenderTarget(target);
      renderer.render(scene, screenCamera);
      output = target.texture;
      depths = null;
      if (smoothing > 0) {
        const write = 1 - history.latest;
        blendUniforms.layerBefore.value = history.targets[history.latest].texture;
        blendUniforms.kept.value = history.valid ? smoothing : 0;
        quad.material = blend;
        renderer.setRenderTarget(history.targets[write]);
        renderer.render(scene, screenCamera);
        history.latest = write;
        history.valid = true;
        output = history.targets[write].texture;
        depths = history.targets[write].textures[1] ?? null;
      }
      history.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    },
    dispose() {
      target.dispose();
      for (const kept of history.targets ?? []) kept.dispose();
      material.dispose();
      blend.dispose();
      geometry.dispose();
    },
  };
}
