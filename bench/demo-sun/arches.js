// Plasma on the magnetic lines of the Sun: glowing arches that stand on the spots, jets that run along them, flashes at
// their feet, and gas thrown up that rains down again. A jet heats the strands it passes, as the current does to the
// strings of the hollow Moon's core (demo-core/strings.js). Flashes and rain are the plasma arcs and sparks of the library.
// In radii of the Sun, round its middle.
import {AdditiveBlending, Color, DataTexture, DoubleSide, Float32BufferAttribute, FloatType, Group, InstancedBufferAttribute, InstancedBufferGeometry, MathUtils, Mesh, NearestFilter, RGBAFormat, ShaderMaterial, Vector3} from 'three';
import {NOISE_GLSL} from '../../src/core/lighting.js';
import {createPlasmaArcs, createPlasmaSparks} from '../../src/plasma/index.js';
import {sideways} from '../demo-core/layout.js';
import {traceArch} from './regions.js';

const PATH = {points: 72, segments: 71};        // places on a traced line; pieces of a strand
// Where lines start, round the leading spot of a region: how far from its middle (its depths), and how many on each ring.
const FEET = {rings: [.45, .8, 1.25, 1.8], many: 9};
const LEAST_HIGH = .006;                          // radii: lower arches are not worth a strand
const STRANDS = {each: 6, wide: .00036, least: .0017, apart: [.0016, .0085]};   // strands to an arch; half width of one, and at least so much of its distance; how far they lie from the arch's middle at its feet and at its top
const GLOW = {light: .62, high: .075, hot: 0xffc27a, cool: 0xff5a14};   // brightness; radii over which an arch grows fainter with height; colours
const JETS = {every: 2, pace: [.07, .09], over: 2.6, heat: 1.15, wide: .15, swells: .9};   // one arch in so many carries a jet; lengths a second, and how much more for some; from one jet to the next, in lengths; how much it brightens the strands as it passes, over how much of the arch, and how much wider it makes them
const FLASH = {capacity: 6, width: .001, jaggedness: .22, branches: 3, perSecond: .8, seconds: [.3, .8], long: [.012, .04]};
const SPRAY = {capacity: 1400, size: .0005, pull: .016, trail: .16, brightness: 2.2, count: 70, speed: .036, spread: .3, seconds: 5.5};
const COLOR = {flash: 0xffb060, foot: 0xff6a20};
const {randFloat} = MathUtils, f = value => value.toFixed(5), glsl = hex => `vec3(${new Color(hex).toArray().map(f).join(', ')})`;

const LINE_GLSL = /* glsl */`
uniform highp sampler2D tArches;
uniform float uSeconds;
vec3 archAt(float t, float arch) {
  float at = clamp(t, 0.0, 1.0) * ${f(PATH.points - 1)}, i = min(floor(at), ${f(PATH.points - 2)});
  return mix(texelFetch(tArches, ivec2(int(i), int(arch + 0.5)), 0).xyz, texelFetch(tArches, ivec2(int(i) + 1, int(arch + 0.5)), 0).xyz, at - i);
}
// A place on an arch, 0 to 1 from foot to foot, and two ways across it.
vec3 lineAt(float t, float seed, float arch, out vec3 side, out vec3 other) {
  vec3 p = archAt(t, arch), along = normalize(archAt(t + 0.03, arch) - archAt(t - 0.03, arch));
  side = normalize(cross(along, p));
  other = cross(side, along);
  // The whole arch sways, the more the higher.
  float free = sin(3.14159 * t);
  return p + side * free * free * 0.006 * sin(uSeconds * (0.23 + 0.2 * seed) + seed * 40.0);
}
// A jet leaves one foot and runs to the other, then the arch rests.
float jetAt(float seed) { return fract(uSeconds * (${f(JETS.pace[0])} + ${f(JETS.pace[1])} * seed) + seed * 7.0) * ${f(JETS.over)} - 0.2; }`;

// Every arch as {path: [Vector3], high, seed}.
export function createArches(charges) {
  const arches = [];
  for (const {at, depth} of charges.filter(charge => charge.leading)) {
    const up = at.clone().normalize(), [one, two] = sideways(up);
    FEET.rings.forEach((ring, r) => {
      for (let i = 0; i < FEET.many; i++) {
        const angle = (i + r * .5) / FEET.many * Math.PI * 2, from = up.clone().addScaledVector(one, Math.cos(angle) * ring * depth).addScaledVector(two, Math.sin(angle) * ring * depth);
        const path = traceArch(charges, from, PATH.points);
        if (!path) continue;
        const high = Math.max(...path.map(p => p.length())) - 1;
        if (high > LEAST_HIGH) arches.push({path, high, seed: arches.length * .618 % 1});
      }
    });
  }
  return arches;
}

