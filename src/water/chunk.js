// Water chunks: finite blocks of water standing in dry air, a box or a ball with a fill level, topped by the ocean's own waves.
// After WebGpuWater's chunk mode (WaterChunkWall.shader, WaterChunkPrimitive.hlsl). The package draws a surface and a wall that meet;
// here each pixel follows its ray through one body: in (a wall or the top), up to three stretches of water, mirrored where the light
// cannot leave, and out to what stands behind. So a ball turns the view upside down and a side shows the underside of the top.
import * as THREE from 'three';
import {FFT_SAMPLE_GLSL} from './ocean/fft.js';
import {JERLOV} from './jerlov.js';
import {SHORE_GLSL} from './ocean/bed.js';
import {createPass, createTargetScope, QV} from './ocean/passes.js';
import {WATER_IOR} from './water-optics.js';
import {WIND_WAVE_GLSL} from './waves.js';

export const CHUNK_SHAPES = Object.freeze(['box', 'sphere']);
export const CHUNK_TOPS = Object.freeze(['own', 'sea']);
export const CHUNK_DEFAULTS = Object.freeze({
  shape: 'box',
  size: Object.freeze([4, 3, 4]),   // m along x, y, z
  position: Object.freeze([0, 3, 0]),   // m, the centre
  top: 'own',         // or 'sea': the ocean's surface where the block stands, surf and all, which the ocean draws itself
                      // (ocean.setBounds): the block then adds the water under it. fill is the level at rest.
  fill: .75,          // 0 empty .. 1 full
  waves: 1,           // height of the waves on top, times what their scale gives
  waveScale: 3,       // the sea is drawn this many times smaller, so that a few metres hold several waves
  waterType: 'Open ocean II',
  density: .6,        // times the water's own absorption
  bodyLight: .28,     // light the water sends back
  reflection: 1,
  godRays: .04,       // sunbeams the waves throw into it; 0: none. Only with the ocean's own top ('sea') and its caustics
  shaftLength: 4,     // m of water, from where the view enters it, the beams are looked for in: longer, they swing as the view turns
  godFalloff: .5,     // and how fast they fade along it, per m
  godSteps: 8,
  godRaysAbove: .3,   // share of them seen from above, through the surface
  godColor: '#fff7d9',
});
const TOP_TEXELS = 192;   // across the map of a top's heights
const BRIM = 1e6;   // m: where the top of a full chunk is put, out of the way

