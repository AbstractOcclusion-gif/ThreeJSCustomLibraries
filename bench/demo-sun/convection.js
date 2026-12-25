// The boiling of the Sun: a fluid seen from above, run on the GPU in a small square that repeats (surface.js lays it over
// the ball). The scheme is that of the fire tool (src/fire/fluid.js): the flow carries itself, swirls are kept alive, and a
// pressure sets how much it may spread. A fire may not spread at all. Here hot gas comes up from below, so it pushes out,
// and cool gas goes down, so it draws in. Nothing draws a cell: gas that is hotter than its surroundings spreads until its middle is no longer
// fed, cools there and splits; what is squeezed between two of them sinks as a dark lane. The turning of the Sun bends
// every flow aside (Coriolis), so gas winds up where it sinks.
// Lengths are shares of the square; time is counted in lives of a cell.
// heat texture: red: heat, 0 to 1; green: fine grain that only drifts along and is drawn out into threads, around .5; blue and
// alpha: how the heat rises across and up the square, for each SLOPE of its width. From far its mipmaps flatten that by themselves.
import {Camera, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, PlaneGeometry, RepeatWrapping, ShaderMaterial, WebGLRenderTarget} from 'three';
import {createRenderScope} from '../../src/core/render-state.js';

export const TILE = Object.freeze({size: 512, cells: 15});   // pixels of heat; how many cells find room side by side (measured)
export const SLOPE = 40;     // slopes are stored divided by this
const FLOW = 256;            // cells of the flow's grid
const SIM = Object.freeze({
  most: 1 / 70,              // longest step; a slower page takes several, up to `steps`
  steps: 2,
  pressure: 10,              // passes a step. The last pressure is the first guess, so few are enough
  reach: [1 / 70, 1 / 24],   // how far round itself gas compares its heat, least and most: this sets the size of a cell, which changes from place to place
  spread: 24, fastest: 10,    // how hard it spreads for being hotter, and at most
  rise: 1.5, cool: 2.1,      // new hot gas for each spreading; heat it radiates away
  drag: .7,                  // speed lost
  storm: 1.4, storms: 3,     // large slow eddies that drag everything along, times uSwirl; how many patches of them lie side by side. These numbers of patches share no divisor, or the square would repeat inside itself
  turn: 3,                   // Coriolis: radians a flow is bent aside, times uSwirl. Far more than the real Sun does to gas this small
  curl: 1.3,                  // how strongly small swirls are kept alive, times uSwirl
  stir: 1.5, stirs: 5,        // random warmth, so that no pattern ever settles; how many of its patches lie side by side
  grain: 11, fresh: 2.2,     // patches of fine grain side by side; how fast it is renewed
  warmUp: 260,               // steps before the first picture
});
const f = value => value.toFixed(5);
const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

