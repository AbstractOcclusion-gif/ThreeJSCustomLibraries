// Plasma on the magnetic lines of the Sun: arches and columns that come up on the spots, live and go (arch-life.js), veils of gas that hang
// from them and leak, jets that run along them, ground that lights up at their feet. A jet heats the veils it passes, as the
// current does to the strings of the hollow Moon's core (demo-core/strings.js). In radii of the Sun, round its middle.
import {DataTexture, FloatType, Group, MathUtils, RGBAFormat, Vector3, Vector4} from 'three';
import {sideways} from '../demo-core/layout.js';
import {KM_S} from './body.js';
import {createArchLife} from './arch-life.js';
import {traceArch} from './regions.js';
import {createVeils, DROPS, FALLS, hangsBelow, lengthOf, PATH} from './veils.js';

// Where lines start, round the leading spot of a region: how far from its middle (its depths), and how many on each ring.
// strays: how far a foot is off its place, each way: of the gap to the next on its ring, and of its ring's distance. Without it
// the feet stood on rings at even angles.
const FEET = {rings: [.45, .8, 1.25, 1.8, 2.5], many: 11, strays: [1, .5]};
// Away from the spots, all over the Sun: lone ones on weak fields. How many; how far apart their feet and how high, radii;
// strays: radians across within which each is off its place on the even spiral, .34 from one to the next.
const QUIET = {many: 110, far: [.018, .06], high: [.012, .075], strays: .5};
const LEAST_HIGH = .006;                          // radii: lower arches are not worth a veil
const SHARPEST = .5;                              // radians between two places: a line that turns back harder would fold its veil
const VEILS = 2;                                  // to an arch
const GOLDEN = .618;                              // times a count, its fraction never falls into step
const JETS = {every: 2, picks: 13, fires: .6, pace: [.07, .09], over: 2.6, heat: .5, wide: .15, measured: [70 * KM_S, 200 * KM_S]};   // one arch in so many carries a jet: which, by the fraction of its seed times `picks`; share of its turns in which it fires, so that it does not tick as a clock; lengths a second, and how much more for some; from one jet to the next, in lengths; how much it heats the gas as it passes, over how much of the arch; measured: how fast real gas runs along an arch, radii a minute (docs/Sun-study.md, part 1)
// tall was 3.5: an arch so much higher than wide is a hairpin, and its two sides stood as straight as rays.
const PLUME = {column: [1.3, .2], tall: 1.4, body: .62};    // height of a column, of the field line it stands for and at most in radii; how wide it is, of the veil of an arch; an arch is at most so many times as high as a round one
// The waves of the arcs in the hollow Moon's core (src/plasma/arcs.js): how many along it, their share, how fast they run. They
// die out at a foot that stands: over how much of its length.
const WAVES = [[1.15, .62, 1.3], [2.4, .3, 2.6], [3.7, .08, 4.1]], CALM = .24;
// A real arch sways as a whole, as a string plucked once: half a wave with both feet still, a quarter for a column. across, along:
// its share out of its plane and in it; turns: of the phase, as the first of WAVES, which gives the measured 5 to 10 minutes.
const SWING = {across: 1, along: .25, turns: WAVES[0][2]};
// The head of a blast of gas (arch-life.js): soft: how far ahead of it the gas thins out, of the arch's length; long: how far
// behind it glows; heat: how much hotter it is; swells: how much further its veil hangs there.
// ahead: how much gas there is ahead of the head: too little to see, but not none. A veil throws a corner without gas off the
// screen (veils.js), which is right for a whole plume; with gas on one corner of a piece and none on the next, the piece was
// drawn as a long straight streak from the arch to the top right of the screen.
// tail: how much gas is left behind the head of an arch that is spat out: a clot, not a hose. What lands splashes back and fills
// the arch: splash.back: how far the head has run on, of its length, when that has come back to the first foot; splash.heat: of its front.
// nose: how far behind its head, in `long`, its veil hangs whole: a rounded drop, not a sail cut off at the head.
// No two are spat alike (arch-life.js, `force`). clot: how long the clot of the weakest and of the hardest is, in place of `long`;
// hard: how bright their flashes are, of those below.
const BLAST = {soft: .06, long: .22, heat: .55, swells: 1.2, ahead: 1e-4, tail: .3, nose: .5, splash: {back: .3, heat: .3}, clot: [.13, .32], hard: [.4, 1.2]};
// The burp as an arch is spat out: its foot flashes, and a thin thread flickers along the whole line ahead of the gas, as
// lightning: what heats a real arch runs down its field far faster than its gas (docs/Sun-study.md). Chosen for the look.
// lasts: until the head has come so far, of the arch's length; heat, wide: of the flash at the foot, and over how much of the arch.
// bolt: how much of a veil the thread is, how hot, how far it hangs, of a veil; radians a second it flickers with, and what is left
// between; from: how hard an arch must be spat to have one at all.
const BURP = {lasts: .15, heat: .9, wide: .1, bolt: {there: 1, heat: 1.2, thin: .06, flickers: 40, steady: .35, from: .4}};
// Where the gas lands the foot flashes: how hot, over how much of the arch, and until the head has run on so far, e times less.
const IMPACT = {heat: .8, wide: .1, lasts: .08};
const WINDS = 7;                                 // radians the two veils of a column wind round it from foot to top
const BURSTS = {born: .8, lands: .7, goes: .25, heat: [.2, .5], minutes: [2, 5]};   // share of arches that light up the ground when they come up, when their gas lands at the other foot and when they go; how hot the ground gets, and for how long
export const MOST_ERUPTIONS = 3;                 // at once
const OPENS = {around: [.1, .24], left: .12, shakes: .3};    // an eruption opens the arches this near, radii, whole and not at all; what is left of them; how far it makes them sway, of their height
// Radians between the feet of an arch at most, 209,000 km. Nine in ten are under 110,000 km; the few from one region to a far
// one left their spot nearly flat, and from near a foot they were straight lines across the picture.
const LONGEST = .3;
const SMALL = .035, HIGHEST = 1.6;                // height, radii, up to which a plume is drawn with fewer pieces; how much higher than its own height any part of it gets
const LIVELY = .35;                               // how the arches move as the page starts: 0 as measured on the Sun, 1 as first built, when they danced
const LIFE_TEXELS = 7, MOVES = 4;                // numbers of a plume, four to a texel; the first ones change
const {randFloat} = MathUtils, f = value => value.toFixed(5);