export function createWaterChunks({renderer, ocean, sky}) {
  if (!renderer || !ocean?.fft || !sky) throw Error('Water chunks need a renderer, an FFT ocean surface and its sky');
  const scene = new THREE.Scene(), box = new THREE.BoxGeometry(2, 2, 2), chunks = new Set(), size = new THREE.Vector2();
  const pass = createPass(renderer), scope = createTargetScope(renderer), eye = {value: new THREE.Vector2()};
  const frame = {
    tBehind: {value: null}, uEncoded: {value: true}, uViewProjection: {value: new THREE.Matrix4()}, uInverseViewProjection: {value: new THREE.Matrix4()},
    tChunkDepth: {value: ocean.depthTexture}, tChunkSea: {value: ocean.waterDistanceTexture}, uChunkViewport: {value: new THREE.Vector2()},
  };
  // WebAquarium's half-size beams, as in the pond (channel-passes.js): a quarter of the pixels to march.
  const beamScene = new THREE.Scene(), beamTarget = new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, depthBuffer: false});
  beamScene.background = new THREE.Color(0);
  frame.tChunkBeams = {value: beamTarget.texture};
  let behind = null;
  function drawBeams(camera) {
    if (![...chunks].some(chunk => chunk.beams.visible)) return;
    beamTarget.setSize(Math.max(1, size.x >> 1), Math.max(1, size.y >> 1));
    frame.uChunkViewport.value.set(beamTarget.width, beamTarget.height);
    scope(() => { renderer.setRenderTarget(beamTarget); renderer.render(beamScene, camera); });
    frame.uChunkViewport.value.copy(size);
  }
  // The picture so far, for what is seen through the water.
  function copyBehind() {
    const target = renderer.getRenderTarget();
    if (target) size.set(target.width, target.height); else renderer.getDrawingBufferSize(size);
    const type = target ? target.texture.type : THREE.UnsignedByteType;
    if (!behind || behind.image.width !== size.x || behind.image.height !== size.y || behind.type !== type) {
      behind?.dispose();
      behind = new THREE.FramebufferTexture(size.x, size.y);
      behind.type = type;
      behind.minFilter = behind.magFilter = THREE.LinearFilter;
      frame.tBehind.value = behind;
    }
    renderer.copyFramebufferToTexture(behind);
    frame.uEncoded.value = !target;   // the canvas holds display values, a target linear light
    frame.uChunkViewport.value.copy(size);
  }

  function add(options = {}) {
    const settings = {...CHUNK_DEFAULTS, ...options};
    const uniforms = {
      ...ocean.uniforms, ...ocean.caustics?.uniforms, ...frame, uChunkGodRays: {value: 0}, uShaftLength: {value: 0}, uGodFalloff: {value: 0}, uGodSteps: {value: 0}, uGodRaysAbove: {value: 0}, uGodColor: {value: new THREE.Color()},
      uToLocal: {value: new THREE.Matrix4()}, uHalf: {value: new THREE.Vector3()}, uCentre: {value: new THREE.Vector3()}, uBall: {value: false},
      tTop: {value: null}, uLevel: {value: 0}, uWaves: {value: 0}, uWaveScale: {value: 1},
      uChunkExtinction: {value: new THREE.Vector3()}, uChunkBody: {value: new THREE.Color()}, uChunkReflection: {value: 1}, uChunkAmbient: ocean.uniforms.uScatterAmbient,
    };
    const material = new THREE.ShaderMaterial({uniforms, defines: {...sky.defines, ...(ocean.caustics ? {CHUNK_GOD_RAYS: 1} : {})}, side: THREE.BackSide, depthTest: false, depthWrite: false, vertexShader: VERTEX, fragmentShader: fragment(sky, ocean.caustics)});
    const top = new THREE.WebGLRenderTarget(TOP_TEXELS, TOP_TEXELS, {type: THREE.HalfFloatType, depthBuffer: false});
    uniforms.tTop.value = top.texture;
    const topMaterial = new THREE.ShaderMaterial({uniforms: {...uniforms, uEye: eye}, defines: {...ocean.fft?.defines}, depthTest: false, depthWrite: false, vertexShader: QV, fragmentShader: TOP});
    const mesh = new THREE.Mesh(box, material);
    mesh.frustumCulled = true;
    scene.add(mesh);
    const beamMaterial = material.clone();
    beamMaterial.uniforms = uniforms;
    Object.assign(beamMaterial.defines, {CHUNK_SEA_TOP: 1, CHUNK_BEAM_PASS: 1});
    const beams = new THREE.Mesh(box, beamMaterial);
    beamScene.add(beams);
    const chunk = {
      mesh, beams, settings,
      apply(values = {}) {
        const next = {...settings, ...values};
        if (!CHUNK_SHAPES.includes(next.shape)) throw RangeError(`Water chunk shape is one of ${CHUNK_SHAPES.join(', ')}`);
        if (!CHUNK_TOPS.includes(next.top)) throw RangeError(`Water chunk top is one of ${CHUNK_TOPS.join(', ')}`);
        if (next.size.length !== 3 || !next.size.every(value => value > 0)) throw RangeError('Water chunk size is three lengths above 0');
        if (!(next.fill >= 0 && next.fill <= 1)) throw RangeError('Water chunk fill is 0..1');
        if (!(next.shaftLength > 0 && Number.isInteger(next.godSteps) && next.godSteps > 0)) throw RangeError('Water chunk beams need a length above 0 and whole steps');
        if (!Object.hasOwn(JERLOV, next.waterType)) throw RangeError(`Unknown water type: ${next.waterType}`);
        Object.assign(settings, next);
        const sea = settings.top === 'sea';
        for (const part of [material, topMaterial]) if (sea !== Boolean(part.defines.CHUNK_SEA_TOP)) {
          if (sea) part.defines.CHUNK_SEA_TOP = 1; else delete part.defines.CHUNK_SEA_TOP;
          part.needsUpdate = true;
        }
        const water = JERLOV[settings.waterType];
        mesh.position.fromArray(settings.position);
        mesh.scale.fromArray(settings.size).multiplyScalar(.5);
        uniforms.uHalf.value.copy(mesh.scale);
        uniforms.uCentre.value.copy(mesh.position);
        uniforms.uBall.value = settings.shape === 'sphere';
        uniforms.uLevel.value = mesh.position.y + (settings.fill * 2 - 1) * mesh.scale.y;
        // Full to the brim or empty, there is no free surface left to move.
        uniforms.uWaves.value = settings.fill < 1 ? settings.waves : 0;
        if (settings.fill === 1) uniforms.uLevel.value = BRIM;
        uniforms.uWaveScale.value = settings.waveScale;
        uniforms.uChunkExtinction.value.fromArray(water.extinction).multiplyScalar(settings.density);
        uniforms.uChunkBody.value.setRGB(...water.body, THREE.SRGBColorSpace).multiplyScalar(settings.bodyLight);
        uniforms.uChunkReflection.value = settings.reflection;
        uniforms.uChunkGodRays.value = settings.godRays;
        uniforms.uShaftLength.value = settings.shaftLength;
        uniforms.uGodFalloff.value = settings.godFalloff;
        uniforms.uGodRaysAbove.value = settings.godRaysAbove;
        uniforms.uGodSteps.value = settings.godSteps;
        uniforms.uGodColor.value.set(settings.godColor);
        mesh.visible = settings.fill > 0;
        beams.position.copy(mesh.position);
        beams.scale.copy(mesh.scale);
        beams.visible = mesh.visible && sea && Boolean(ocean.caustics) && settings.godRays > 0;
        return chunk;
      },
      drawTop() { if (mesh.visible && uniforms.uWaves.value > 0) pass.render(topMaterial, top); },
      dispose() { mesh.removeFromParent(); beams.removeFromParent(); material.dispose(); beamMaterial.dispose(); topMaterial.dispose(); top.dispose(); chunks.delete(chunk); },
    };
    chunk.apply();
    chunks.add(chunk);
    return chunk;
  }
  return {
    add,
    get chunks() { return [...chunks]; },
    // After the sea and its waterline are drawn, into the same target. The ocean's captures of this frame tell what stands in front.
    render(camera) {
      if (![...chunks].some(chunk => chunk.mesh.visible)) return;
      copyBehind();
      eye.value.set(camera.position.x, camera.position.z);
      scope(() => { for (const chunk of chunks) chunk.drawTop(); });
      frame.uViewProjection.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frame.uInverseViewProjection.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      for (const {mesh, beams} of chunks) mesh.renderOrder = beams.renderOrder = -mesh.position.distanceTo(camera.position);   // the far ones first
      drawBeams(camera);
      const {autoClear} = renderer;
      renderer.autoClear = false;
      try { renderer.render(scene, camera); } finally { renderer.autoClear = autoClear; }
    },
    dispose() {
      for (const chunk of [...chunks]) chunk.dispose();
      behind?.dispose();
      beamTarget.dispose();
      pass.dispose();
      box.dispose();
    },
  };
}

