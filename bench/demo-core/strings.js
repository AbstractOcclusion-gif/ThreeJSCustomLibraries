// The strings that hold the core: wire ropes from the cable library that hum, with light running down them to the core. Plucked, a bundle
// swings and sends a bright note down.
import {Color, CylinderGeometry, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3} from 'three';
import {cableFinish} from '../../src/cable/finish.js';
import {FINISH_GLSL} from '../../src/core/surface-finish.js';
import {createPlasmaCurrent} from '../../src/plasma/index.js';
import {ANCHORS} from './layout.js';
import {METRE} from './skeleton.js';
import {LIGHT_GLSL} from './steel.js';

const SHAPE = {sides: 8, along: 24};   // of a string's tube: the strands are drawn by its shader, and it bends little
const NOTE = {seconds: 1.3, fade: .55, length: 9};   // s for a note to reach the core; 1/s the swing dies down; how short the note is
const HUM = .004, SWING = .075;                       // units: how far a string moves at rest and when plucked
const PACKET = {pace: [.16, .1], over: 1.5};           // lengths a second, and how much more for some; from one packet to the next, in lengths
// How a string runs, for its own tube and for the current round it (src/plasma/current.js, PLASMA_CURRENT_LINE).
const LINE_GLSL = /* glsl */`
uniform float uTime, uPluck[${ANCHORS.length}];
vec3 currentLine(vec3 from, vec3 to, float t, float seed, float group, out vec3 side, out vec3 other) {
  vec3 axis = normalize(to - from);
  side = normalize(cross(axis, abs(axis.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  other = cross(axis, side);
  float since = uPluck[int(group + 0.5)], swing = ${SWING} * exp(-since * ${NOTE.fade}) * smoothstep(0.0, 0.08, since);
  // Fixed at both ends: a slow first tone and a quicker second one.
  vec2 sway = vec2(sin(uTime * (1.7 + seed) + seed * 40.0), cos(uTime * (1.3 + seed) + seed * 23.0)) * ${HUM} * sin(3.14159 * t)
    + vec2(cos(since * 9.0 + seed * 0.8), sin(since * 13.0 + seed)) * swing * vec2(sin(3.14159 * t), 0.6 * sin(6.28318 * t));
  return mix(from, to, t) + side * sway.x + other * sway.y;
}
// Packets of current run down to the core. A note is a stronger one, on every string of its bundle at once.
vec2 currentHead(float seed, float group, float time) {
  float since = uPluck[int(group + 0.5)];
  if (since < ${NOTE.seconds.toFixed(2)}) return vec2(since / ${NOTE.seconds.toFixed(2)}, 2.0);
  return vec2(fract(time * (${PACKET.pace[0]} + ${PACKET.pace[1]} * seed) + seed * 7.0) * ${PACKET.over.toFixed(2)} - 0.25, 1.0);
}`;
export function createStrings(strands, light, pixel) {
  const tube = new CylinderGeometry(1, 1, 1, SHAPE.sides, SHAPE.along, true), geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', tube.getAttribute('position'));
  geometry.setAttribute('uv', tube.getAttribute('uv'));
  geometry.setIndex(tube.getIndex());
  const column = (size, read) => new InstancedBufferAttribute(new Float32Array(strands.flatMap(read)), size);
  geometry.setAttribute('from', column(4, ({a, radius}) => [a.x, a.y, a.z, radius]));
  geometry.setAttribute('to', column(4, ({b, seed}) => [b.x, b.y, b.z, seed]));
  geometry.setAttribute('bundle', column(1, ({bundle}) => [bundle]));
  geometry.instanceCount = strands.length;
  const plucks = ANCHORS.map(() => 1e3);   // s since each bundle was plucked
  const power = {value: 1};
  const rope = cableFinish({radius: strands[0].radius / METRE, finish: 'wire'});
  const material = new ShaderMaterial({
    defines: {CABLE_WIRES: 1},
    uniforms: {...light, ...rope.uniforms, uPixel: pixel, uPower: power, uPluck: {value: plucks}, uWarm: {value: new Color(0xf0a94e)}, uCool: {value: new Color(0x6fd0f0)}},
    vertexShader: /* glsl */`
      attribute vec4 from, to;
      attribute float bundle;
      uniform float uPixel;
      varying vec2 vHead;
      ${LINE_GLSL}
      ${rope.vertexDeclarations}
      varying vec3 vAt, vNormal, vViewPosition;
      varying float vAlong, vCover, vSeed, vPluck, vCool;
      void main() {
        float t = position.y + 0.5, since = uPluck[int(bundle + 0.5)], seed = to.w;
        vec3 side, other, middle = currentLine(from.xyz, to.xyz, t, seed, bundle, side, other);
        vNormal = side * position.x + other * position.z;
        vHead = currentHead(seed, bundle, uTime);
        float wide = max(from.w, 0.75 * uPixel * max(-(viewMatrix * vec4(middle, 1.0)).z, 0.0));
        vCover = from.w / wide; vAt = middle + vNormal * wide; vAlong = t; vSeed = seed; vPluck = since;
        vCool = step(1.5, mod(bundle, 3.0));
        vCableUv = vec2(uv.x, distance(from.xyz, to.xyz) * t / ${METRE.toFixed(4)});
        vec4 seen = viewMatrix * vec4(vAt, 1.0);
        vViewPosition = -seen.xyz / ${METRE.toFixed(4)};
        gl_Position = projectionMatrix * seen;
      }`,
    fragmentShader: /* glsl */`
      ${LIGHT_GLSL}
      varying vec3 vAt, vNormal, vViewPosition;
      varying float vAlong, vCover, vSeed, vPluck, vCool;
      varying vec2 vHead;
      ${FINISH_GLSL}
      ${rope.declarations}
      uniform vec3 uWarm, uCool;
      uniform float uPower;
      void main() {
        vec3 tone = mix(uWarm, uCool, vCool), view = normalize(cameraPosition - vAt);
        vec4 diffuseColor = vec4(0.48, 0.50, 0.53, 1.0);   // galvanised wire
        float roughnessFactor = 0.55, metalnessFactor = 1.0, glowing;
        vec3 normal = normalize(mat3(viewMatrix) * vNormal);
        {
          ${rope.code}
          // Light lies deep between the strands.
          glowing = mix(0.35, smoothstep(0.62, 1.0, abs(across)), seen);
        }
        vec3 n = normalize(transpose(mat3(viewMatrix)) * normal);
        float deep = glowing, rim = pow(1.0 - abs(dot(normalize(vNormal), view)), 2.0);
        vec3 color = finished(vAt, n, diffuseColor.rgb, metalnessFactor, roughnessFactor);
        // The current heats the wires as it passes: its light lies on the string under the filaments.
        float bead = (vAlong - vHead.x) / 0.11;
        color += (tone * 0.9 * deep + tone * 0.12 * rim + vec3(0.35, 0.48, 1.0) * 1.5 * (0.3 + deep) * exp(-bead * bead)) * (0.25 + 0.75 * uPower);
        float note = (vAlong - vPluck / ${NOTE.seconds.toFixed(2)}) * ${NOTE.length.toFixed(1)};
        color += (tone + 0.35) * (4.0 * exp(-note * note) + 0.8 * exp(-vPluck * 1.4));
        gl_FragColor = vec4(mix(uHaze, mix(uHaze, color, exp(-distance(vAt, cameraPosition) * 0.08)), vCover), 1.0);
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  const current = createPlasmaCurrent({
    lines: strands.map(({a, b, radius, seed, bundle}) => ({a, b, radius, seed, group: bundle})), time: light.uTime,
    line: {glsl: LINE_GLSL, uniforms: {uTime: light.uTime, uPluck: material.uniforms.uPluck}},
  });
  const from = new Vector3(), to = new Vector3();
  return {
    mesh, current,
    // The bundle nearest to a ray, or -1 when the ray passes none.
    pick(ray, reach) {
      let best = -1, least = Infinity;
      for (const {a, b, bundle} of strands) {
        const off = Math.sqrt(ray.distanceSqToSegment(a, b, from, to)) / Math.max(from.distanceTo(ray.origin), 1e-3);
        if (off < reach && off < least) { least = off; best = bundle; }
      }
      return best;
    },
    pluck(bundle) { plucks[bundle] = 0; },
    // onArrive(bundle): a note has reached the core.
    update(dt, share, onArrive) {
      power.value = current.power.value = share;
      for (let i = 0; i < plucks.length; i++) {
        const before = plucks[i];
        plucks[i] += dt;
        if (before < NOTE.seconds && plucks[i] >= NOTE.seconds) onArrive(i);
      }
    },
    dispose() { current.dispose(); tube.dispose(); geometry.dispose(); material.dispose(); },
  };
}