const LINE_GLSL = /* glsl */`
uniform vec4 uOpened[${MOST_ERUPTIONS}];   // where an eruption goes on, and how far it has opened the arches there
uniform highp sampler2D tLives;           // for each plume: what moves, then where it stands
uniform float uLively;                    // how it moves: 0 as measured on the Sun, 1 as built
vec4 lifeOf(float row, int i) { return texelFetch(tLives, ivec2(i, int(row + 0.5)), 0); }
// reach, bend, swell, bulge; how far it snakes, phase, how hard it is spat when it is an arch, else 0 (then, for gasAt(): how far
// the head of its gas has come, and 1 when that left from its other foot); foot and height; the way to its other
// foot and how far that is; how far it leans aside, height over that of a round arch, height of a column over its length, its length.
struct Plume {vec4 shape, wave, foot, way, stands;};
// A line of even bend: straight up at first, half a circle when its other foot has come down.
vec3 plumeAt(float t_, Plume plume, float seed) {
  float t = clamp(t_, 0.0, 1.0), bend = clamp(plume.shape.y, 0.02, 1.15), turn = 3.14159 * bend, far = plume.way.w, long_ = 1.5708 * far * plume.shape.x;
  float along = long_ * (1.0 - cos(turn * t)) / turn, tall = mix(plume.stands.z, plume.stands.y, smoothstep(0.0, 0.8, bend)) * plume.shape.z;
  float high = max(long_ * sin(turn * t) / turn * tall, 0.0), free = sin(3.14159 * t);
  along += (along - 0.5 * long_ * 2.0 / 3.14159) * plume.shape.w * free * free;
  // Waves run up it. At the top a column is free, an arch stands on both its feet.
  float size = plume.foot.w * min(plume.shape.x * 1.5, 1.0) * plume.shape.z, calm = smoothstep(0.0, ${f(CALM)}, t) * mix(1.0, smoothstep(0.0, ${f(CALM)}, 1.0 - t), smoothstep(0.5, 1.0, bend));
  vec2 snake = vec2(0.0);
${WAVES.map(([many, share, speed], i) => `  snake += ${f(share)} * sin(vec2(${f(many * Math.PI * 2)} * t - ${f(speed)} * plume.wave.y) + vec2(${f(i * 2.1)}, ${f(i * 1.3 + 1.9)}) + seed * 0.8);`).join('\n')}
  // As measured it swings as a whole instead.
  float whole = mix(sin(1.5708 * t), free, smoothstep(0.5, 1.0, bend)), swings = ${f(SWING.turns)} * plume.wave.y + seed * 6.2832;
  snake = mix(vec2(${f(SWING.along)} * sin(swings * 0.8 + 1.9), ${f(SWING.across)} * sin(swings)) * whole, snake * calm, uLively) * plume.wave.x * size;
  vec3 aside = cross(plume.way.xyz, plume.foot.xyz);
  return normalize(plume.foot.xyz + plume.way.xyz * (along + snake.x) + aside * (plume.stands.x * high + snake.y)) * (1.0 + max(high + 0.5 * snake.x * bend, 0.0));
}
Line lineAt(float t, float row, float seed, float owner) {
  vec4 one = lifeOf(row, 0), two = lifeOf(row, 1), three = lifeOf(row, 2), thrown = lifeOf(row, 3);
  Plume plume = Plume(vec4(one.x, two.zw, three.x), vec4(two.xy, three.y, 0.0), lifeOf(row, ${MOVES}), lifeOf(row, ${MOVES + 1}), lifeOf(row, ${MOVES + 2}));
  // No two that come up at one place are alike (arch-life.js, THROWS): its way is turned, its other foot nearer or farther, and it leans.
  plume.way = vec4(plume.way.xyz * cos(thrown.x) + cross(plume.way.xyz, plume.foot.xyz) * sin(thrown.x), plume.way.w * thrown.y);
  plume.stands.x += thrown.z;
  Line line = Line(plumeAt(t, plume, seed), normalize(plumeAt(t + 0.02, plume, seed) - plumeAt(t - 0.02, plume, seed)), vec3(0.0), vec3(0.0));
  // Ways across it that hold when it stands straight up. Round a column its veils wind.
  vec3 aside = cross(plume.way.xyz, plume.foot.xyz), side = normalize(aside - line.along * dot(aside, line.along)), other = cross(side, line.along);
  float winds = (1.0 - smoothstep(0.3, 0.9, plume.shape.y)) * (seed * 12.566 + t * ${f(WINDS)} + 1.4 * sin(plume.wave.y * 0.45)), c = cos(winds), s = sin(winds);
  line.side = side * c + other * s;
  line.other = other * c - side * s;
  return line;
}
Gas gasAt(float t, float row, float seed, float owner) {
  vec4 life = lifeOf(row, 0);
  if (life.y <= 0.0) return Gas(0.0, 0.0, 0.0, 0.0, 0.0);
  float arch = smoothstep(0.4, 1.0, lifeOf(row, 1).z);
  // Its gas is thrown along it: none ahead of the head, and the head is hot and heavy.
  vec4 more = lifeOf(row, 2);
  // How hard an arch is spat (more.y; 0 for other plumes): the harder, the longer its clot and the brighter its flashes.
  float spat = step(0.01, more.y), force = more.y, long_ = mix(${f(BLAST.long)}, mix(${BLAST.clot.map(f).join(', ')}, force), spat), hard = mix(${BLAST.hard.map(f).join(', ')}, force);
  float from = mix(t, 1.0 - t, more.w), ahead = more.z - from, behind = ahead / long_, filled = smoothstep(${f(-BLAST.soft)}, 0.0, ahead), blast = behind > 0.0 ? exp(-behind * behind) : 0.0;
  // It is spat out as a clot, with a burp: a flash at its foot, and lightning along its line ahead of the gas.
  float landed = spat * step(1.0, more.z), back = 1.0 - (more.z - 1.0) / ${f(BLAST.splash.back)}, burp = spat * max(1.0 - more.z / ${f(BURP.lasts)}, 0.0);
  float clot = mix(1.0, max(mix(${f(BLAST.tail)}, 1.0, blast), landed * smoothstep(back - ${f(BLAST.soft)}, back + ${f(BLAST.soft)}, from)), spat);
  float bolt = burp * smoothstep(${f(BURP.bolt.from)}, 1.0, force) * (1.0 - filled) * mix(${f(BURP.bolt.steady)}, 1.0, 0.5 + 0.5 * sin(uSeconds * ${f(BURP.bolt.flickers)} + row));
  // Where it lands that foot flashes, and what splashes back fills the arch.
  float near = from / ${f(BURP.wide)}, far_ = (1.0 - from) / ${f(IMPACT.wide)}, splash = (from - back) / ${f(BLAST.long)};
  float flash = hard * ${f(BURP.heat)} * burp * exp(-near * near) + hard * landed * (${f(IMPACT.heat)} * exp(-(more.z - 1.0) / ${f(IMPACT.lasts)} - far_ * far_) + ${f(BLAST.splash.heat)} * step(0.0, back) * exp(-splash * splash));
  // A jet leaves one foot and runs to the other, then the arch rests.
  // Built, it crosses any arch in the same time; measured, it runs at the speed of real gas, so a long arch takes it longer.
  float often = mix(mix(${JETS.measured.map(f).join(', ')}, owner) / (max(lifeOf(row, ${MOVES + 2}).w, 1e-4) * ${f(JETS.over)}), ${f(JETS.pace[0])} + ${f(JETS.pace[1])} * owner, uLively);
  float turns = uSeconds * often + owner * 7.0, head = fract(turns) * ${f(JETS.over)} - 0.2, off = (t - head) / ${f(JETS.wide)};
  // Not every arch carries one, and not in every turn.
  float fires = step(fract(owner * ${f(JETS.picks)}), ${f(1 / JETS.every)}) * step(fract(floor(turns) * ${f(GOLDEN)} + owner * 3.0), ${f(JETS.fires)});
  float jet = fires * exp(-off * off * (off > 0.0 ? 7.0 : 0.6)), half_ = t - 0.5;
  // As it goes its top runs empty first.
  float stands = life.y * (1.0 - 0.8 * arch * smoothstep(0.0, 0.7, life.z) * exp(-half_ * half_ * 22.0));
  for (int i = 0; i < ${MOST_ERUPTIONS}; i++) stands *= 1.0 - ${f(1 - OPENS.left)} * uOpened[i].w * (1.0 - smoothstep(${OPENS.around.map(f).join(', ')}, distance(lifeOf(row, ${MOVES}).xyz, uOpened[i].xyz)));
  // A veil tapers to both its ends; a column is widest low down and thins out towards its top.
  float free = sin(3.14159 * t), body = ${f(PLUME.body)} * smoothstep(0.0, 0.25, t) * (1.0 - 0.6 * t) / max(free * free, 0.06);
  return Gas(${f(JETS.heat)} * jet + ${f(BLAST.heat)} * blast + flash + ${f(BURP.bolt.heat)} * bolt, stands * max(filled * clot, max(${f(BLAST.ahead)}, ${f(BURP.bolt.there)} * bolt)), life.z, min(life.x, 1.0) * mix(body, 1.0, arch) * (1.0 + ${f(BLAST.swells)} * blast) * mix(1.0, mix(${f(BURP.bolt.thin)}, 1.0, smoothstep(${f(-BLAST.soft)}, ${f(BLAST.nose)} * long_, ahead)), spat), mix(-life.w, bothWays(t, life.w), arch));
}`;