const VERTEX = /* glsl */`varying vec3 vWorld; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
// Heights of the top over the still level, once a frame: the block asks for them many times per pixel.
const TOP = /* glsl */`
 ${FFT_SAMPLE_GLSL}
 ${WIND_WAVE_GLSL}
 varying vec2 vUv; uniform vec3 uHalf, uCentre; uniform vec2 uEye; uniform float uWaves, uWaveScale;
 void main() {
  vec2 xz = uCentre.xz + (vUv * 2.0 - 1.0) * uHalf.xz;
  #ifdef CHUNK_SEA_TOP
  // The surface moves sideways too: look for the point of the still sea that now stands at xz.
  vec2 still = xz - oceanDisplacementFrom(xz, uEye, 1.0).xz;
  still = xz - oceanDisplacementFrom(still, uEye, 1.0).xz;
  float height = oceanDisplacementFrom(still, uEye, 1.0).y;
  #else
  // The sea far from any shore, drawn smaller.
  vec2 at = xz * uWaveScale, unused;
  float height = uWaves / uWaveScale * ((uOceanFftActive > .5 ? oceanFftDisplacementShore(at, at, shoreDataInert()).y : 0.0) + windWaveHeight(at, unused));
  #endif
  gl_FragColor = vec4(height, 0.0, 0.0, 1.0);
 }`;
const fragment = (sky, caustics) => /* glsl */`
 ${sky.glsl}
 #define IOR ${WATER_IOR}
 #define TOP_STEPS 10          // looking for the top along a ray that comes in through the air above it
 #define TOP_HALVINGS 5
 #define TOP_REFINES 3         // from inside: the still level first, then the wave there
 #define BOUNCES 3
 #define GRAZING_CALM 1.6
 #define NORMAL_REACH 0.12     // m over which the slope of the top is read
 #define BIAS 0.002            // m off a side before the next stretch
 #define FAR_VIEW 60.0         // m at which the view behind is looked up first
 #define MENISCUS 0.02         // m the water climbs its edge
 #define GROUND_STEPS 24       // looking for the ground along a stretch inside
 #define GROUND_HALVINGS 4
 #define GROUND_TINT vec3(.42, .36, .27)   // of ground no pixel of the picture shows
 #define GROUND_MATCH vec2(.6, 2.0)        // m between the ground hit and the one in the picture: the same, another
 varying vec3 vWorld;
 uniform sampler2D tBehind, tTop; uniform highp sampler2D tChunkDepth, tChunkSea;
 uniform bool uEncoded, uBall; uniform mat4 uViewProjection, uInverseViewProjection; uniform vec2 uChunkViewport;
 uniform vec3 uHalf, uCentre, uChunkExtinction, uChunkBody, uChunkAmbient;
 uniform float uLevel, uWaves, uWaveScale, uChunkReflection;
 // Height of the top at a world xz, from the map of this frame.
 float topAt(vec2 xz) { return uLevel + (uWaves > 0.0 ? texture2D(tTop, (xz - uCentre.xz) / uHalf.xz * .5 + .5).r : 0.0); }
 // Seen flat along it, ripples smaller than a pixel would break what it mirrors into scratches: they calm down there.
 vec3 topNormal(vec2 xz, vec3 way) {
  float here = topAt(xz), seen = clamp(abs(way.y) * GRAZING_CALM, .04, 1.0);
  vec2 slope = vec2(here - topAt(xz + vec2(NORMAL_REACH, 0.0)), here - topAt(xz + vec2(0.0, NORMAL_REACH))) / NORMAL_REACH * seen;
  return normalize(vec3(slope.x, 1.0, slope.y));
 }
 // Where a ray meets the block: x in, y out, in metres. x > y: it misses.
 vec2 meet(vec3 from, vec3 way) {
  vec3 o = (from - uCentre) / uHalf, d = way / uHalf;
  if (uBall) {
   float a = dot(d, d), b = dot(o, d), c = dot(o, o) - 1.0, k = b * b - a * c;
   if (k < 0.0) return vec2(1.0, -1.0);
   k = sqrt(k); return vec2(-b - k, -b + k) / a;
  }
  vec3 inverse = 1.0 / (abs(d) + vec3(1e-6)) * (step(vec3(0.0), d) * 2.0 - 1.0), a = (-1.0 - o) * inverse, b = (1.0 - o) * inverse, lo = min(a, b), hi = max(a, b);
  return vec2(max(lo.x, max(lo.y, lo.z)), min(hi.x, min(hi.y, hi.z)));
 }
 vec3 sideNormal(vec3 at) {
  vec3 p = (at - uCentre) / uHalf;
  if (uBall) return normalize(p / uHalf);
  vec3 a = abs(p);
  return a.x > a.y && a.x > a.z ? vec3(sign(p.x), 0.0, 0.0) : a.y > a.z ? vec3(0.0, sign(p.y), 0.0) : vec3(0.0, 0.0, sign(p.z));
 }
 float sceneAt(vec2 uv) { vec4 point = uInverseViewProjection * vec4(vec3(uv, texture2D(tChunkDepth, uv).r) * 2.0 - 1.0, 1.0); return distance(point.xyz / point.w, cameraPosition); }
 float distanceAt(vec2 uv) {
  float sea = texture2D(tChunkSea, uv).a, scene = sceneAt(uv);
  return sea > 0.0 ? min(sea, scene) : scene;
 }
 vec3 pictureAt(vec2 uv) { vec3 c = texture2D(tBehind, uv).rgb; return uEncoded ? sRGBTransferEOTF(vec4(c, 1.0)).rgb : c; }
 vec2 screenOf(vec3 p, out bool ahead) { vec4 clip = uViewProjection * vec4(p, 1.0); ahead = clip.w > 0.0; return clip.xy / max(clip.w, 1e-4) * .5 + .5; }
 // What a ray that leaves the block sees: the picture where it lands, w = how much that can be trusted (0 off the screen).
 vec4 viewBehind(vec3 from, vec3 way, float leaves) {
  bool ahead; vec2 uv = screenOf(from + way * FAR_VIEW, ahead);
  if (!ahead) return vec4(0.0);
  float reach = distanceAt(clamp(uv, .001, .999));
  uv = screenOf(from + way * clamp(reach - leaves, .1, 4000.0), ahead);
  if (!ahead) return vec4(0.0);
  vec2 edge = smoothstep(vec2(-.02), vec2(.06), uv) * (1.0 - smoothstep(vec2(.94), vec2(1.02), uv));
  uv = clamp(uv, .001, .999);
  return vec4(pictureAt(uv), edge.x * edge.y * step(leaves * .5, distanceAt(uv)));
 }
 #ifdef CHUNK_SEA_TOP
 ${SHORE_GLSL}
 uniform sampler2D tOceanScene;   // the scene without its sea
 #ifdef CHUNK_GOD_RAYS
 // WebGpuWater's pool god rays (GodRays.shader), as the kit's pond marches them (channel-material.js): along the water right behind the
 // surface, the light its waves focus there, shaded by what stands in its way. With the ocean's softening (LargeBodyGodRaysRaymarch.hlsl):
 // sharp under the waves and broader further down, but for the first metre, blurred so that the beams do not blink where they start.
 #define GOD_RAY_FROM 1.0         // the even light: only what the waves focus shows, the pond's .75 hazes over a long way
 #define GOD_RAY_PEAK 5.0
 #define GOD_RAY_DEPTH_SOFTEN .1  // mips per metre down
 #define GOD_RAY_CALM_DEPTH 1.0   // m
 #define GOD_RAY_CALM_MIP 1.0
 #ifndef CHUNK_BEAM_PASS
 uniform sampler2D tChunkBeams;
 // Four reads over 4 x 4 of its texels: together they take away the grain of the jitter.
 vec3 beamsAt(vec2 uv) {
  vec2 texel = 1.0 / vec2(textureSize(tChunkBeams, 0)), across = vec2(texel.x, -texel.y);
  return .25 * (texture2D(tChunkBeams, uv + texel).rgb + texture2D(tChunkBeams, uv - texel).rgb + texture2D(tChunkBeams, uv + across).rgb + texture2D(tChunkBeams, uv - across).rgb);
 }
 #endif
 ${caustics?.glsl ?? ''}
 uniform float uChunkGodRays, uGodRaysAbove, uShaftLength, uGodFalloff;
 uniform vec3 uGodColor;
 uniform int uGodSteps;
 vec3 godRaysAlong(vec3 begin, vec3 way, float reach) {
  float stride = min(reach, uShaftLength) / float(uGodSteps), jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  // What stands in the sun's way is asked once, halfway: over so short a stretch it hardly changes, and it costs more than all the steps.
  vec3 gathered = vec3(0.0), sunlit = oceanSunVisibility(begin + way * (stride * float(uGodSteps) * .5));
  for (int i = 0; i < uGodSteps; i++) {
   float t = (float(i) + jitter) * stride; vec3 p = begin + way * t;
   float depth = max(0.0, uLevel - p.y), blur = depth * GOD_RAY_DEPTH_SOFTEN + GOD_RAY_CALM_MIP * (1.0 - min(1.0, depth / GOD_RAY_CALM_DEPTH));
   float focus = clamp(causticRawLevel(p, blur) - GOD_RAY_FROM, 0.0, GOD_RAY_PEAK);
   gathered += focus * exp(-uGodFalloff * t - uChunkExtinction * (t + depth));
  }
  return uGodColor * uSunCol * sunlit * gathered * (stride * uChunkGodRays * uCausticOn);
 }
 #endif
 // How far along a stretch the sea's ground stands, in metres; under 0: nowhere.
 float groundAlong(vec3 begin, vec3 way, float reach) {
  float before = 0.0;
  for (int i = 1; i <= GROUND_STEPS; i++) {
   float after = reach * float(i) / float(GROUND_STEPS); vec3 p = begin + way * after;
   if (p.y < -bedDepthAt(p.xz)) {
    for (int k = 0; k < GROUND_HALVINGS; k++) { float t = .5 * (before + after); p = begin + way * t; if (p.y < -bedDepthAt(p.xz)) after = t; else before = t; }
    return after;
   }
   before = after;
  }
  return -1.0;
 }
 // The ground as the picture shows it where it does, plain where something hides it.
 vec3 groundSeen(vec3 at, vec3 light) {
  bool ahead; vec2 uv = screenOf(at, ahead), inUv = clamp(uv, .001, .999);
  vec4 point = uInverseViewProjection * vec4(vec3(inUv, texture2D(tChunkDepth, inUv).r) * 2.0 - 1.0, 1.0);
  float shown = ahead && uv == inUv ? 1.0 - smoothstep(GROUND_MATCH.x, GROUND_MATCH.y, distance(point.xyz / point.w, at)) : 0.0;
  vec3 c = mix(GROUND_TINT * light, texture2D(tOceanScene, inUv).rgb, shown);
  #ifdef TONE_MAPPING
  c = toneMapping(c);
  #endif
  return c;
 }
 #endif
 void main() {
  vec3 way = normalize(vWorld - cameraPosition), from = cameraPosition;
  vec2 uv = gl_FragCoord.xy / uChunkViewport, span = meet(from, way);
  float solid = distanceAt(uv), start = max(span.x, 0.0), end = min(span.y, solid);
  if (start >= end) discard;
  // In: under water already, through a side, or down through the top.
  vec3 at = from + way * start, n = -way;
  bool inside = span.x <= 0.0 && at.y < topAt(at.xz), throughTop = false;
  if (!inside) {
   if (at.y < topAt(at.xz)) n = sideNormal(at);
   else {
    #ifdef CHUNK_SEA_TOP
    // The ocean drew its own surface there, and what lies under it: only the beams are missing, along the bent view as in the pond.
    #ifdef CHUNK_GOD_RAYS
    float sea = texture2D(tChunkSea, uv).a, ground = min(span.y, sceneAt(uv));
    if (uChunkGodRays * uGodRaysAbove <= 0.0 || sea <= 0.0 || sea >= ground) discard;
    #ifdef CHUNK_BEAM_PASS
    at = from + way * sea; n = topNormal(at.xz, way);
    float clear = 1.0 - pow(1.0 - clamp(-dot(way, n), 0.0, 1.0), 5.0);
    gl_FragColor = vec4(godRaysAlong(at, refract(way, n, 1.0 / IOR), ground - sea) * (clear * uGodRaysAbove), 1.0);
    return;
    #else
    gl_FragColor = vec4(beamsAt(uv), 1.0);
    #include <tonemapping_fragment>
    gl_FragColor.rgb += pictureAt(uv);
    #include <colorspace_fragment>
    return;
    #endif
    #endif
    discard;
    #endif
    float before = start, after = -1.0;
    for (int i = 1; i <= TOP_STEPS; i++) { float t = mix(start, end, float(i) / float(TOP_STEPS)); vec3 p = from + way * t;
     if (p.y < topAt(p.xz)) { after = t; break; } before = t; }
    if (after < 0.0) discard;
    for (int i = 0; i < TOP_HALVINGS; i++) { float t = .5 * (before + after); vec3 p = from + way * t; if (p.y < topAt(p.xz)) after = t; else before = t; }
    start = after; at = from + way * start; n = topNormal(at.xz, way); throughTop = true;
   }
  }
  if (dot(n, way) > 0.0) n = -n;
  vec3 ray = inside ? way : refract(way, n, 1.0 / IOR), light = uChunkAmbient + uSunCol * .35;
  float fresnel = inside ? 0.0 : (.02 + .98 * pow(1.0 - clamp(-dot(way, n), 0.0, 1.0), 5.0)) * uChunkReflection;
  #ifdef CHUNK_BEAM_PASS
  // Seen from inside, the ocean's own underwater look has the beams.
  if (inside) discard;
  bool stands = solid < span.y;   // it shows where the straight view sees it, so its beams run that way too
  gl_FragColor = vec4(godRaysAlong(at, stands ? way : ray, stands ? solid - start : max(meet(at + ray * BIAS, ray).y, 0.0)) * (1.0 - fresnel), 1.0);
  return;
  #endif
  float path = 0.0; vec3 passed = vec3(1.0), seen; bool found = false;
  if (solid < span.y) {
   // Something stands in the water: it is where the straight ray sees it, a little displaced by the way in.
   path = solid - start; vec2 moved = clamp(uv + (inside ? vec2(0.0) : n.xz * .02 / max(1.0, start * .2)), .001, .999);
   float there = distanceAt(moved); seen = pictureAt(there > start && there < span.y ? moved : uv); found = true;
  }
  if (!found) {
   vec3 p = at; float travelled = start; bool out_ = false; vec3 leaving = ray;
   for (int i = 0; i < BOUNCES && !out_; i++) {
    vec3 begin = p + ray * BIAS;
    float side = max(meet(begin, ray).y, 0.0), length_ = side; bool top = false;
    if (ray.y > 1e-3 && uLevel < ${(BRIM / 2).toFixed(1)}) {
     float t = (uLevel - begin.y) / ray.y;
     for (int k = 0; k < TOP_REFINES; k++) t = (topAt(begin.xz + ray.xz * max(t, 0.0)) - begin.y) / ray.y;
     if (t < side) { length_ = max(t, 0.0); top = true; }
    }
    #ifdef CHUNK_SEA_TOP
    float ground = groundAlong(begin, ray, length_);
    if (ground >= 0.0) { path += ground; seen = groundSeen(begin + ray * ground, light); found = true; break; }
    #endif
    p = begin + ray * length_; path += length_; travelled += length_;
    vec3 outward = top ? topNormal(p.xz, ray) : sideNormal(p);
    vec3 beyond = refract(ray, -outward, IOR);
    if (dot(beyond, beyond) > 1e-4) { leaving = beyond; out_ = true; }
    else {
     ray = reflect(ray, -outward);
     // Back under the top: it was found by nearing it, so the point may stand a little over the wave.
     if (top) { ray.y = min(ray.y, -.01); p.y = min(p.y, topAt(p.xz)) - BIAS; }
    }
   }
   if (!found) {
    if (!out_) leaving = ray;   // still inside after the last stretch: let it go on as it was
    vec4 view = viewBehind(p, leaving, travelled);
    // Off the screen the sky stands in, and the water's own colour below the horizon.
    vec3 fallback = mix(uChunkBody * 2.0, vec3(.75, .82, .86) * uDaylight, smoothstep(-.1, .15, leaving.y));
    seen = mix(fallback, view.rgb, view.a);
   }
  }
  passed = exp(-uChunkExtinction * path);
  float phase = .5 + .5 * pow(clamp(dot(way, uSkySun), 0.0, 1.0), 4.0);
  vec3 glow = uChunkBody * (uChunkAmbient + uSunCol * phase) * (1.0 - passed) * (1.0 - fresnel);
  #if defined(CHUNK_SEA_TOP) && defined(CHUNK_GOD_RAYS) && !defined(CHUNK_BEAM_PASS)
  if (!inside && uChunkGodRays > 0.0) glow += beamsAt(uv);
  #endif
  if (!inside) {
   vec3 mirrored = reflect(way, n);
   glow += sky(mirrored, .18) * fresnel;
   glow += uSunCol * pow(max(dot(mirrored, uSkySun), 0.0), 400.0) * (throughTop ? 3.0 : 1.0) * uChunkReflection;
   // The rim where the water ends against the air: a thin bright line over a dark one.
   if (!throughTop && uLevel < ${(BRIM / 2).toFixed(1)}) { float under = topAt(at.xz) - at.y;
    float rim = 1.0 - smoothstep(0.0, MENISCUS, under);
    glow += light * .25 * rim; passed *= 1.0 - .4 * (smoothstep(MENISCUS * .5, MENISCUS, under) - smoothstep(MENISCUS, MENISCUS * 2.5, under)); }
  }
  gl_FragColor = vec4(glow, 1.0);
  #include <tonemapping_fragment>
  gl_FragColor.rgb += seen * passed * (1.0 - fresnel);
  #include <colorspace_fragment>
 }`;
