// Plasma on the magnetic lines of the Sun: veils of gas that hang from arches on the spots and leak, jets that run along
// them, flashes at their feet, and gas thrown up that rains down again. A jet heats the veils it passes, as the current does to the
// strings of the hollow Moon's core (demo-core/strings.js). Flashes and rain are the plasma arcs and sparks of the library.
// In radii of the Sun, round its middle.
import {AdditiveBlending, DataTexture, DoubleSide, Float32BufferAttribute, FloatType, Group, InstancedBufferAttribute, InstancedBufferGeometry, MathUtils, Mesh, NearestFilter, RGBAFormat, ShaderMaterial, Vector3} from 'three';
import {createPlasmaArcs, createPlasmaSparks} from '../../src/plasma/index.js';
import {sideways} from '../demo-core/layout.js';
import {traceArch} from './regions.js';
import {TONE_GLSL} from './surface.js';

const PATH = {points: 72, segments: 48, across: 3};   // places on a traced line; pieces of a veil along it and down from it
// Where lines start, round the leading spot of a region: how far from its middle (its depths), and how many on each ring.
const FEET = {rings: [.45, .8, 1.25, 1.8], many: 9};
const LEAST_HIGH = .006;                          // radii: lower arches are not worth a veil
const SHARPEST = .5;                              // radians between two places: a line that turns back harder would fold its veil
// A veil hangs from its line towards the ground: so much of the arch's height, at most so many radii, and at its feet; how far it
// swings out sideways; width it keeps when seen edge on, of its distance; veils to an arch.
const VEIL = {each: 2, hangs: .42, most: .046, foot: .0022, swings: .8, least: .0045};
// Gas in a veil, in repeats of the noise: grains along a radius and down the veil for the threads, and for the leaks; how fast
// threads run along and leaks sink, repeats a second.
const GAS = {threads: [2.2, 1.7], leaks: [21, .2], runs: .035, sinks: .022};
const GLOW = {heat: .62, line: .55, high: .11, most: .95, turns: [.05, .6]};   // heat of the gas; of the line it hangs from; radii over which it cools with height; hottest; how far, as a sine, it runs across the view where it starts to show and where it shows whole
const JETS = {every: 2, pace: [.07, .09], over: 2.6, heat: .5, wide: .15};   // one arch in so many carries a jet; lengths a second, and how much more for some; from one jet to the next, in lengths; how much it heats the gas as it passes, over how much of the arch
const FLASH = {capacity: 6, width: .001, jaggedness: .22, branches: 3, perSecond: .8, seconds: [.3, .8], long: [.012, .04]};
const SPRAY = {capacity: 1400, size: .0005, pull: .016, trail: .1, brightness: 1, count: 70, speed: .036, spread: .3, seconds: 5.5};
const COLOR = {flash: 0xffb060, foot: 0xff6a20};
const {randFloat} = MathUtils, f = value => value.toFixed(5), glsl = values => `vec2(${values.map(f).join(', ')})`;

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

// The hardest turn on a path, radians.
const sharpest = path => Math.max(...path.slice(1, -1).map((p, i) => p.clone().sub(path[i]).angleTo(path[i + 2].clone().sub(p))));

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
        if (high > LEAST_HIGH && sharpest(path) < SHARPEST) arches.push({path, high, seed: arches.length * .618 % 1});
      }
    });
  }
  return arches;
}

