// Plasma on the magnetic lines of the Sun: veils of gas that hang from arches on the spots and leak, jets that run along
// them, ground that lights up at their feet, and gas thrown up that rains down again. A jet heats the veils it passes, as the current does to the
// strings of the hollow Moon's core (demo-core/strings.js). The rain is the plasma sparks of the library.
// In radii of the Sun, round its middle.
import {Group, MathUtils, Vector3, Vector4} from 'three';
import {createPlasmaSparks} from '../../src/plasma/index.js';
import {sideways} from '../demo-core/layout.js';
import {GRAVITY, KM_S} from './body.js';
import {traceArch} from './regions.js';
import {createPaths, createVeils, hangsBelow, lengthOf, PATH} from './veils.js';

// Where lines start, round the leading spot of a region: how far from its middle (its depths), and how many on each ring.
const FEET = {rings: [.45, .8, 1.25, 1.8], many: 9};
const LEAST_HIGH = .006;                          // radii: lower arches are not worth a veil
const SHARPEST = .5;                              // radians between two places: a line that turns back harder would fold its veil
const VEILS = 2;                                  // to an arch
const JETS = {every: 2, pace: [.07, .09], over: 2.6, heat: .5, wide: .15};   // one arch in so many carries a jet; lengths a second, and how much more for some; from one jet to the next, in lengths; how much it heats the gas as it passes, over how much of the arch
const BURSTS = {perSecond: .5, heat: [.2, .5], minutes: [2, 5]};   // at the feet of arches: how often; how hot the ground gets, and for how long
export const MOST_ERUPTIONS = 3;                 // at once
const OPENS = {around: [.1, .24], left: .12};    // an eruption opens the arches this near, radii, whole and not at all; what is left of them
const SPRAY = {capacity: 2400, size: .0005, pull: GRAVITY, trail: .3, brightness: 1, count: 70, speed: 150 * KM_S, spread: .3, seconds: 20};   // as fast as real surges, under the Sun's own pull
const {randFloat} = MathUtils, f = value => value.toFixed(5);

const LINE_GLSL = /* glsl */`
uniform vec4 uOpened[${MOST_ERUPTIONS}];   // where an eruption goes on, and how far it has opened the arches there
Line lineAt(float t, float row, float seed, float owner) {
  Line line = Line(pathAt(t, row), normalize(pathAt(t + 0.03, row) - pathAt(t - 0.03, row)), vec3(0.0), vec3(0.0));
  crossed(line);
  // The whole arch sways, the more the higher.
  float free = sin(3.14159 * t);
  line.at += line.side * free * free * 0.006 * sin(uSeconds * (0.23 + 0.2 * owner) + owner * 40.0);
  return line;
}
Gas gasAt(float t, float row, float seed, float owner) {
  // A jet leaves one foot and runs to the other, then the arch rests.
  float head = fract(uSeconds * (${f(JETS.pace[0])} + ${f(JETS.pace[1])} * owner) + owner * 7.0) * ${f(JETS.over)} - 0.2, off = (t - head) / ${f(JETS.wide)};
  float jet = mod(row, ${f(JETS.every)}) < 0.5 ? exp(-off * off * (off > 0.0 ? 7.0 : 0.6)) : 0.0;
  float lives = smoothstep(-0.7, 0.6, sin(uSeconds * (0.08 + 0.08 * seed) + seed * 50.0));
  float stands = max(lives, jet);
  for (int i = 0; i < ${MOST_ERUPTIONS}; i++) stands *= 1.0 - ${f(1 - OPENS.left)} * uOpened[i].w * (1.0 - smoothstep(${OPENS.around.map(f).join(', ')}, distance(normalize(pathAt(0.5, row)), uOpened[i].xyz)));
  return Gas(${f(JETS.heat)} * jet, stands, 0.0, 1.0, 0.0);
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
  const veils = createVeils({
    paths, glsl: LINE_GLSL, uniforms: {uOpened, tNoise, uExposure, uSeconds: seconds, uPower: power},
    veils: arches.flatMap(({path, high, seed}, row) => Array.from({length: VEILS}, (_, k) => ({row, seed: (seed + k * .37) % 1, hangs: hangsBelow(high), long: lengthOf(path), owner: seed}))),
  });
  const spray = createPlasmaSparks({capacity: SPRAY.capacity, floor: 1, size: SPRAY.size, pull: SPRAY.pull, trail: SPRAY.trail, brightness: SPRAY.brightness});
  group.add(veils.mesh, spray.mesh);
  const from = new Vector3(), to = new Vector3();
  let owed = 0;
  // At the foot of an arch: the ground lights up, and gas that leaves the way the arch does.
  function burst() {
    const {path} = arches[MathUtils.randInt(0, arches.length - 1)], end = Math.random() < .5, foot = end ? path.at(-1) : path[0], next = end ? path.at(-4) : path[3];
    from.copy(foot);
    surface.flare(from, {heat: randFloat(...BURSTS.heat), minutes: randFloat(...BURSTS.minutes)});
    spray.burst(from, to.copy(next).sub(foot).normalize(), {count: SPRAY.count, speed: SPRAY.speed, spread: SPRAY.spread, seconds: SPRAY.seconds});
  }
  return {
    group, arches, spray, opened: uOpened.value,
    // 0: none; 1: as built.
    set strength(value) { power.value = value; group.visible = value > 0; },
    update(dt) {
      if (!group.visible) return;
      seconds.value += dt;
      for (owed += dt * BURSTS.perSecond * power.value; owed >= 1; owed--) burst();
      spray.update(dt);
    },
    dispose() {
      for (const part of [spray, paths.texture, veils]) part.dispose();
    },
  };
}
