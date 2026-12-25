// Draws the eruptions of the Sun: an arch that swells on the magnetic lines, is flung up, waves, and falls back, fades or
// bursts in a bubble of plasma. How each one moves is in eruption.js; its veils and sparks are those of the arches.
// In radii of the Sun, round its middle.
import {AdditiveBlending, DoubleSide, Group, MathUtils, Mesh, ShaderMaterial, SphereGeometry, Vector3, Vector4} from 'three';
import {MOST_ERUPTIONS as SLOTS} from './arches.js';
import {KM_S} from './body.js';
import {createEruption, ENDS, RISE} from './eruption.js';
import {TONE_GLSL} from './surface.js';
import {createPaths, createVeils, hangsBelow} from './veils.js';

const STARTS = {first: 2, every: 9, again: 1};    // minutes to the first one, between two, and until the next try when there was no place
const BASE = {high: [.012, .09], apart: .24, shows: .006};   // arches it can swell from, by their height; radii between two eruptions; radii over which it comes into sight
const ROPE = {veils: 5, wide: .075, winds: 6, heat: -.3};     // veils wound round its middle line; how far out, of its height; radians from foot to foot; less heat in each, as they lie over one another
const BULGE = 1.3;                                // how much wider its top gets than its feet are apart, when it stands tall
const LONG = .5, HANGS = .11;                     // length its gas is drawn for; height its veils hang for, when it stands highest
const LANDS = {bursts: 6, sparks: 45, speed: 60 * KM_S, spread: .7, seconds: 9, heat: .55, minutes: 8};   // where it comes down: places along it, what is thrown up at each, how hot the ground gets there and for how long
const RIBBONS = {along: 3, apart: .014, heat: .8, minutes: 14, wide: .009};   // the ground lights up on both sides of what is flung up: places on each side, how far apart
const SHELL = {sides: [72, 44], heat: .9, least: 1e-3, rises: .05, streaks: [1.5, .22]};   // the bubble: pieces; heat; smallest worth drawing, radii; height over which it comes out of the ground; grain of its gas round it and up it, repeats of the noise
const UP = new Vector3(0, 0, 1);
const f = value => value.toFixed(5), {randInt, randFloat} = MathUtils;

const LINE_GLSL = /* glsl */`
uniform vec4 uShape[${SLOTS}];    // height, wave, phase of the wave, turn of the top
uniform vec4 uGas[${SLOTS}];      // more heat, torn, run down the legs, how much is there
uniform vec4 uMiddle[${SLOTS}];   // way up in the middle between its feet; height of the arch it swells from
vec3 middleLine(float t, float row) {
  int i = int(row + 0.5);
  vec4 shape = uShape[i];
  vec3 base = pathAt(t, row), up = uMiddle[i].xyz, foot = pathAt(0.0, row), chord = (pathAt(1.0, row) - foot) * 0.5, way = normalize(base);
  float along = clamp(t, 0.0, 1.0) * 3.14159, free = sin(along), half_ = max(length(chord), 1e-4), leaves = smoothstep(0.0, 1.4, shape.x / half_);
  // Low, it lies on the line of the field it swells from. Flung up, it is a round loop, wider at its top than at its feet.
  vec3 off = mix(way - up * dot(way, up), -chord * cos(along) * (1.0 + ${f(BULGE)} * free * free * min(shape.x / half_, 2.5) / 2.5), leaves);
  float high = shape.x * mix(max(length(base) - 1.0, 0.0) / uMiddle[i].w, free, leaves), turn = shape.w * free * free * leaves;
  off = off * cos(turn) + cross(up, off) * sin(turn);
  vec3 across = cross(chord / half_, up);
  float sway = shape.y * shape.x * free;
  return normalize(up + off) * (1.0 + high) + (across * sin(along * 4.0 - shape.z) + up * 0.6 * sin(along * 3.0 - shape.z * 0.8)) * sway;
}
Line lineAt(float t, float row, float seed, float owner) {
  Line line = Line(middleLine(t, row), normalize(middleLine(t + 0.02, row) - middleLine(t - 0.02, row)), vec3(0.0), vec3(0.0));
  crossed(line);
  float winds = seed * 6.2832 + t * ${f(ROPE.winds)} + uShape[int(row + 0.5)].w * 2.0, free = sin(3.14159 * t);
  line.at += (line.side * cos(winds) + line.other * sin(winds)) * uShape[int(row + 0.5)].x * ${f(ROPE.wide)} * free * free;
  return line;
}
Gas gasAt(float t, float row, float seed, float owner) {
  vec4 gas = uGas[int(row + 0.5)];
  float half_ = t - 0.5, empties = 1.0 - smoothstep(0.0, 0.6, gas.y) * 0.45 * exp(-half_ * half_ * 30.0);   // the top runs empty first
  return Gas(${f(ROPE.heat)} + gas.x, gas.w * empties, gas.y, min(uShape[int(row + 0.5)].x / ${f(HANGS)}, 1.0), sign(half_) * gas.z * min(abs(half_) * 8.0, 1.0));
}`;

