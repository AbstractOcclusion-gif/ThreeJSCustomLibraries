// Plasma on the magnetic lines of the Sun: arches that come up on the spots, live and go (arch-life.js), veils of gas that hang
// from them and leak, jets that run along them, ground that lights up at their feet. A jet heats the veils it passes, as the
// current does to the strings of the hollow Moon's core (demo-core/strings.js). In radii of the Sun, round its middle.
import {DataTexture, FloatType, Group, MathUtils, RGBAFormat, Vector3, Vector4} from 'three';
import {sideways} from '../demo-core/layout.js';
import {createArchLife} from './arch-life.js';
import {traceArch} from './regions.js';
import {createPaths, createVeils, hangsBelow, lengthOf, PATH} from './veils.js';

// Where lines start, round the leading spot of a region: how far from its middle (its depths), and how many on each ring.
const FEET = {rings: [.45, .8, 1.25, 1.8], many: 9};
const LEAST_HIGH = .006;                          // radii: lower arches are not worth a veil
const SHARPEST = .5;                              // radians between two places: a line that turns back harder would fold its veil
const VEILS = 2;                                  // to an arch
const JETS = {every: 2, pace: [.07, .09], over: 2.6, heat: .5, wide: .15};   // one arch in so many carries a jet; lengths a second, and how much more for some; from one jet to the next, in lengths; how much it heats the gas as it passes, over how much of the arch
const FEET_MEET = .3;                            // of the way apart its feet stand when it comes up: they part as it rises
const BURSTS = {born: .12, goes: .25, heat: [.2, .5], minutes: [2, 5]};   // share of arches that light up the ground when they come up and when they go; how hot the ground gets, and for how long
export const MOST_ERUPTIONS = 3;                 // at once
const OPENS = {around: [.1, .24], left: .12, shakes: .3};    // an eruption opens the arches this near, radii, whole and not at all; what is left of them; how far it makes them sway, of their height
const LIFE_TEXELS = 3;
const {randFloat} = MathUtils, f = value => value.toFixed(5);

const LINE_GLSL = /* glsl */`
uniform vec4 uOpened[${MOST_ERUPTIONS}];   // where an eruption goes on, and how far it has opened the arches there
uniform highp sampler2D tLives;           // for each arch: grown, there, torn, run down; wave and its phase; the way up between its feet, and its height
vec4 lifeOf(float row, int i) { return texelFetch(tLives, ivec2(i, int(row + 0.5)), 0); }
// As far as it has grown: up from the ground, and its feet apart.
vec3 grownAt(float t, float row, float grown, vec3 middle) {
  vec3 p = pathAt(t, row);
  float high = length(p);
  return normalize(mix(middle, p / high, mix(${f(FEET_MEET)}, 1.0, min(grown, 1.0)))) * (1.0 + (high - 1.0) * grown);
}
Line lineAt(float t, float row, float seed, float owner) {
  float grown = lifeOf(row, 0).x;
  vec4 wave = lifeOf(row, 1), middle = lifeOf(row, 2);
  Line line = Line(grownAt(t, row, grown, middle.xyz), normalize(grownAt(t + 0.03, row, grown, middle.xyz) - grownAt(t - 0.03, row, grown, middle.xyz)), vec3(0.0), vec3(0.0));
  crossed(line);
  // It sways as a string that is plucked, whole and in two halves, and its veils not quite together.
  float free = sin(3.14159 * t), late = wave.y - seed * 0.7;
  line.at += (line.side * (free * sin(late) + 0.45 * sin(6.28318 * t) * sin(late * 1.9 + owner * 9.0)) + line.other * 0.35 * free * sin(late * 1.3 + owner * 5.0)) * wave.x * middle.w * grown;
  return line;
}
Gas gasAt(float t, float row, float seed, float owner) {
  vec4 life = lifeOf(row, 0);
  if (life.y <= 0.0) return Gas(0.0, 0.0, 0.0, 0.0, 0.0);
  // A jet leaves one foot and runs to the other, then the arch rests.
  float head = fract(uSeconds * (${f(JETS.pace[0])} + ${f(JETS.pace[1])} * owner) + owner * 7.0) * ${f(JETS.over)} - 0.2, off = (t - head) / ${f(JETS.wide)};
  float jet = mod(row, ${f(JETS.every)}) < 0.5 ? exp(-off * off * (off > 0.0 ? 7.0 : 0.6)) : 0.0, half_ = t - 0.5;
  // As it goes its top runs empty first.
  float stands = life.y * (1.0 - 0.8 * smoothstep(0.0, 0.7, life.z) * exp(-half_ * half_ * 22.0));
  for (int i = 0; i < ${MOST_ERUPTIONS}; i++) stands *= 1.0 - ${f(1 - OPENS.left)} * uOpened[i].w * (1.0 - smoothstep(${OPENS.around.map(f).join(', ')}, distance(lifeOf(row, 2).xyz, uOpened[i].xyz)));
  return Gas(${f(JETS.heat)} * jet, stands, life.z, min(life.x, 1.0), bothWays(t, life.w));
}`;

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

