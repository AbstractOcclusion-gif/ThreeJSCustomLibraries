// Current running along lines: a packet on each one travels from its start to its end, two filaments wind round the line
// in space inside it, and rings of light ride at its head and tail. Everything is bent in the vertex shader. One draw.
import {AdditiveBlending, Color, DoubleSide, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial} from 'three';
import {assertFrameTime} from '../core/validate.js';
import {checkFields} from '../core/fields.js';
import {NOISE_GLSL} from '../core/lighting.js';

export const PLASMA_CURRENT_FIELDS = Object.freeze({
  brightness: {label: 'Current brightness', min: 0, max: 10, step: .05},
  reach: {label: 'Height above the cable', min: 1, max: 12, step: .1},     // in radii of the line
  length: {label: 'Length of a packet', min: .02, max: 1, step: .01},      // share of the line
  turns: {label: 'Turns in a packet', min: 0, max: 12, step: .1},
  spin: {label: 'Spin (turns/s)', min: -5, max: 5, step: .05},
  roughness: {label: 'Jumpiness', min: 0, max: 1, step: .01},
});
export const PLASMA_CURRENT_DEFAULTS = Object.freeze({brightness: 2.6, reach: 2.7, length: .26, turns: 5, spin: .8, roughness: .6});
const SEGMENTS = 56, FILAMENTS = 3, RINGS = 2, LEAST_WIDTH = .0022, THICK = .42;   // THICK: half width of a filament with its glow, in radii of the line
// How the lines run, for a host whose lines move: {glsl, uniforms} that defines these two.
//   currentLine: the point at t (0 to 1) of a line, and two directions across it. group: the line's own.
//   currentHead: where its packet is, below 0 or above 1 where it has none. .y: how strong it is, 1 as usual.
export const PLASMA_CURRENT_LINE = Object.freeze({
  uniforms: {},
  glsl: /* glsl */`
vec3 currentLine(vec3 from, vec3 to, float t, float seed, float group, out vec3 side, out vec3 other) {
  vec3 axis = normalize(to - from);
  side = normalize(cross(axis, abs(axis.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  other = cross(axis, side);
  return mix(from, to, t);
}
vec2 currentHead(float seed, float group, float time) { return vec2(fract(time * (0.22 + 0.1 * seed) + seed * 7.0) * 1.4 - 0.2, 1.0); }`,
});

