// Spray off breaking shore waves. Stateless: each instance is a fixed emitter in the surf zone, and its vertex shader asks the
// surface which crest passed last. A breaking one throws a puff forward and up, slowed by drag, so the spray follows the drawn
// crests with no simulation. After the breaker spray of Ultra-Water (https://github.com/Humpalumps/Ultra-Water, MIT).
import {glslFloat, BILLOW_GLSL} from '../billow-glsl.js';
import {seededRandom} from '../../core/hash.js';

export const SURF_SPRAY_DEFAULTS = Object.freeze({amount: 1, size: 1, distance: 120, pace: 1});
// Off the waves of an ocean with `storm`: with open, and a count of about 14000.
export const STORM_SPRAY = Object.freeze({amount: 1, size: 2.6, distance: 560, pace: 2.6});
const RENDER_ORDER = 11, SEED = 11;
const EMIT_DEPTH = Object.freeze({min: 0.3, max: 3.2});   // m of still water where shore waves break
// Seconds, metres and m/s; [base, random gain] pairs.
const PUFF = Object.freeze({
  stagger: 0.3, life: [0.6, 1.1], drag: 1.7, gravity: 9.81, scatter: 1.6, forward: [0.25, 0.45], up: [1.5, 3.2],
  size: [0.16, 0.8], sizeSpread: [0.6, 0.8], fullHeight: 0.6, minHeight: [0.2, 0.5], nearFade: [2.5, 8],
});
// Off a fixed rock: a crest of any kind that hits its seaward face goes up, not forward.
const BURST = Object.freeze({perMetre: 110, height: [0.1, 0.45], up: 1.7, back: 0.12, spread: 3.2, life: 1.2, stagger: 2.2, size: 0.62, depth: 0.3, arc: 1.3});
const f = glslFloat;