export function createPlasmaArches(charges) {
  const arches = createArches(charges), group = new Group(), seconds = {value: 0}, power = {value: 1};
  const paths = new DataTexture(Float32Array.from(arches.flatMap(({path}) => path.flatMap(p => [p.x, p.y, p.z, 0]))), PATH.points, arches.length, RGBAFormat, FloatType);
  paths.minFilter = paths.magFilter = NearestFilter;
  paths.needsUpdate = true;
  const geometry = new InstancedBufferGeometry(), corners = [], index = [], {segments} = PATH, many = arches.length * STRANDS.each;
  for (let i = 0; i <= segments; i++) corners.push(i / segments, -1, 0, i / segments, 1, 0);
  for (let i = 0; i < segments; i++) { const v = i * 2; index.push(v, v + 1, v + 2, v + 2, v + 1, v + 3); }
  geometry.setAttribute('position', new Float32BufferAttribute(corners, 3));
  geometry.setIndex(index);
  geometry.setAttribute('strand', new InstancedBufferAttribute(Float32Array.from(arches.flatMap(({seed}, arch) => Array.from({length: STRANDS.each}, (_, k) => [arch, k, seed]).flat())), 3));
  geometry.instanceCount = many;
  const strands = new Mesh(geometry, new ShaderMaterial({
    uniforms: {tArches: {value: paths}, uSeconds: seconds, uPower: power}, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false,
    vertexShader: /* glsl */`
      attribute vec3 strand;   // which arch, which of its strands, seed of the arch
      uniform float uPower;
      varying vec3 vLight;     // across, brightness, warmth
      varying vec2 vAlong;
      ${NOISE_GLSL}
      ${LINE_GLSL}
      vec3 place(float t) {
        vec3 side, other, p = lineAt(t, strand.z, strand.x, side, other);
        float angle = strand.y * 2.4 + strand.z * 20.0 + t * 2.5, away = mix(${STRANDS.apart.map(f).join(', ')}, sin(3.14159 * clamp(t, 0.0, 1.0))) * (0.4 + 0.6 * hash13(vec3(strand.xy, 3.0)));
        return p + (side * cos(angle) + other * sin(angle)) * away;
      }
      void main() {
        float t = position.x, high = length(place(t)) - 1.0;
        vec4 at = modelViewMatrix * vec4(place(t), 1.0), before = modelViewMatrix * vec4(place(t - 0.01), 1.0), after = modelViewMatrix * vec4(place(t + 0.01), 1.0);
        vec3 side = cross(after.xyz - before.xyz, at.xyz);
        float least = ${f(STRANDS.least)} * -at.z, wide = max(${f(STRANDS.wide)}, least);
        // The jet heats the gas it runs through, with a tail behind it.
        float off = (t - jetAt(strand.z)) / ${f(JETS.wide)}, jet = mod(strand.x, ${f(JETS.every)}) < 0.5 ? exp(-off * off * (off > 0.0 ? 7.0 : 0.6)) : 0.0;
        at.xyz += side / max(length(side), 1e-9) * position.y * wide * 3.0 * (1.0 + ${f(JETS.swells)} * jet);
        // Each strand comes and goes in its own time. Gas is thicker, and brighter, near the ground.
        float own = hash13(vec3(strand.xy, 7.0)), lives = smoothstep(-0.5, 0.7, sin(uSeconds * (0.12 + 0.14 * own) + own * 50.0));
        vLight = vec3(position.y, uPower * (lives * (0.3 + exp(-high / ${f(GLOW.high)})) + ${f(JETS.heat)} * jet) * smoothstep(0.0, 0.03, t) * (1.0 - smoothstep(0.97, 1.0, t)) * min(1.0, ${f(STRANDS.wide)} / least + 0.3), own);
        vAlong = vec2(t, own * 90.0);
        gl_Position = projectionMatrix * at;
      }`,
    fragmentShader: /* glsl */`
      uniform float uSeconds;
      varying vec3 vLight;
      varying vec2 vAlong;
      ${NOISE_GLSL}
      void main() {
        float off = vLight.x * vLight.x, core = 0.75 * exp(-off * 7.0) + 0.22 * exp(-off * 2.0);
        // Clumps of gas run along it.
        float gas = 0.3 + 1.1 * valueNoise(vec3(vAlong.x * 9.0 - uSeconds * 0.5, vAlong.y, 1.0)) + 0.5 * valueNoise(vec3(vAlong.x * 31.0 - uSeconds * 1.3, vAlong.y, 5.0));
        float light = core * (1.0 - off) * gas * vLight.y;
        gl_FragColor = vec4(mix(${glsl(GLOW.cool)}, ${glsl(GLOW.hot)}, clamp(light * 0.9 + 0.35 * vLight.z, 0.0, 1.0)) * light * ${f(GLOW.light)}, 1.0);
      }`,
  }));
  strands.frustumCulled = false;
  const flashes = createPlasmaArcs({capacity: FLASH.capacity, width: FLASH.width, jaggedness: FLASH.jaggedness, branches: FLASH.branches});
  const spray = createPlasmaSparks({capacity: SPRAY.capacity, floor: 1, size: SPRAY.size, pull: SPRAY.pull, trail: SPRAY.trail, brightness: SPRAY.brightness});
  flashes.color.set(COLOR.flash);
  flashes.warm.set(COLOR.foot);
  group.add(strands, flashes.mesh, spray.mesh);
  const from = new Vector3(), to = new Vector3();
  let owed = 0;
  // At the foot of an arch: a flash along the ground, and gas that leaves the way the arch does.
  function burst() {
    const {path} = arches[MathUtils.randInt(0, arches.length - 1)], end = Math.random() < .5, foot = end ? path.at(-1) : path[0], next = end ? path.at(-4) : path[3];
    from.copy(foot);
    to.randomDirection().addScaledVector(foot, -to.dot(foot)).setLength(randFloat(...FLASH.long)).add(foot).normalize();
    flashes.strike(from, to, randFloat(...FLASH.seconds), {surface: 1});
    spray.burst(from, to.copy(next).sub(foot).normalize(), {count: SPRAY.count, speed: SPRAY.speed, spread: SPRAY.spread, seconds: SPRAY.seconds});
  }
  return {
    group, arches,
    // 0: none; 1: as built.
    set strength(value) { power.value = value; group.visible = value > 0; },
    update(dt) {
      if (!group.visible) return;
      seconds.value += dt;
      for (owed += dt * FLASH.perSecond * power.value; owed >= 1; owed--) burst();
      flashes.update(dt);
      spray.update(dt);
    },
    dispose() {
      for (const part of [flashes, spray, paths, geometry, strands.material]) part.dispose();
    },
  };
}