function createShell({tNoise, uExposure, uEye}, seconds) {
  const uniforms = {tNoise, uExposure, uEye, uSeconds: seconds, uTorn: {value: 0}, uThere: {value: 0}, uSeed: {value: 0}};
  const mesh = new Mesh(new SphereGeometry(1, ...SHELL.sides), new ShaderMaterial({
    uniforms, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false,
    vertexShader: /* glsl */`
      precision highp sampler3D;
      uniform sampler3D tNoise;
      uniform float uSeconds, uTorn, uSeed;
      uniform vec3 uEye;
      varying vec3 vWay, vNormal_, vAt;
      varying float vHigh;
      void main() {
        // A skin of plasma that gives way here and there, the more the further it bursts.
        float dents = texture(tNoise, position * 0.21 + uSeed + uSeconds * 0.004).r - 0.5;
        vec3 p = position * (1.0 + dents * (0.55 + 0.9 * uTorn));
        vWay = position;
        vNormal_ = normalMatrix * normalize(position);
        vec4 at = modelViewMatrix * vec4(p, 1.0);
        vAt = at.xyz;
        vHigh = length((modelMatrix * vec4(p, 1.0)).xyz + uEye) - 1.0;
        gl_Position = projectionMatrix * at;
      }`,
    fragmentShader: /* glsl */`
      precision highp sampler3D;
      uniform sampler3D tNoise;
      uniform float uSeconds, uTorn, uThere, uSeed, uExposure;
      varying vec3 vWay, vNormal_, vAt;
      varying float vHigh;
      ${TONE_GLSL}
      void main() {
        // Thin gas: bright only where the eye looks along the skin.
        float faces = abs(dot(normalize(vNormal_), normalize(vAt))), skin = 0.07 + 0.75 * pow(1.0 - faces, 3.0);
        // Threads that run up over it, folded by a slower noise.
        float folds = texture(tNoise, vWay * 0.3 - uSeed + uSeconds * 0.006).r;
        vec3 grain = vWay * vec3(${f(SHELL.streaks[0])}, ${f(SHELL.streaks[0])}, ${f(SHELL.streaks[1])}) + uSeed + folds * 0.25;
        float thread = texture(tNoise, grain + vec3(0.0, 0.0, uSeconds * 0.012)).r, gas = mix(folds, texture(tNoise, vWay * 0.62 + uSeed).r, 0.4) * 0.65 + thread * 0.35;
        // Holes open and grow, with hot rims. The skin is thin in places from the start.
        float rest = gas - (uTorn * 0.85 + 0.08), whole = smoothstep(0.0, 0.05 + 0.25 * (1.0 - uTorn), rest), rim = whole * (1.0 - smoothstep(0.02, 0.12, rest)) * smoothstep(0.0, 0.15, uTorn);
        float heat = (skin * (0.1 + 1.9 * thread * thread * 2.0) + (rim * 0.75 + uTorn * thread * 0.25)) * whole * ${f(SHELL.heat)} * uThere * smoothstep(0.0, ${f(SHELL.rises)}, vHigh) * (1.0 - uTorn * uTorn * 0.6);
        gl_FragColor = vec4(tone(min(heat, 0.95)) * uExposure, 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.visible = false;
  return {mesh, uniforms, dispose() { mesh.geometry.dispose(); mesh.material.dispose(); }};
}

// Uses the lines and sparks of createPlasmaArches(), and lights up the ground of createSurface().
export function createEruptions({arches, spray, opened}, surface) {
  const {uniforms} = surface, {tNoise, uExposure, uEye} = uniforms, group = new Group(), seconds = {value: 0}, paths = createPaths(SLOTS);
  const vectors = () => ({value: Array.from({length: SLOTS}, () => new Vector4())}), uShape = vectors(), uGas = vectors(), uMiddle = vectors();
  const can = arches.filter(({high}) => high > BASE.high[0] && high < BASE.high[1]);
  const rope = createVeils({
    paths, glsl: LINE_GLSL, uniforms: {tNoise, uExposure, uSeconds: seconds, uPower: {value: 1}, uShape, uGas, uMiddle},
    veils: Array.from({length: SLOTS * ROPE.veils}, (_, i) => ({row: Math.floor(i / ROPE.veils), seed: (i % ROPE.veils) / ROPE.veils, hangs: hangsBelow(HANGS), long: LONG, owner: 0})),
  });
  const slots = Array.from({length: SLOTS}, (_, i) => ({i, eruption: null, arch: null, middle: new Vector3(), shell: createShell(uniforms, seconds)}));
  group.add(rope.mesh, ...slots.map(({shell}) => shell.mesh));
  rope.mesh.visible = false;
  const at = new Vector3(), to = new Vector3(), options = {often: 1};
  let wait = STARTS.first, turn = 0;

  // Where the eye can see it, away from the others. Returns null when there is no such place.
  function start(end = ENDS[turn % ENDS.length]) {
    const slot = slots.find(({eruption}) => !eruption);
    const free = can.filter(({path}) => path[0].dot(uEye.value) > 1 && !slots.some(({eruption, middle}) => eruption && middle.distanceTo(path[0]) < BASE.apart));
    if (!slot || !free.length) return null;
    turn++;
    slot.arch = free[randInt(0, free.length - 1)];
    slot.eruption = createEruption(end);
    slot.middle.addVectors(slot.arch.path[0], slot.arch.path.at(-1)).normalize();
    slot.shell.uniforms.uSeed.value = Math.random();
    paths.write(slot.i, slot.arch.path);
    uMiddle.value[slot.i].set(...slot.middle, slot.arch.high);
    return slot;
  }
  const happens = {
    flung({arch: {path}, middle}) {
      for (const foot of [path[0], path.at(-1)]) for (let k = 0; k < RIBBONS.along; k++) {
        to.subVectors(path.at(-1), path[0]).cross(middle).setLength((k - (RIBBONS.along - 1) / 2) * RIBBONS.apart || 1e-6);
        surface.flare(at.copy(foot).add(to).normalize(), RIBBONS);
      }
    },
    landed({arch: {path}}) {
      for (let k = 0; k < LANDS.bursts; k++) {
        at.copy(path[Math.round((k + .5) / LANDS.bursts * (path.length - 1))]).normalize();
        spray.burst(at, to.copy(at), {count: LANDS.sparks, speed: LANDS.speed, spread: LANDS.spread, seconds: LANDS.seconds});
        surface.flare(at, LANDS);
      }
    },
  };
  function show(slot) {
    const {i, eruption: it, middle, shell} = slot;
    opened[i].set(...middle, it ? MathUtils.smoothstep(it.high, .02, .06) * (1 - it.torn) : 0);
    if (!it) { uGas.value[i].set(0, 1, 0, 0); shell.mesh.visible = false; return; }
    uShape.value[i].set(it.high, it.wave, it.phaseOfWave, it.writhe);
    uGas.value[i].set(it.heat, it.torn, it.drained, MathUtils.smoothstep(it.high, RISE.from, RISE.from + BASE.shows));
    const {high, there, torn, fell} = it.bubble;
    shell.mesh.visible = there > 0 && torn < 1 && high > SHELL.least;
    // It sits on the Sun like a dome that swells: its middle rises with it, and what is left of it falls.
    shell.mesh.position.copy(middle).multiplyScalar(1 + high * .45 - fell);
    shell.mesh.scale.setScalar(high * .55);
    shell.mesh.quaternion.setFromUnitVectors(UP, middle);
    shell.uniforms.uThere.value = there;
    shell.uniforms.uTorn.value = torn;
  }
  return {
    group, options, slots, start,
    // often: how many times as often as built; 0: no new ones.
    update(dt) {
      seconds.value += dt;
      wait -= dt * options.often;
      if (wait <= 0) wait = start() ? STARTS.every * randFloat(.6, 1.4) : STARTS.again;
      for (const slot of slots) {
        if (slot.eruption) {
          const event = slot.eruption.step(dt);
          happens[event]?.(slot);
          if (slot.eruption.over) slot.eruption = null;
        }
        show(slot);
      }
      rope.mesh.visible = slots.some(({eruption}) => eruption);
    },
    dispose() {
      paths.texture.dispose();
      rope.dispose();
      for (const {shell} of slots) shell.dispose();
    },
  };
}
