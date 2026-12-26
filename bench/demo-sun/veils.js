// Veils of glowing gas that hang from lines, wave, tear and leak: those of the arches (arches.js) and of the eruptions
// (eruptions.js). Whoever makes them says in GLSL where a line runs and how its gas is. In radii of the Sun, round its middle.
import {CustomBlending, DataTexture, DoubleSide, Float32BufferAttribute, FloatType, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NearestFilter, OneFactor, OneMinusSrcAlphaFactor, RGBAFormat, ShaderMaterial} from 'three';
import {TONE_GLSL} from './surface.js';

export const PATH = {points: 72, fine: [48, 3], coarse: [18, 2]};   // places on a traced line; pieces of a veil along it and down from it, large ones and small ones
// A veil hangs from its line towards the ground: so much of the arch's height, at most so many radii, and at its feet; how far it
// swings out sideways; width it keeps when seen edge on, of its distance; share of that over which it turns over; veils to an arch.
// Gas that leaks falls: how far the lower edge of a veil turns from the way it hangs off its line to straight down, towards the
// Sun, as the page starts. At 0 it hung across its line all the way, so on a leg or a column the leaks sank sideways and turned
// with the veil as it wound or swung.
export const FALLS = .7;
const VEIL = {each: 2, hangs: .42, most: .046, foot: .0022, swings: .8, least: .0045, turns: .3};
// Gas in a veil, in repeats of the noise: grains along a radius and down the veil for the threads, and for the leaks; how fast
// threads run along and leaks sink, repeats a second; knots: grains along a radius, and how much light is left between them;
// wanders: radii the folding gas pushes the strands that leak along the line, so that they do not stand at even gaps.
const GAS = {threads: [2.2, 1.7], leaks: [21, .2], runs: .035, sinks: .022, knots: [6, .4], wanders: .05};
// Down the strands that leak, drops run as on lava: slowly at first and then drawn out (their place goes with the square of the
// time, as anything that falls). many: drops one behind the other down a veil; falls: drops a second past a place; leads: how
// many drops the middle of a strand is ahead of its edges, which puts neighbours out of step; gathers: how much more gas there
// is in a drop than in its strand, so that it hangs lower and comes off the end; fat, round: share of a drop's length that is
// its head, and over which that ends; core: how much of the strand's gas there must be for a drop, none and whole: only its
// middle carries one; hot: how much hotter a drop is.
const DRIP = {many: 4, falls: .35, leads: 1.5, gathers: .45, fat: .5, round: .12, core: [.45, .7], hot: .6};
// No two stretches of a veil leak alike: where the line carries a knot of gas, strands hang far and carry few, long, fast drops;
// between the knots they are stubs with many small ones. knot: between which values of the knots' noise; hangs: how much sooner
// or later a strand ends; many: of DRIP.many; apart: drops by which the noise puts strands out of step, or all fell and ended together.
const UNEVEN = {knot: [.3, .7], hangs: [1.9, .5], many: [1.6, .6], apart: 6};
export const DROPS = .7;   // how much of that there is as the page starts: 0 none, strands only, as before
const GLOW = {heat: .62, line: .55, high: .11, most: .95, turns: [.05, .6]};   // heat of the gas; of the line it hangs from; radii over which it cools with height; hottest; how far, as a sine, it runs across the view where it starts to show and where it shows whole
// In front of the Sun cool gas is dark: it takes the light behind it away and shows little of its own, as in NASA's film of
// 7 June 2011 (docs/Sun-study.md, part 2). blocks: of the light behind where the gas is whole; dims: of its own; soft: how far
// inside the edge of the disc, as 1 less the square of the ray's nearest distance to the middle, it is as dark as it gets.
const DARK = {blocks: .7, dims: .85, soft: .03};
const f = value => value.toFixed(5), glsl = values => `vec2(${values.map(f).join(', ')})`;
export const hangsBelow = high => Math.min(high * VEIL.hangs, VEIL.most);
export const lengthOf = path => path.reduce((sum, p, i) => sum + (i ? p.distanceTo(path[i - 1]) : 0), 0);

// Traced lines as a texture, one in each row. write(row, path) puts one in.
export function createPaths(rows) {
  const data = new Float32Array(PATH.points * rows * 4), texture = new DataTexture(data, PATH.points, rows, RGBAFormat, FloatType);
  texture.minFilter = texture.magFilter = NearestFilter;
  return {
    texture,
    write(row, path) {
      path.forEach((p, i) => p.toArray(data, (row * PATH.points + i) * 4));
      texture.needsUpdate = true;
    },
  };
}
const HOOKS_GLSL = /* glsl */`
uniform highp sampler2D tPaths;
uniform float uSeconds;
struct Line {vec3 at, along, side, other;};              // a place on it, the way it runs, and two ways across it
struct Gas {float heat, there, torn, hangs, flowed;};    // more heat; how much of it, 0 to 1; how much of it is torn away; how far it hangs, 1 as built; radii it has run along
vec3 pathAt(float t, float row) {
  float at = clamp(t, 0.0, 1.0) * ${f(PATH.points - 1)}, i = min(floor(at), ${f(PATH.points - 2)});
  return mix(texelFetch(tPaths, ivec2(int(i), int(row + 0.5)), 0).xyz, texelFetch(tPaths, ivec2(int(i) + 1, int(row + 0.5)), 0).xyz, at - i);
}
// Gas that has run down so many radii from the top, to both feet.
float bothWays(float t, float down) { float half_ = t - 0.5; return sign(half_) * down * min(abs(half_) * 8.0, 1.0); }
void crossed(inout Line line) { line.side = normalize(cross(line.along, line.at)); line.other = cross(line.side, line.along); }`;