// surface: {uniforms, glsl} of an ocean with a shore (ocean.shoreBinding after setShore). depth: createParticleDepthBinding.
// lighting: {uSunCol, uFxAmbient} uniforms. rocks: ocean.rocks after setRocks, for the bursts off them. bounds: as
// ocean.setBounds, when only a block of the sea is drawn. open: no baked shore, the emitters stay round the camera instead.
// settings.pace: how many times slower a puff lives, for waves of a storm.
export function createSurfSpray({THREE, scene, surface, depth, lighting, count = 20000, rocks = [], bounds, open = false, settings = {}}) {
  const shore = surface?.uniforms.tShore?.value?.image;
  if (!THREE || !scene || !depth || !lighting) throw Error('Surf spray needs Three.js, a target scene, depth and lighting uniforms');
  if (!shore && !open) throw Error('Surf spray needs a baked shore: call setShore on the ocean first');
  const s = {...SURF_SPRAY_DEFAULTS, ...settings};
  const emitters = open ? scatterEmitters(count) : placeEmitters(shore, surface.uniforms.uShoreCenter.value, surface.uniforms.uShoreHalf.value, count, rocks, bounds);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('aEmit', new THREE.InstancedBufferAttribute(emitters, 4));
  geometry.instanceCount = emitters.length / 4;
  const uniforms = {...surface.uniforms, ...depth.uniforms, uSunCol: lighting.uSunCol, uFxAmbient: lighting.uFxAmbient,
    uSpray: {value: new THREE.Vector4()}};
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, depthTest: false,
    vertexShader: /* glsl */ `attribute vec4 aEmit; uniform vec4 uSpray; varying vec2 vUv; varying float vAlpha, vPhase; varying vec3 vWorldFx;
    ${surface.glsl}
    void main() {
      vUv = position.xy * .5 + .5; vAlpha = 0.0; vPhase = 0.0; vWorldFx = vec3(0.0);
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);   // idle emitters fall outside the clip volume
      vec2 at = ${open ? 'cameraPosition.xz + (fract(aEmit.xy - cameraPosition.xz / (2.0 * uSpray.z)) - .5) * 2.0 * uSpray.z' : 'aEmit.xy'};
      float range = distance(at, cameraPosition.xz);
      if (range > uSpray.z) return;
      ShoreData shore = shoreSample(at);
      float r1 = aEmit.z, r2 = fract(aEmit.w), burst = step(1.0, aEmit.w);   // placeEmitters marks those on a rock with 1 +
      float life = (${f(PUFF.life[0])} + ${f(PUFF.life[1])} * r2) * mix(1.0, ${f(BURST.life)}, burst), wait = r1 * ${f(PUFF.stagger)} * mix(1.0, ${f(BURST.stagger)}, burst);
      ${open ? '' : `// Most puffs of a crest are long gone: its age says so before the wave is worked out.
      float crestAge = fract(surfFrontPhase(surfWarpDistance(max(shore.sdfDist, 0.0)), uSurfBeatTime) - 0.5) * max(uSurfPeriod, SURF_MIN_PERIOD) / uSpray.w - wait;
      if (crestAge < 0.0 || crestAge > life) return;`}
      SurfCrest crest = surfLastCrestAt(at, shore);
      float strength = mix(crest.strength * smoothstep(${f(PUFF.minHeight[0])}, ${f(PUFF.minHeight[1])}, crest.height),
        smoothstep(${f(BURST.height[0])}, ${f(BURST.height[1])}, crest.height), burst);
      float age = crest.age / uSpray.w - wait;
      if (strength <= .01 || age < 0.0 || age > life) return;
      float vigour = sqrt(crest.height / ${f(PUFF.fullHeight)}), carried = (1.0 - exp(-${f(PUFF.drag)} * age)) / ${f(PUFF.drag)};
      vec2 along = vec2(-shore.toShore.y, shore.toShore.x) * (fract(r1 * 31.7) - .5) * mix(${f(PUFF.scatter)}, ${f(BURST.spread)} * carried, burst);
      vec2 xz = at + along + shore.toShore * crest.speed * mix(${f(PUFF.forward[0])} + ${f(PUFF.forward[1])} * fract(r2 * 17.3), -${f(BURST.back)}, burst) * carried;
      float up = (${f(PUFF.up[0])} + ${f(PUFF.up[1])} * fract(r1 * 7.9)) * vigour * mix(1.0, ${f(BURST.up)}, burst), fall = ${f(PUFF.gravity / PUFF.drag)};
      float y = crest.height + (up + fall) * carried - fall * age;
      if (y < 0.0) return;
      float t = age / life, size = (${f(PUFF.size[0])} + ${f(PUFF.size[1])} * t) * (${f(PUFF.sizeSpread[0])} + ${f(PUFF.sizeSpread[1])} * fract(r2 * 5.3)) * uSpray.y * vigour * mix(1.0, ${f(BURST.size)}, burst);
      vec3 centre = vec3(xz.x, y, xz.y);
      vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), top = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
      vWorldFx = centre + (right * position.x + top * position.y) * size;
      vPhase = r1 * 24.0 + t;
      vAlpha = strength * uSpray.x * smoothstep(0.0, .12, t) * (1.0 - t) * (1.0 - smoothstep(.7 * uSpray.z, uSpray.z, range))
        * smoothstep(${f(PUFF.nearFade[0])}, ${f(PUFF.nearFade[1])}, distance(centre, cameraPosition));
      gl_Position = projectionMatrix * viewMatrix * vec4(vWorldFx, 1.0);
    }`,
    fragmentShader: /* glsl */ `uniform vec3 uSunCol, uFxAmbient; varying vec2 vUv; varying float vAlpha, vPhase; varying vec3 vWorldFx;
    ${depth.glsl}
    ${BILLOW_GLSL}
    void main() {
      vec2 uv = vUv; float r = length(uv * 2.0 - 1.0);
      if (vAlpha <= .002 || r >= 1.0 || fxHidden(vWorldFx)) discard;
      float density = particleBillow(uv, vPhase), alpha = vAlpha * (1.0 - r * r) * smoothstep(.75, 1.15, density) * fxNearFade(vWorldFx);
      if (alpha < .004) discard;
      gl_FragColor = vec4(fxFog(uFxAmbient + uSunCol * .5, vWorldFx), min(alpha, 1.0));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false; mesh.renderOrder = RENDER_ORDER;
  scene.add(mesh);
  function apply(values = {}) {
    Object.assign(s, values);
    uniforms.uSpray.value.set(s.amount, s.size, s.distance, s.pace);
    mesh.visible = s.amount > 0 && geometry.instanceCount > 0;
  }
  apply();
  return {mesh, settings: s, apply, get count() { return geometry.instanceCount; },
    dispose() { mesh.removeFromParent(); geometry.dispose(); material.dispose(); }};
}

// Anywhere: [x, z] in shares of the square round the camera, and two random numbers.
function scatterEmitters(count) {
  const random = seededRandom(SEED), out = new Float32Array(count * 4);
  for (let i = 0; i < out.length; i++) out[i] = random() * (i % 4 === 3 ? .999 : 1);
  return out;
}

// Random points of the baked shore map (r = water depth) where waves break: [x, z, random, random] each, then those on the
// seaward faces of the rocks standing in water, with 1 added to the last.
export function placeEmitters({data, width}, centre, half, count, rocks = [], bounds) {
  const random = seededRandom(SEED), texel = 2 * half / width, wet = [];
  const drawn = k => !bounds || (Math.abs(centre.x - half + (k % width + .5) * texel - bounds.centerX) < bounds.halfX && Math.abs(centre.y - half + (Math.floor(k / width) + .5) * texel - bounds.centerZ) < bounds.halfZ);
  for (let k = 0; k < width * width; k++) if (data[k * 4] > EMIT_DEPTH.min && data[k * 4] < EMIT_DEPTH.max && drawn(k)) wet.push(k);
  const row = z => Math.floor((z - centre.y + half) / texel), column = x => Math.floor((x - centre.x + half) / texel);
  const struck = rocks.filter(({x, z, top, toBeach}) => (toBeach[0] || toBeach[1]) && top > 0 && data[(row(z) * width + column(x)) * 4] > BURST.depth);
  const bursts = struck.map(rock => Math.round(rock.radius * 2 * BURST.perMetre)), open = wet.length ? count : 0;
  const out = new Float32Array((open + bursts.reduce((sum, n) => sum + n, 0)) * 4);
  for (let i = 0; i < open; i++) {
    const k = wet[Math.floor(random() * wet.length)];
    out.set([centre.x - half + (k % width + random()) * texel, centre.y - half + (Math.floor(k / width) + random()) * texel, random(), random()], i * 4);
  }
  let i = open;
  struck.forEach(({x, z, radius, toBeach}, rock) => {
    const seaward = Math.atan2(-toBeach[1], -toBeach[0]);
    for (let n = 0; n < bursts[rock]; n++, i++) {
      const angle = seaward + (random() - .5) * 2 * BURST.arc;
      out.set([x + Math.cos(angle) * radius, z + Math.sin(angle) * radius, random(), 1 + random() * .999], i * 4);
    }
  });
  return out;
}