// The hardest turn on a path, radians.
const sharpest = path => Math.max(...path.slice(1, -1).map((p, i) => p.clone().sub(path[i]).angleTo(path[i + 2].clone().sub(p))));

// Every arch as {path: [Vector3], high, seed}.
export function createArches(charges, random = Math.random) {
  const arches = [];
  for (const {at, depth} of charges.filter(charge => charge.leading)) {
    const up = at.clone().normalize(), [one, two] = sideways(up);
    FEET.rings.forEach((ring, r) => {
      for (let i = 0; i < FEET.many; i++) {
        const angle = (i + r * .5 + (random() - .5) * FEET.strays[0]) / FEET.many * Math.PI * 2, far = ring * depth * (1 + (random() - .5) * FEET.strays[1]);
        const from = up.clone().addScaledVector(one, Math.cos(angle) * far).addScaledVector(two, Math.sin(angle) * far);
        const path = traceArch(charges, from, PATH.points);
        if (!path) continue;
        const high = Math.max(...path.map(p => p.length())) - 1;
        if (high > LEAST_HIGH && sharpest(path) < SHARPEST && path[0].angleTo(path.at(-1)) < LONGEST) arches.push({path, high, seed: arches.length * GOLDEN % 1});
      }
    });
  }
  return arches;
}