// veils: [{row, seed, hangs, long, owner}]: which line, its own seed, how far it hangs, length of the line, seed of the line.
// glsl: Line lineAt(float t, float row, float seed, float owner) and Gas gasAt(the same), t from 0 to 1. paths: createPaths(), for those that read pathAt().
// uniforms: with uEye, where the eye is, uShade, how dark the gas is before the Sun: 0 not at all, 1 as measured, and uFalls,
// how far the leaking edge of a veil turns straight down: 0 not at all (FALLS), and uDrops, how much drops run down its strands (DROPS).
export function createVeils({veils, paths = null, glsl: hooks, uniforms, pieces = PATH.fine}) {
  const geometry = new InstancedBufferGeometry(), corners = [], index = [], [segments, across] = pieces;
  for (let i = 0; i <= segments; i++) for (let j = 0; j <= across; j++) corners.push(i / segments, j / across, 0);
  for (let i = 0; i < segments; i++) for (let j = 0; j < across; j++) { const v = i * (across + 1) + j, w = v + across + 1; index.push(v, v + 1, w, w, v + 1, w + 1); }
  geometry.setAttribute('position', new Float32BufferAttribute(corners, 3));
  geometry.setIndex(index);
  geometry.setAttribute('veil', new InstancedBufferAttribute(Float32Array.from(veils.flatMap(({row, seed, hangs, long}) => [row, seed, hangs, long])), 4));
  geometry.setAttribute('owner', new InstancedBufferAttribute(Float32Array.from(veils.map(({owner}) => owner)), 1));
  geometry.instanceCount = veils.length;
  const mesh = new Mesh(geometry, new ShaderMaterial({
    uniforms: {...uniforms, tPaths: {value: paths && paths.texture}}, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,   // its own light is added, a share of what is behind it taken away
    vertexShader: /* glsl */`
      attribute vec4 veil;   // row, seed, how far it hangs, length of the line
      attribute float owner;
      varying vec4 vGas;     // along, radii; down, 0 to 1; seed; along, 0 to 1
      varying vec4 vHeat;    // heat of the gas, how much is added, how much of the veil is there, how much is torn
      varying float vBehind; // how much the Sun's disc is behind it
      uniform vec3 uEye;
      uniform float uShade, uFalls;
      ${HOOKS_GLSL}
      ${hooks}
      void main() {
        float t = position.x, down = position.y, free = sin(3.14159 * t);
        Gas gas = gasAt(t, veil.x, veil.y, owner);
        if (gas.there <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        Line line = lineAt(t, veil.x, veil.y, owner);
        vec3 p = line.at;
        // It hangs into the arch, and waves like a curtain. The veils of one arch swing to either side.
        float wave = sin(t * 9.0 + veil.y * 30.0 + uSeconds * 0.21) * 0.6 + sin(t * 23.0 - uSeconds * 0.34 + veil.y * 11.0) * 0.25, swing = (veil.y - 0.5) * 2.0 + wave * down;
        // Off its line it hangs as a ribbon; further down it falls. Not made of unit length again: two ways that oppose would flip it.
        vec3 hangs = mix(normalize(-line.other + line.side * ${f(VEIL.swings)} * swing), -normalize(p), uFalls * down) * down * mix(${f(VEIL.foot)}, veil.z * gas.hangs, free * free);
        p += hangs;
        // The ray from the eye through it meets the ball where hit is over 0.
        vec3 ray = normalize(p - uEye);
        float b = dot(uEye, ray), hit = b * b - dot(uEye, uEye) + 1.0;
        vBehind = uShade * step(b, 0.0) * smoothstep(0.0, ${f(DARK.soft)}, hit);
        vec4 at = modelViewMatrix * vec4(p, 1.0), next = modelViewMatrix * vec4(p + line.along * 0.001, 1.0);
        // Seen edge on it would vanish: spread it over the screen to its least width, to the side it already leans.
        vec3 across = cross(normalize(next.xyz - at.xyz), normalize(at.xyz));
        float shows = smoothstep(${GLOW.turns.map(f).join(', ')}, length(across));   // where it runs at the eye it folds over: no hard edge there
        across = normalize(across);
        float leans = dot((modelViewMatrix * vec4(hangs, 0.0)).xyz, across);
        // Where it turns its edge to the eye it goes thin and over to its other side, as a ribbon does, not at a stroke.
        float least = ${f(VEIL.least)} * -at.z * smoothstep(0.0, 0.1, free);
        at.xyz += across * down * leans / sqrt(leans * leans + ${f(VEIL.turns ** 2)} * least * least + 1e-12) * max(least - abs(leans) / max(down, 0.01), 0.0);
        vGas = vec4(t * veil.w - gas.flowed, down, veil.y, t);
        vHeat = vec4(0.45 + 0.55 * exp((1.0 - length(p)) / ${f(GLOW.high)}), gas.heat, gas.there * smoothstep(0.0, 0.25, free) * shows, gas.torn);
        gl_Position = projectionMatrix * at;
      }`,
    fragmentShader: /* glsl */`
      precision highp sampler3D;
      uniform sampler3D tNoise;
      uniform float uSeconds, uPower, uExposure, uDrops;
      varying vec4 vGas;
      varying vec4 vHeat;
      varying float vBehind;
      ${TONE_GLSL}
      float noiseAt(vec3 p) { return texture(tNoise, p).r; }
      void main() {
        float down = vGas.y, runs = uSeconds * ${f(GAS.runs)}, sinks = uSeconds * ${f(GAS.sinks)};
        // The gas folds as it goes.
        float fold = noiseAt(vec3(vGas.x * 3.0 - runs, down * 0.3, vGas.z)) - 0.5;
        vec2 threads = vec2(vGas.x, down + fold) * ${glsl(GAS.threads)}, leaks = vec2(vGas.x + fold * ${f(GAS.wanders)}, down) * ${glsl(GAS.leaks)};
        float thread = noiseAt(vec3(threads.x - runs, threads.y, vGas.z * 3.0)), leak = noiseAt(vec3(leaks.x, leaks.y - sinks, vGas.z * 5.0 + 0.4));
        // Along its line the gas is in knots, that run. Under a knot much leaks, between two little.
        float knot = noiseAt(vec3(vGas.x * ${f(GAS.knots[0])}, vGas.z * 7.0, 0.3)), much = smoothstep(${UNEVEN.knot.map(f).join(', ')}, knot);
        // Down the middle of each strand drops fall, fat and hot.
        float drop = fract(sqrt(down) * ${f(DRIP.many)} * mix(${UNEVEN.many.map(f).join(', ')}, much) - uSeconds * ${f(DRIP.falls)} - leak * ${f(DRIP.leads)} - knot * ${f(UNEVEN.apart)});
        float bead = uDrops * smoothstep(${f(1 - DRIP.fat)}, ${f(1 - DRIP.round)}, drop) * (1.0 - smoothstep(${f(1 - DRIP.round)}, 1.0, drop)) * smoothstep(${DRIP.core.map(f).join(', ')}, leak) * smoothstep(0.15, 0.75, down);
        // Whole near its line, torn lower down, and at last only what leaks out of it.
        float gas = mix(thread, leak * (1.0 + ${f(DRIP.gathers)} * bead), smoothstep(0.15, 0.75, down));
        float there = smoothstep(0.0, 0.34, gas - 0.2 - 0.42 * down * mix(${UNEVEN.hangs.map(f).join(', ')}, much)) * smoothstep(1.0, 0.7, down) * smoothstep(0.0, 0.06, down);
        // Bright seams, as in lava, where threads fold over.
        float seam = 1.0 - smoothstep(0.0, 0.09, abs(thread - 0.5)), line = exp(-pow((down - 0.12 - fold * 0.12) * 11.0, 2.0));
        line *= ${f(GAS.knots[1])} + 1.3 * smoothstep(0.42, 0.75, knot);
        float heat = there * (0.2 + 0.9 * gas + 0.4 * seam) * (1.0 - 0.35 * down) * (1.0 + ${f(DRIP.hot)} * bead) * ${f(GLOW.heat)} + line * (0.4 + thread) * ${f(GLOW.line)};
        // Torn, it is gone here and still there next to it, with hot rims.
        float rest = leak * 0.6 + thread * 0.4 - (vHeat.w * 1.1 - 0.25), whole = smoothstep(0.0, 0.25, rest);
        heat *= (vHeat.x + vHeat.y) * vHeat.z * whole * (1.0 + vHeat.w * (1.0 - whole));
        float dense = clamp(max(there, line) * vHeat.z * whole, 0.0, 1.0);
        gl_FragColor = vec4(tone(min(heat, ${f(GLOW.most)})) * uPower * uExposure * (1.0 - ${f(DARK.dims)} * vBehind), ${f(DARK.blocks)} * vBehind * dense * min(uPower, 1.0));
      }`,
  }));
  mesh.frustumCulled = false;
  return {mesh, dispose() { mesh.removeFromParent(); geometry.dispose(); mesh.material.dispose(); }};
}