// noise: createNoiseVolume(): it repeats, so what is read at whole multiples of the square does too. seed: 0 to 1.
export function createConvection(renderer, noise, seed = 0) {
  const target = (size, options) => new WebGLRenderTarget(size, size, {type: HalfFloatType, depthBuffer: false, wrapS: RepeatWrapping, wrapT: RepeatWrapping, minFilter: LinearFilter, magFilter: LinearFilter, ...options});
  const pair = (size, options) => ({read: target(size, options), write: target(size, options), swap() { [this.read, this.write] = [this.write, this.read]; }});
  const flow = pair(FLOW), pressure = pair(FLOW), heat = pair(TILE.size, {generateMipmaps: true, minFilter: LinearMipmapLinearFilter}), spreading = target(FLOW);
  const shared = {tFlow: {value: null}, tHeat: {value: null}, tPressure: {value: null}, tSpreading: {value: null}, tNoise: {value: noise}, uDt: {value: 0}, uTime: {value: 0}, uSwirl: {value: 1}};
  const COMMON = /* glsl */`
    precision highp float; precision highp sampler3D;
    uniform sampler2D tFlow, tHeat, tPressure, tSpreading;
    uniform sampler3D tNoise;
    uniform float uDt, uTime, uSwirl;
    varying vec2 vUv;
    const float CELL = ${f(1 / FLOW)};
    const vec2 X = vec2(CELL, 0.0), Y = vec2(0.0, CELL);`;
  const pass = body => new ShaderMaterial({uniforms: shared, vertexShader: VERTEX, fragmentShader: COMMON + body, depthTest: false, depthWrite: false, toneMapped: false});
  const passes = {
    // The flow carries itself. Then the Sun turns it aside, and what already swirls is pushed on.
    carry: pass(/* glsl */`
      float curlAt(vec2 at) { return texture2D(tFlow, at + X).y - texture2D(tFlow, at - X).y - texture2D(tFlow, at + Y).x + texture2D(tFlow, at - Y).x; }
      void main() {
        vec2 v = texture2D(tFlow, vUv - texture2D(tFlow, vUv).xy * uDt).xy;
        float angle = ${f(SIM.turn)} * uSwirl * uDt, c = cos(angle), s = sin(angle);
        v = vec2(c * v.x + s * v.y, c * v.y - s * v.x);
        vec2 slope = vec2(abs(curlAt(vUv + X)) - abs(curlAt(vUv - X)), abs(curlAt(vUv + Y)) - abs(curlAt(vUv - Y)));
        float steep = length(slope);
        if (steep > 1e-5) v += ${f(SIM.curl)} * uSwirl * uDt * curlAt(vUv) * vec2(slope.y, -slope.x) / steep;
        // Eddies: the turn of a noise, which neither spreads nor draws in.
        vec3 at = vec3(vUv * ${f(SIM.storms)}, uTime * 0.09);
        const float E = 0.03;
        vec2 eddy = vec2(texture(tNoise, at + vec3(0.0, E, 0.0)).r - texture(tNoise, at - vec3(0.0, E, 0.0)).r, texture(tNoise, at - vec3(E, 0.0, 0.0)).r - texture(tNoise, at + vec3(E, 0.0, 0.0)).r);
        v += ${f(SIM.storm)} * uSwirl * uDt * eddy;
        gl_FragColor = vec4(v / (1.0 + ${f(SIM.drag)} * uDt), 0.0, 1.0);
      }`),
    // red: how much more than wanted the flow spreads, which the pressure takes away. green: how much it is wanted to.
    spread: pass(/* glsl */`
      void main() {
        float R = mix(${SIM.reach.map(f).join(', ')}, smoothstep(0.3, 0.7, texture(tNoise, vec3(vUv.yx, uTime * 0.07 + 0.3)).r)), D = R * ${f(Math.SQRT1_2)}, LEVEL = log2(R * ${f(TILE.size * .8)});
        float own = textureLod(tHeat, vUv, 1.0).r, round_ = 0.0;
        round_ += textureLod(tHeat, vUv + vec2(R, 0.0), LEVEL).r + textureLod(tHeat, vUv - vec2(R, 0.0), LEVEL).r + textureLod(tHeat, vUv + vec2(0.0, R), LEVEL).r + textureLod(tHeat, vUv - vec2(0.0, R), LEVEL).r;
        round_ += textureLod(tHeat, vUv + vec2(D, D), LEVEL).r + textureLod(tHeat, vUv - vec2(D, D), LEVEL).r + textureLod(tHeat, vUv + vec2(D, -D), LEVEL).r + textureLod(tHeat, vUv + vec2(-D, D), LEVEL).r;
        float more = ${f(SIM.spread)} * (own - round_ * 0.125), wanted = ${f(SIM.fastest)} * tanh(more / ${f(SIM.fastest)});
        float is_ = 0.5 * (texture2D(tFlow, vUv + X).x - texture2D(tFlow, vUv - X).x + texture2D(tFlow, vUv + Y).y - texture2D(tFlow, vUv - Y).y);
        gl_FragColor = vec4(is_ - wanted * CELL, wanted, 0.0, 1.0);
      }`),
    press: pass(/* glsl */`
      void main() {
        float sum = texture2D(tPressure, vUv + X).r + texture2D(tPressure, vUv - X).r + texture2D(tPressure, vUv + Y).r + texture2D(tPressure, vUv - Y).r;
        gl_FragColor = vec4((sum - texture2D(tSpreading, vUv).r) * 0.25, 0.0, 0.0, 1.0);
      }`),
    push: pass(/* glsl */`
      void main() {
        vec2 slope = 0.5 * vec2(texture2D(tPressure, vUv + X).r - texture2D(tPressure, vUv - X).r, texture2D(tPressure, vUv + Y).r - texture2D(tPressure, vUv - Y).r);
        gl_FragColor = vec4(texture2D(tFlow, vUv).xy - slope, 0.0, 1.0);
      }`),
    // Heat and grain go with the flow. Where it spreads, hot gas comes up; everywhere it radiates.
    warm: pass(/* glsl */`
      void main() {
        // Half way back first: the path is bent.
        vec2 half_ = vUv - 0.5 * uDt * texture2D(tFlow, vUv).xy, from = vUv - uDt * texture2D(tFlow, half_).xy;
        vec2 gas = textureLod(tHeat, from, 0.0).rg;
        float up = max(texture2D(tSpreading, vUv).g, 0.0) * ${f(SIM.rise)};
        float stir = texture(tNoise, vec3(vUv * ${f(SIM.stirs)}, uTime * 0.31)).r - 0.5, grain = texture(tNoise, vec3(vUv.yx * ${f(SIM.grain)}, uTime * 0.17 + 0.5)).r;
        gas.r = (gas.r + uDt * (up + ${f(SIM.stir)} * stir)) / (1.0 + uDt * (up + ${f(SIM.cool)}));
        gas.g = mix(gas.g, grain, 1.0 - exp(-${f(SIM.fresh)} * uDt));
        const vec2 U = vec2(${f(1.5 / TILE.size)}, 0.0), V = vec2(0.0, ${f(1.5 / TILE.size)});
        vec2 slope = vec2(textureLod(tHeat, from + U, 0.0).r - textureLod(tHeat, from - U, 0.0).r, textureLod(tHeat, from + V, 0.0).r - textureLod(tHeat, from - V, 0.0).r) * ${f(TILE.size / 3 / SLOPE)};
        gl_FragColor = vec4(clamp(gas, 0.0, 1.0), slope);
      }`),
    first: pass(/* glsl */`
      void main() { gl_FragColor = vec4(texture(tNoise, vec3(vUv * ${f(SIM.stirs)}, uTime)).r, 0.5, 0.0, 0.0); }`),
  };
  const quad = new Mesh(new PlaneGeometry(2, 2)), camera = new Camera(), scope = createRenderScope(renderer);
  quad.frustumCulled = false;
  const draw = (material, into) => { quad.material = material; renderer.setRenderTarget(into); renderer.render(quad, camera); };
  // Draws into the spare of a pair and makes it the one that is read. No pass may read what it draws into.
  const turn = (name, material, both) => { shared[name].value = both.read.texture; draw(material, both.write); both.swap(); shared[name].value = both.read.texture; };
  function step(dt) {
    shared.uDt.value = dt;
    shared.uTime.value += dt;
    turn('tFlow', passes.carry, flow);
    draw(passes.spread, spreading);
    shared.tSpreading.value = spreading.texture;
    for (let i = 0; i < SIM.pressure; i++) turn('tPressure', passes.press, pressure);
    turn('tFlow', passes.push, flow);
    turn('tHeat', passes.warm, heat);
  }
  function reset() {
    shared.uTime.value = seed;
    scope(() => {
      renderer.setClearColor(0x000000, 0);
      for (const cleared of [flow.read, pressure.read, spreading]) { renderer.setRenderTarget(cleared); renderer.clear(); }
      shared.tHeat.value = null;
      draw(passes.first, heat.read);
      shared.tHeat.value = heat.read.texture;
      for (let i = 0; i < SIM.warmUp; i++) step(SIM.most);
    });
  }
  reset();
  return {
    get texture() { return heat.read.texture; },
    swirl: shared.uSwirl,
    // After a lost context: from the start.
    reset,
    // lives: how much time has passed, in lives of a cell. Time that is too much for a frame is left out.
    advance(lives) {
      const steps = Math.min(SIM.steps, Math.ceil(lives / SIM.most));
      if (steps > 0) scope(() => { for (let i = 0; i < steps; i++) step(Math.min(lives / steps, SIM.most)); });
    },
    dispose() {
      for (const {read, write} of [flow, pressure, heat]) { read.dispose(); write.dispose(); }
      spreading.dispose();
      for (const material of Object.values(passes)) material.dispose();
      quad.geometry.dispose();
    },
  };
}