// Spread evenly over the ball, each turned its own way.
export function createQuietArches(random = Math.random) {
  return Array.from({length: QUIET.many}, (_, i) => {
    const z = 1 - (i + .5) / QUIET.many * 2, round = i * 2.39996, up = new Vector3(Math.cos(round) * Math.sqrt(1 - z * z), Math.sin(round) * Math.sqrt(1 - z * z), z);
    const [east, north] = sideways(up);
    up.addScaledVector(east, (random() - .5) * QUIET.strays).addScaledVector(north, (random() - .5) * QUIET.strays).normalize();
    const [one, two] = sideways(up), turn = random() * Math.PI * 2, along = one.multiplyScalar(Math.cos(turn)).addScaledVector(two, Math.sin(turn));
    const half = MathUtils.lerp(...QUIET.far, random()) / 2, high = MathUtils.lerp(...QUIET.high, random() ** 2);
    const path = Array.from({length: PATH.points}, (_, k) => { const angle = k / (PATH.points - 1) * Math.PI; return up.clone().addScaledVector(along, -half * Math.cos(angle)).setLength(1 + high * Math.sin(angle)); });
    return {path, high, seed: random()};
  });
}

// Where a plume stands, for the shader: its foot and height; the way along the ground to its other foot, and how far; how far it
// leans aside for its height; its height over that of a round arch; the height of its column over its length; its length.
function standing({path, high}) {
  const foot = path[0].clone().normalize(), end = path.at(-1).clone().normalize(), way = end.divideScalar(end.dot(foot)).sub(foot), far = way.length();
  way.normalize();
  const top = path.reduce((best, p) => p.lengthSq() > best.lengthSq() ? p : best), leans = top.clone().normalize().dot(new Vector3().crossVectors(way, foot)) / high;
  return [...foot, high, ...way, far, leans, Math.min(high / (far / 2), PLUME.tall), Math.min(high * PLUME.column[0], PLUME.column[1]) / (Math.PI / 2 * far), lengthOf(path)];
}