export function createPlasmaArches(surface) {
  const {charges, uniforms: {tNoise, uExposure}} = surface, uOpened = {value: Array.from({length: MOST_ERUPTIONS}, () => new Vector4())};
  const arches = createArches(charges), group = new Group(), seconds = {value: 0}, power = {value: 1}, paths = createPaths(arches.length);
  arches.forEach(({path}, row) => paths.write(row, path));
  const lives = arches.map(({high}) => createArchLife(high)), middles = arches.map(({path}) => new Vector3().addVectors(path[0], path.at(-1)).normalize());
  const data = new Float32Array(arches.length * LIFE_TEXELS * 4), tLives = new DataTexture(data, LIFE_TEXELS, arches.length, RGBAFormat, FloatType);
  arches.forEach(({high}, row) => data.set([...middles[row], high], (row * LIFE_TEXELS + 2) * 4));
  const veils = createVeils({
    paths, glsl: LINE_GLSL, uniforms: {uOpened, tLives: {value: tLives}, tNoise, uExposure, uSeconds: seconds, uPower: power},
    veils: arches.flatMap(({path, high, seed}, row) => Array.from({length: VEILS}, (_, k) => ({row, seed: (seed + k * .37) % 1, hangs: hangsBelow(high), long: lengthOf(path), owner: seed}))),
  });
  group.add(veils.mesh);
  const from = new Vector3();
  // The ground lights up at a foot of an arch.
  function burst({path}, {grown}, middle) {
    from.lerpVectors(middle, Math.random() < .5 ? path.at(-1) : path[0], MathUtils.lerp(FEET_MEET, 1, Math.min(grown, 1))).normalize();
    surface.flare(from, {heat: randFloat(...BURSTS.heat), minutes: randFloat(...BURSTS.minutes)});
  }
  return {
    group, arches, lives, opened: uOpened.value,
    // 0: none; 1: as built.
    set strength(value) { power.value = value; group.visible = value > 0; },
    // Something goes off at `place`: the arches round it sway, the nearer the more.
    shake(place) { lives.forEach((life, row) => life.shake(OPENS.shakes * (1 - MathUtils.smoothstep(middles[row].distanceTo(place), 0, OPENS.around[1])))); },
    update(dt) {
      if (!group.visible) return;
      seconds.value += dt;
      lives.forEach((life, row) => {
        const event = life.step(dt);
        if (event && Math.random() < BURSTS[event] * power.value) burst(arches[row], life, middles[row]);
        data.set([life.grown, life.there, life.torn, life.drained, life.wave, life.phase], row * LIFE_TEXELS * 4);
      });
      tLives.needsUpdate = true;
    },
    dispose() {
      for (const part of [paths.texture, tLives, veils]) part.dispose();
    },
  };
}