// tNoise, uExposure: uniforms of the surface.
export function createPlasmaArches(charges, {tNoise, uExposure}) {
  const arches = createArches(charges), group = new Group(), seconds = {value: 0}, power = {value: 1};
  const paths = new DataTexture(Float32Array.from(arches.flatMap(({path}) => path.flatMap(p => [p.x, p.y, p.z, 0]))), PATH.points, arches.length, RGBAFormat, FloatType);
  paths.minFilter = paths.magFilter = NearestFilter;
  paths.needsUpdate = true;
  const geometry = new InstancedBufferGeometry(), corners = [], index = [], {segments, across} = PATH;
  for (let i = 0; i <= segments; i++) for (let j = 0; j <= across; j++) corners.push(i / segments, j / across, 0);
  for (let i = 0; i < segments; i++) for (let j = 0; j < across; j++) { const v = i * (across + 1) + j, w = v + across + 1; index.push(v, v + 1, w, w, v + 1, w + 1); }
  geometry.setAttribute('position', new Float32BufferAttribute(corners, 3));
  geometry.setIndex(index);
  geometry.setAttribute('veil', new InstancedBufferAttribute(Float32Array.from(arches.flatMap(({seed, high, path}, arch) => {
    const long = path.reduce((sum, p, i) => sum + (i ? p.distanceTo(path[i - 1]) : 0), 0);
    return Array.from({length: VEIL.each}, (_, k) => [arch, (seed + k * .37) % 1, Math.min(high * VEIL.hangs, VEIL.most), long]).flat();
  })), 4));
  geometry.setAttribute('seed', new InstancedBufferAttribute(Float32Array.from(arches.flatMap(({seed}) => Array(VEIL.each).fill(seed))), 1));
  geometry.instanceCount = arches.length * VEIL.each;
  const veils = new Mesh(geometry, new ShaderMaterial({
    uniforms: {tArches: {value: paths}, tNoise, uSeconds: seconds, uPower: power, uExposure}, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false,
    vertexShader: /* glsl */`
      attribute vec4 veil;   // which arch, seed of the veil, how far it hangs, length of the arch
      attribute float seed;  // of the arch
      varying vec4 vGas;     // along, radii; down, 0 to 1; seed; along, 0 to 1
      varying vec3 vHeat;    // heat of the gas, of the jet, and how much of the veil is there
      ${LINE_GLSL}
      void main() {
        float t = position.x, down = position.y, free = sin(3.14159 * t);
        vec3 side, other, p = lineAt(t, seed, veil.x, side, other);
        // It hangs into the arch, and waves like a curtain. The veils of one arch swing to either side.
        float wave = sin(t * 9.0 + veil.y * 30.0 + uSeconds * 0.21) * 0.6 + sin(t * 23.0 - uSeconds * 0.34 + veil.y * 11.0) * 0.25, swing = (veil.y - 0.5) * 2.0 + wave * down;
        vec3 hangs = normalize(-other + side * ${f(VEIL.swings)} * swing) * down * mix(${f(VEIL.foot)}, veil.z, free * free);
        p += hangs;
        vec4 at = modelViewMatrix * vec4(p, 1.0), next = modelViewMatrix * vec4(p + (archAt(t + 0.01, veil.x) - archAt(t - 0.01, veil.x)), 1.0);
        // Seen edge on it would vanish: spread it over the screen to its least width, to the side it already leans.
        vec3 across = cross(normalize(next.xyz - at.xyz), normalize(at.xyz));
        float shows = smoothstep(${GLOW.turns.map(f).join(', ')}, length(across));   // where it runs at the eye it folds over: no hard edge there
        across = normalize(across);
        float leans = dot((modelViewMatrix * vec4(hangs, 0.0)).xyz, across);
        at.xyz += across * (leans < 0.0 ? -1.0 : 1.0) * max(down * ${f(VEIL.least)} * -at.z * smoothstep(0.0, 0.1, free) - abs(leans), 0.0);
        float high = length(p) - 1.0, off = (t - jetAt(seed)) / ${f(JETS.wide)};
        float jet = mod(veil.x, ${f(JETS.every)}) < 0.5 ? exp(-off * off * (off > 0.0 ? 7.0 : 0.6)) : 0.0;
        float lives = smoothstep(-0.7, 0.6, sin(uSeconds * (0.08 + 0.08 * veil.y) + veil.y * 50.0));
        vGas = vec4(t * veil.w, down, veil.y, t);
        vHeat = vec3(0.45 + 0.55 * exp(-high / ${f(GLOW.high)}), jet, max(lives, jet) * smoothstep(0.0, 0.25, free) * shows);
        gl_Position = projectionMatrix * at;
      }`,
    fragmentShader: /* glsl */`
      precision highp sampler3D;
      uniform sampler3D tNoise;
      uniform float uSeconds, uPower, uExposure;
      varying vec4 vGas;
      varying vec3 vHeat;
      ${TONE_GLSL}
      float noiseAt(vec3 p) { return texture(tNoise, p).r; }
      void main() {
        float down = vGas.y, runs = uSeconds * ${f(GAS.runs)}, sinks = uSeconds * ${f(GAS.sinks)};
        // The gas folds as it goes.
        float fold = noiseAt(vec3(vGas.x * 3.0 - runs, down * 0.3, vGas.z)) - 0.5;
        vec2 threads = vec2(vGas.x, down + fold) * ${glsl(GAS.threads)}, leaks = vec2(vGas.x + fold * 0.02, down) * ${glsl(GAS.leaks)};
        float thread = noiseAt(vec3(threads.x - runs, threads.y, vGas.z * 3.0)), leak = noiseAt(vec3(leaks.x, leaks.y - sinks, vGas.z * 5.0 + 0.4));
        // Whole near its line, torn lower down, and at last only what leaks out of it.
        float gas = mix(thread, leak, smoothstep(0.15, 0.75, down));
        float there = smoothstep(0.0, 0.34, gas - 0.2 - 0.42 * down) * smoothstep(1.0, 0.7, down) * smoothstep(0.0, 0.06, down);
        // Bright seams, as in lava, where threads fold over.
        float seam = 1.0 - smoothstep(0.0, 0.09, abs(thread - 0.5)), line = exp(-pow((down - 0.12) * 11.0, 2.0));
        float heat = there * (0.2 + 0.9 * gas + 0.4 * seam) * (1.0 - 0.35 * down) * ${f(GLOW.heat)} + line * (0.4 + thread) * ${f(GLOW.line)};
        heat *= (vHeat.x + ${f(JETS.heat)} * vHeat.y) * vHeat.z;
        gl_FragColor = vec4(tone(min(heat, ${f(GLOW.most)})) * uPower * uExposure, 1.0);
      }`,
  }));
  veils.frustumCulled = false;
  const flashes = createPlasmaArcs({capacity: FLASH.capacity, width: FLASH.width, jaggedness: FLASH.jaggedness, branches: FLASH.branches});
  const spray = createPlasmaSparks({capacity: SPRAY.capacity, floor: 1, size: SPRAY.size, pull: SPRAY.pull, trail: SPRAY.trail, brightness: SPRAY.brightness});
  flashes.color.set(COLOR.flash);
  flashes.warm.set(COLOR.foot);
  group.add(veils, flashes.mesh, spray.mesh);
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
      for (const part of [flashes, spray, paths, geometry, veils.material]) part.dispose();
    },
  };
}