const foot = new Vector3(), way = new Vector3(), aside = new Vector3();
// Where the other foot of a plume is in this life of it, into `out`: its way turned and stretched as the shader does (lineAt).
export function farFoot({path}, {turn, span}, out) {
  foot.copy(path[0]).normalize();
  way.copy(path.at(-1)).normalize();
  way.divideScalar(way.dot(foot)).sub(foot);
  const far = way.length() * span;
  aside.crossVectors(way.normalize(), foot);
  return out.copy(foot).addScaledVector(way, Math.cos(turn) * far).addScaledVector(aside, Math.sin(turn) * far).normalize();
}

export function createPlasmaArches(surface) {
  const {charges, uniforms: {tNoise, uExposure, uEye}} = surface, uOpened = {value: Array.from({length: MOST_ERUPTIONS}, () => new Vector4())}, shade = {value: 1}, falls = {value: FALLS}, drops = {value: DROPS}, lively = {value: LIVELY}, options = {many: 1};
  const arches = [...createArches(charges), ...createQuietArches()], group = new Group(), seconds = {value: 0}, power = {value: 1};
  const lives = arches.map(({high}) => createArchLife(high)), data = new Float32Array(arches.length * LIFE_TEXELS * 4), tLives = new DataTexture(data, LIFE_TEXELS, arches.length, RGBAFormat, FloatType);
  arches.forEach((arch, row) => data.set(standing(arch), (row * LIFE_TEXELS + MOVES) * 4));
  // Small ones are most of them, and need fewer pieces.
  const veils = [PATH.coarse, PATH.fine].map(pieces => createVeils({
    pieces, glsl: LINE_GLSL, uniforms: {uOpened, tLives: {value: tLives}, tNoise, uExposure, uEye, uShade: shade, uFalls: falls, uDrops: drops, uLively: lively, uSeconds: seconds, uPower: power},
    veils: arches.flatMap(({path, high, seed}, row) => (high < SMALL) === (pieces === PATH.coarse) ? Array.from({length: VEILS}, (_, k) => ({row, seed: (seed + k * .37) % 1, hangs: hangsBelow(high), long: lengthOf(path), owner: seed})) : []),
  }));
  group.add(...veils.map(({mesh}) => mesh));
  // How far round the Sun, radians, each can be from the eye's horizon and still show over it.
  const peeks = arches.map(({path, high}) => Math.acos(1 / (1 + high * HIGHEST)) + HIGHEST * Math.max(...path.map(p => p.angleTo(path[0]))));
  const from = new Vector3(), other = new Vector3();
  // The ground lights up at a foot of it: where the gas of an arch leaves and where it lands, else at either foot.
  function burst(arch, life, event) {
    const {path} = arch, {kind, bend, back} = life;
    farFoot(arch, life, other);
    if (kind === 'arch' && event !== 'goes') from.copy((event === 'lands') === back ? path[0] : other);
    else from.copy(bend > .9 && Math.random() < .5 ? other : path[0]);
    surface.flare(from, {heat: randFloat(...BURSTS.heat), minutes: randFloat(...BURSTS.minutes)});
  }
  return {
    group, arches, lives, opened: uOpened.value,
    shade,   // {value}: how dark the gas is before the Sun: 0 not at all, 1 as measured. The eruptions share it
    drops,   // {value}: how much drops run down the strands that leak: 0 none, as before. The eruptions share it
    falls,   // {value}: how far the leaking edge of a veil turns straight down: 0 not at all, 1 wholly. The eruptions share it
    lively,  // {value}: how the arches move: 0 as measured on the Sun (they swing as a whole, a hundredth of their length, and jets run at 70 to 200 km/s), 1 as built
    options, // many: share of the places that carry a plume, 1 as built. The Sun shows far fewer at once
    // 0: none; 1: as built.
    set strength(value) { power.value = value; group.visible = value > 0; },
    // Something goes off at `place`: the arches round it sway, the nearer the more.
    shake(place) { lives.forEach((life, row) => life.shake(OPENS.shakes * (1 - MathUtils.smoothstep(arches[row].path[0].distanceTo(place), 0, OPENS.around[1])))); },
    update(dt) {
      if (!group.visible) return;
      seconds.value += dt;
      const eye = uEye.value, horizon = Math.acos(Math.min(1, 1 / eye.length()));
      lives.forEach((life, row) => {
        const event = life.step(dt), seen = arches[row].seed < options.many && arches[row].path[0].angleTo(eye) < horizon + peeks[row];   // seeds are spread evenly from 0 to 1
        if (event && seen && Math.random() < BURSTS[event] * power.value) burst(arches[row], life, event);
        data.set([life.reach, seen ? life.there : 0, life.torn, life.drained, MathUtils.lerp(life.calm, life.wave, lively.value), life.phase, life.bend, life.swell, life.bulge, life.kind === 'arch' ? life.force : 0, life.front, life.back ? 1 : 0, life.turn, life.span, life.lean, 0], row * LIFE_TEXELS * 4);
      });
      tLives.needsUpdate = true;
    },
    dispose() {
      for (const part of [tLives, ...veils]) part.dispose();
    },
  };
}