// lines: [{a, b (Vector3), radius, seed 0..1, group}]. line: PLASMA_CURRENT_LINE or a host's own. time: {value} that the
// host moves on, or none. Returns {mesh, look, color, power {value}, update(dt), dispose()}.
export function createPlasmaCurrent({lines, line = PLASMA_CURRENT_LINE, time = null, ...overrides}) {
  if (!lines?.length) throw Error('A plasma current needs lines to run along');
  checkFields(PLASMA_CURRENT_FIELDS, overrides, 'plasma current');
  const look = Object.fromEntries(Object.entries({...PLASMA_CURRENT_DEFAULTS, ...overrides}).map(([key, value]) => [key, {value}])), clock = time ?? {value: 0}, power = {value: 1}, color = new Color(0x5a78ff);
  const geometry = new InstancedBufferGeometry(), corners = [], index = [], each = FILAMENTS + RINGS;
  for (let i = 0; i <= SEGMENTS; i++) corners.push(i / SEGMENTS, -1, 0, i / SEGMENTS, 1, 0);
  for (let i = 0; i < SEGMENTS; i++) { const v = i * 2; index.push(v, v + 1, v + 2, v + 2, v + 1, v + 3); }
  geometry.setAttribute('position', new Float32BufferAttribute(corners, 3));
  geometry.setIndex(index);
  const column = (size, read) => new InstancedBufferAttribute(new Float32Array(lines.flatMap(l => Array.from({length: each}, (_, k) => read(l, k)).flat())), size);
  geometry.setAttribute('lineStart', column(4, ({a, radius}) => [a.x, a.y, a.z, radius]));
  geometry.setAttribute('lineEnd', column(4, ({b, seed = 0}) => [b.x, b.y, b.z, seed]));
  geometry.setAttribute('kind', column(3, ({group = 0}, k) => [k < FILAMENTS ? 0 : 1, k < FILAMENTS ? k / FILAMENTS : k - FILAMENTS, group]));   // ring?, which one, group
  geometry.instanceCount = lines.length * each;
  const material = new ShaderMaterial({
    uniforms: {...line.uniforms, uClock: clock, uPower: power, uColor: {value: color}, ...Object.fromEntries(Object.entries(look).map(([name, value]) => ['u' + name[0].toUpperCase() + name.slice(1), value]))},
    transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
    vertexShader: /* glsl */`
      attribute vec4 lineStart, lineEnd;
      attribute vec3 kind;
      uniform float uClock, uReach, uLength, uTurns, uSpin, uRoughness;
      varying vec2 vRibbon;
      ${NOISE_GLSL}
      ${line.glsl}
      const float TURN = 6.2831853;
      vec3 place(float u, float head) {
        vec3 side, other;
        float ring = kind.x, seed = lineEnd.w, jump = floor(uClock * 22.0), high, angle, t;
        // Two sizes of jumps, and a slow swell that travels round.
        float rough = (valueNoise(vec3(u * 11.0, jump * 0.37, seed * 50.0 + kind.y * 9.0)) - 0.5) * 1.6 + (hash13(vec3(floor(u * ${SEGMENTS.toFixed(1)} + 0.5), jump, seed * 80.0 + kind.y * 5.0)) - 0.5) * 1.3;
        if (ring < 0.5) {
          t = head + (u - 0.5) * uLength;
          angle = TURN * (u * uTurns * (1.0 + 0.35 * kind.y) + kind.y - uClock * uSpin) + uRoughness * rough * 0.8;
          high = mix(1.15, uReach, pow(sin(3.14159 * u), 1.5)) * (1.0 + uRoughness * 0.38 * rough);
        } else {
          // The first ring leads; the second trails, smaller. Each breathes and ripples along the cable.
          angle = TURN * u;
          float wave = sin(angle * 3.0 + uClock * 9.0 + seed * 40.0) + 0.6 * sin(angle * 5.0 - uClock * 13.0);
          float loop = (valueNoise(vec3(cos(angle) * 3.0, sin(angle) * 3.0 + jump, seed * 60.0)) - 0.5) * 2.0;
          t = head + (kind.y < 0.5 ? 0.5 : -0.32) * uLength + lineStart.w * (0.55 * wave + uRoughness * loop) / max(distance(lineStart.xyz, lineEnd.xyz), 1e-6);
          high = uReach * (kind.y < 0.5 ? 1.25 : 0.8) * (1.0 + 0.08 * wave + uRoughness * 0.18 * loop + 0.12 * sin(uClock * 7.0 + seed * 30.0));
        }
        vec3 middle = currentLine(lineStart.xyz, lineEnd.xyz, clamp(t, 0.0, 1.0), seed, kind.z, side, other);
        return middle + (side * cos(angle) + other * sin(angle)) * high * lineStart.w;
      }
      void main() {
        float u = position.x, near = 0.5 / ${SEGMENTS.toFixed(1)};
        vec2 head = currentHead(lineEnd.w, kind.z, uClock);
        float t = kind.x < 0.5 ? head.x + (u - 0.5) * uLength : head.x + (kind.y < 0.5 ? 0.5 : -0.32) * uLength;
        vec4 at = modelViewMatrix * vec4(place(u, head.x), 1.0), before = modelViewMatrix * vec4(place(u - near, head.x), 1.0), after = modelViewMatrix * vec4(place(u + near, head.x), 1.0);
        vec3 side = cross(after.xyz - before.xyz, at.xyz);
        float wide = lineStart.w * ${THICK.toFixed(2)}, least = ${LEAST_WIDTH.toFixed(4)} * -at.z;
        at.xyz += side / max(length(side), 1e-9) * position.y * max(wide, least) * (1.0 + 2.0 * step(1.5, head.y));
        float shown = smoothstep(0.0, 0.03, t) * (1.0 - smoothstep(0.97, 1.0, t)) * (kind.x < 0.5 ? pow(sin(3.14159 * u), 0.7) : 0.85);
        // It breaks up along its length and flares anew at every jump.
        float lively = 0.25 + 1.5 * pow(valueNoise(vec3(u * 9.0, floor(uClock * 22.0) * 0.7, lineEnd.w * 30.0 + kind.y * 11.0)), 1.6);
        vRibbon = vec2(position.y, shown * head.y * lively * min(1.0, wide / least));
        gl_Position = projectionMatrix * at;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      uniform float uBrightness, uPower;
      varying vec2 vRibbon;
      void main() {
        float off = vRibbon.x * vRibbon.x;
        vec3 light = (mix(uColor, vec3(1.0), 0.8 * exp(-off * 140.0)) * exp(-off * 60.0) + uColor * 0.22 * exp(-off * 5.0)) * (1.0 - off);
        gl_FragColor = vec4(light * vRibbon.y * uBrightness * (0.3 + 0.7 * uPower), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return {
    mesh, look, color, power,
    update(dt) {
      assertFrameTime(dt, 'Plasma current');
      if (!time) clock.value += dt;
    },
    dispose() { mesh.removeFromParent(); geometry.dispose(); material.dispose(); },
  };
}
