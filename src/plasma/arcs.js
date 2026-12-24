// Electric arcs, as a Tesla coil throws them. A leader crosses, strikes and flashes; then the same hot channel is lit
// again and again: its large bends drift slowly while the fine ones jump. It forks into branches and those into twigs,
// which die first. An arc can also be held, as in a plasma ball: a smooth filament that snakes between its two ends as
// the host moves them, forks on the way, and turns pink and flares where each fork enters the ball. White core, wide glow, ribbons that face the camera, one draw.
// The path began as LightningArcs of Bert's ParallaxWallpaper.
import {AdditiveBlending, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, MathUtils, Mesh, ShaderMaterial, Vector3} from 'three';
import {assertFrameTime} from '../core/validate.js';
import {checkFields} from '../core/fields.js';

export const PLASMA_ARC_FIELDS = Object.freeze({
  width: {label: 'Arc width', min: .001, max: 1, step: .001},          // units of the scene: half width of the core
  brightness: {label: 'Arc brightness', min: 0, max: 10, step: .05},
  jaggedness: {label: 'Jaggedness', min: 0, max: 1, step: .01},        // share of the arc's length
  flicker: {label: 'Redrawn every (s)', min: .01, max: .5, step: .01},
  glow: {label: 'Glow', min: 0, max: 3, step: .05},
  branches: {label: 'Branches', min: 0, max: 6, step: 1},
  drift: {label: 'Drift of the bends (1/s)', min: 0, max: 4, step: .05},
  snake: {label: 'Snaking of held arcs', min: 0, max: .4, step: .005},   // share of the arc's length
  slither: {label: 'Snaking speed', min: 0, max: 4, step: .05},
});
export const PLASMA_ARC_DEFAULTS = Object.freeze({width: .02, brightness: 2.5, jaggedness: .3, flicker: .045, glow: 1, branches: 6, drift: .7, snake: .12, slither: 1});
// Points along the strands of an arc (the main one: a power of two and one), and twigs on each branch.
const POINTS = 33, BRANCH_POINTS = 25, TWIG_POINTS = 5, BRANCHES = PLASMA_ARC_FIELDS.branches.max, TWIGS = 2;
const LEAST_WIDTH = .0011;                                                   // share of the distance: a far arc stays about this wide on screen, and does not break up
const GLOW_WIDTH = 9, THIN = {branch: .5, twig: .28};                        // widths, in cores
const LEADER_SECONDS = .07, RESTRIKE = .3, FLASH = 2.2, HELD = {level: .42, out: .25, calm: .07, flash: [.05, .2]};   // chance at each redraw to flash up again; strength of the first flash; a held arc: its light, s it dies in, share of the fine jumps, its later flashes
const ROUGHNESS = .56, FINE_FROM = 3;                                        // how much smaller each halving bends; halvings from this one on jump, the larger ones drift
const FORK = {from: [.12, .8], length: [.12, .36], aside: .8, life: .6}, TWIG = {from: [.3, .85], length: [.35, .75], aside: 1.1};
// Of a held arc on a ball: its forks all land. Where they leave it, how far from its foot they land (rad), how wide and
// strong they are beside it, how many of the waves they take, how far their feet sway (rad round the main foot) and how fast (rad/s).
const ROOTS = {many: 4, from: [.35, .88], spread: [.08, .32], width: 1.3, strength: .8, waves: 2, sway: .7, pace: .6};
// Where a filament turns pink and where it widens into a foot (shares of its length), and how much wider and dimmer it gets.
const FOOT = {tint: [.72, 1], flare: [.88, 1], wide: 2.6, dim: .35};
// It comes down onto the ball straight: how early it turns (share of its length). Waves run along it: how many, their share, rad/s.
const UPRIGHT = .4, WAVES = [[1.15, .62, 1.3], [2.4, .3, 2.6], [3.7, .08, 4.1]], CALM_ENDS = {start: .22, foot: .66};
const LIFT = 1.012;                                                          // of the radius of the surface: nothing of an arc lies deeper
const COLOR = 0x7f8dff, WARM = 0xf545bd;
const VERTEX = /* glsl */`
attribute vec3 along;
attribute vec4 ribbon;   // side -1 or 1, strength, width in cores, 1 for the glow
attribute float tint;    // 1 where it warms a surface
uniform float uWidth;
varying vec4 vRibbon;
void main() {
  vRibbon = vec4(ribbon.xyw, tint);
  vec4 at = modelViewMatrix * vec4(position, 1.0);
  vec3 side = cross((modelViewMatrix * vec4(along, 0.0)).xyz, at.xyz);
  at.xyz += side / max(length(side), 0.000001) * ribbon.x * ribbon.z * max(uWidth, ${LEAST_WIDTH.toFixed(4)} * -at.z);
  gl_Position = projectionMatrix * at;
}`;
const FRAGMENT = /* glsl */`
uniform vec3 uColor, uWarm;
uniform float uBrightness, uGlow;
varying vec4 vRibbon;
void main() {
  float off = vRibbon.x * vRibbon.x, edge = 1.0 - off;
  vec3 tone = mix(uColor, uWarm, vRibbon.w);
  vec3 core = mix(tone, vec3(1.0), exp(-off * 3.0) * (1.0 - 0.45 * vRibbon.w)) * edge * 1.4;
  vec3 glow = tone * (0.10 * exp(-off * 5.0) + 0.16 * exp(-off * 40.0)) * edge * uGlow * (1.0 + 1.5 * vRibbon.w);
  gl_FragColor = vec4(mix(core, glow, vRibbon.z) * vRibbon.y * uBrightness, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const vectors = count => Array.from({length: count}, () => new Vector3());

// capacity: arcs alive at once; one more takes the place of the oldest. Returns {mesh, look, color, warm, active,
// strike(start, end, seconds, options), update(dt), dispose()}; points are in the axes of the mesh.
export function createPlasmaArcs({capacity = 16, random = Math.random, ...overrides} = {}) {
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 128) throw new RangeError('Plasma arcs take a capacity of 1 to 128');
  checkFields(PLASMA_ARC_FIELDS, overrides, 'plasma arc');
  const look = Object.fromEntries(Object.entries({...PLASMA_ARC_DEFAULTS, ...overrides}).map(([key, value]) => [key, {value}]));
  // The strands of one arc, in the order of its vertices. parent: the strand a fork leaves, order: its place among its kind.
  const fork = (kind, points, parent, order) => ({kind, points, width: THIN[kind], parent, order});
  const strands = [{kind: 'core', points: POINTS, width: 1}, {kind: 'glow', points: POINTS, width: GLOW_WIDTH}, ...Array.from({length: BRANCHES}, (_, i) => fork('branch', BRANCH_POINTS, 0, i))];
  for (let i = 0; i < BRANCHES; i++) for (let k = 0; k < TWIGS; k++) strands.push(fork('twig', TWIG_POINTS, 2 + i, i));
  const perArc = strands.reduce((first, strand) => { strand.first = first; return first + strand.points; }, 0);
  const between = (low, high) => low + (high - low) * random(), either = () => random() * 2 - 1;
  const arcs = Array.from({length: capacity}, () => ({
    start: new Vector3(), end: new Vector3(), aside: new Vector3(1, 0, 0), left: 0, seconds: 1, wait: 0, flash: 0, turn: 0, held: false, free: false, surface: 0,
    // Bends to either side, as shares of the length: two sets of large ones to drift between, and the fine ones.
    phase: new Float32Array(WAVES.length * 2),   // where its waves begin
    now: new Float32Array(POINTS * 2), later: new Float32Array(POINTS * 2), fine: new Float32Array(POINTS * 2),
    paths: strands.map(({points}) => vectors(points)), forks: strands.map(({points}) => ({node: 0, way: new Vector3(), length: 0, root: false, bends: new Float32Array(points * 2), jumps: new Float32Array(points * 2)})),
  }));
  const vertices = capacity * perArc * 2, geometry = new BufferGeometry();
  const attribute = (name, size) => geometry.setAttribute(name, new Float32BufferAttribute(new Float32Array(vertices * size), size).setUsage(DynamicDrawUsage)).getAttribute(name);
  const position = attribute('position', 3), along = attribute('along', 3), ribbon = attribute('ribbon', 4), tint = attribute('tint', 1);
  const index = [];
  for (let a = 0; a < capacity; a++) for (const {first, points} of strands) for (let k = 0; k < points - 1; k++) {
    const v = (a * perArc + first + k) * 2;
    index.push(v, v + 1, v + 2, v + 2, v + 1, v + 3);
  }
  geometry.setIndex(index);
  geometry.setDrawRange(0, 0);
  const perDraw = index.length / capacity;
  const color = new Color(COLOR), warm = new Color(WARM);
  const material = new ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: {uWidth: look.width, uBrightness: look.brightness, uGlow: look.glow, uColor: {value: color}, uWarm: {value: warm}},
    transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  const line = new Vector3(), one = new Vector3(), two = new Vector3(), target = new Vector3(), foot = new Vector3(), bow = new Vector3(), leave = new Vector3();
  let next = 0;
  // Halves every stretch and bends its middle aside: a stretch half as long bends a little over half as far.
  function bend(bends, from, to) {
    bends[0] = bends[1] = bends[(POINTS - 1) * 2] = bends[POINTS * 2 - 1] = 0;
    for (let level = 0; (POINTS - 1) >> level > 1; level++) {
      const step = (POINTS - 1) >> level, half = step >> 1, reach = level >= from && level < to ? .5 * ROUGHNESS ** level : 0;
      for (let k = half; k < POINTS; k += step) for (const i of [0, 1]) bends[k * 2 + i] = (bends[(k - half) * 2 + i] + bends[(k + half) * 2 + i]) / 2 + either() * reach;
    }
  }
  const jump = arc => { bend(arc.fine, FINE_FROM, Infinity); for (const {jumps} of arc.forks) jumps.forEach((_, i) => { jumps[i] = either(); }); };
  function shape(arc) {
    bend(arc.now, 0, FINE_FROM);
    bend(arc.later, 0, FINE_FROM);
    arc.turn = 0;
    arc.phase.forEach((_, i) => { arc.phase[i] = random() * Math.PI * 2; });
    arc.forks.forEach((f, s) => {
      const {kind, parent, order} = strands[s];
      if (parent === undefined) return;
      const {from, length, aside} = kind === 'branch' ? FORK : TWIG, points = strands[parent].points - 1;
      f.root = filament(arc) && kind === 'branch' && order < ROOTS.many;
      f.node = Math.round(between(...(f.root ? ROOTS.from : from)) * points);
      f.length = between(...length);
      // Shares of along, one and two; for a root, how far to either side of the end it lands.
      f.way.set(1, either() * aside, either() * aside).normalize();
      if (f.root) { const angle = (order + random()) / ROOTS.many * Math.PI * 2, far = between(...ROOTS.spread); f.way.set(0, Math.cos(angle) * far, Math.sin(angle) * far); }
      f.bends.forEach((_, i) => { f.bends[i] = either(); });
    });
    jump(arc);
  }
  const filament = arc => arc.held && arc.surface > 0;
  // How far a filament is aside at t: waves that run from its start to its foot, and die out at both.
  function snake(arc, t, axis, offset = 0, waves = WAVES.length) {
    const time = (arc.seconds - arc.left) * look.slither.value, held = MathUtils.smoothstep(t, 0, CALM_ENDS.start) * (1 - MathUtils.smoothstep(t, CALM_ENDS.foot, 1));
    let sum = 0;
    for (let i = 0; i < waves; i++) { const [many, share, speed] = WAVES[i]; sum += share * Math.sin(Math.PI * 2 * many * t - speed * time + arc.phase[i * 2 + axis] + offset); }
    return sum * held * look.snake.value;
  }
  const lift = (p, radius) => { if (radius > 0 && p.lengthSq() < (radius * LIFT) ** 2) p.setLength(radius * LIFT); };
  // From bends to places, for the ends as they are now.
  function lay(arc, a) {
    const {start, end, paths, forks, now, later, fine, surface} = arc, length = line.subVectors(end, start).length(), reach = look.jaggedness.value * length, calm = arc.held ? HELD.calm : 1, blend = MathUtils.smoothstep(arc.turn, 0, 1);
    one.copy(arc.aside).addScaledVector(line, -arc.aside.dot(line) / Math.max(line.lengthSq(), 1e-12));
    if (one.lengthSq() < 1e-6) one.set(-line.y, line.x, 0);
    if (one.lengthSq() < 1e-12) one.set(1, 0, 0);
    one.normalize();
    two.crossVectors(line, one).normalize();
    const main = paths[0], halo = paths[1];
    main.forEach((p, k) => {
      if (filament(arc)) {
        const t = k / (POINTS - 1), aside = i => (snake(arc, t, i) + fine[k * 2 + i] * calm * look.jaggedness.value) * length;
        bow.copy(end).multiplyScalar(1 + UPRIGHT * length / surface);
        p.copy(start).multiplyScalar((1 - t) ** 2).addScaledVector(bow, 2 * t * (1 - t)).addScaledVector(end, t * t).addScaledVector(one, aside(0)).addScaledVector(two, aside(1));
        if (k > 0 && k < POINTS - 1) lift(p, surface);
        return;
      }
      const big = i => now[k * 2 + i] + (later[k * 2 + i] - now[k * 2 + i]) * blend;
      p.copy(start).addScaledVector(line, k / (POINTS - 1)).addScaledVector(one, (big(0) + fine[k * 2] * calm) * reach).addScaledVector(two, (big(1) + fine[k * 2 + 1] * calm) * reach);
      if (k > 0 && k < POINTS - 1) lift(p, surface);
    });
    // The glow follows the large bends only: a wide ribbon would fold on the fine ones.
    halo.forEach((p, k) => { if (filament(arc)) { p.copy(main[k]); return; } p.set(0, 0, 0); const from = Math.max(0, k - 3), to = Math.min(POINTS - 1, k + 3); for (let i = from; i <= to; i++) p.add(main[i]); p.divideScalar(to - from + 1); });
    halo[0].copy(start);
    halo[POINTS - 1].copy(end);
    strands.forEach(({parent, points}, s) => {
      if (parent === undefined) return;
      const {node, way, root, bends, jumps} = forks[s], base = paths[parent][node], own = parent ? forks[parent].length * length : length;
      if (root) {
        // From the filament, along it at first, and straight down into the ball beside its foot.
        const main = paths[0], turn = ROOTS.sway * Math.sin((arc.seconds - arc.left) * ROOTS.pace * look.slither.value + bends[0] * Math.PI), c = Math.cos(turn), sn = Math.sin(turn);
        foot.copy(end).addScaledVector(one, (way.y * c - way.z * sn) * surface).addScaledVector(two, (way.y * sn + way.z * c) * surface).setLength(surface);
        const own = target.subVectors(foot, base).length();
        leave.subVectors(main[Math.min(POINTS - 1, node + 1)], main[node - 1]).setLength(own * UPRIGHT).add(base);
        bow.copy(foot).multiplyScalar(1 + UPRIGHT * own / surface);
        paths[s].forEach((p, k) => {
          const t = k / (points - 1), u = 1 - t, aside = i => (snake(arc, t, i, bends[1] * Math.PI, ROOTS.waves)) * own;
          p.copy(base).multiplyScalar(u ** 3).addScaledVector(leave, 3 * u * u * t).addScaledVector(bow, 3 * u * t * t).addScaledVector(foot, t ** 3).addScaledVector(one, aside(0)).addScaledVector(two, aside(1));
          if (t < 1) lift(p, surface);
        });
        return;
      }
      target.copy(line).normalize().multiplyScalar(way.x).addScaledVector(one, way.y).addScaledVector(two, way.z).multiplyScalar(forks[s].length * own);
      const wide = look.jaggedness.value * target.length() * .45;
      paths[s].forEach((p, k) => {
        const t = k / (points - 1), far = wide * Math.sqrt(t);
        p.copy(base).addScaledVector(target, t).addScaledVector(one, (bends[k * 2] + jumps[k * 2] * .4 * calm) * far).addScaledVector(two, (bends[k * 2 + 1] + jumps[k * 2 + 1] * .4 * calm) * far);
        lift(p, surface);
      });
    });
    strands.forEach(({first, points}, s) => {
      const path = paths[s];
      for (let k = 0; k < points; k++) {
        const v = (a * perArc + first + k) * 2, p = path[k], before = path[Math.max(0, k - 1)], after = path[Math.min(points - 1, k + 1)];
        for (const side of [0, 1]) {
          position.setXYZ(v + side, p.x, p.y, p.z);
          along.setXYZ(v + side, after.x - before.x, after.y - before.y, after.z - before.z);
        }
      }
    });
    position.needsUpdate = along.needsUpdate = true;
  }
  function light(arc, a) {
    const spent = arc.seconds - Math.max(0, arc.left), age = spent / arc.seconds, grown = spent / Math.min(LEADER_SECONDS, arc.seconds * .3), struck = grown >= 1;
    // Crossing, only the leader shows, brightest at its tip; then the whole channel at once.
    const steady = arc.held ? HELD.level * Math.min(1, arc.left / HELD.out) : .75 * (1 - age) ** .7;
    const main = arc.left <= 0 ? 0 : struck ? steady + arc.flash * FLASH * (arc.held ? Math.min(1, arc.left / HELD.out) : (1 - age) ** .7) : .35;
    strands.forEach(({kind, first, points, width, parent, order}, s) => {
      const {node, root} = arc.forks[s], forked = parent !== undefined, from = kind === 'branch' ? node / (POINTS - 1) : forked ? arc.forks[parent].node / (POINTS - 1) + .1 : 0;
      const rooted = filament(arc), shown = !forked || (rooted ? root : order < look.branches.value);
      const strength = !shown ? 0 : !forked ? main : main * (root ? ROOTS.strength : (kind === 'branch' ? .62 : .42) * (arc.held ? .55 : Math.max(0, 1 - age / FORK.life)));
      for (let k = 0; k < points; k++) {
        const t = k / (points - 1), v = (a * perArc + first + k) * 2, place = forked ? from + t * .3 : t;
        const reached = struck ? 1 : Math.min(1, Math.max(0, (grown - place) * 12)), tip = struck ? 1 : 1 + 2 * Math.exp(-(((place - grown) * 14) ** 2));
        const thin = forked && !root ? 1 - .65 * t : arc.free ? 1 - .7 * t : 1, value = strength * reached * tip * (forked && !root ? 1 - t : arc.free ? (1 - t) ** .6 : 1);
        const pink = rooted ? MathUtils.smoothstep(t, ...FOOT.tint) : 0, flare = rooted ? MathUtils.smoothstep(t, ...FOOT.flare) : 0;
        for (const side of [0, 1]) {
          ribbon.setXYZW(v + side, side * 2 - 1, value * (1 - (1 - FOOT.dim) * flare), width * thin * (root ? ROOTS.width : 1) * (kind === 'glow' ? 1 : 1 + FOOT.wide * flare), kind === 'glow' ? 1 : 0);
          tint.setX(v + side, pink);
        }
      }
    });
    ribbon.needsUpdate = tint.needsUpdate = true;
  }
  return {
    mesh, look, color, warm,
    get active() { return arcs.filter(arc => arc.left > 0).length; },
    // held: it stays lit for its seconds and follows its ends. free: its end hangs in the air, it thins out towards it.
    // surface: the radius of a ball round the origin that no part of the arc enters; a held arc forks into feet on it.
    // Returns the arc: move its `start` and `end` while `left` is above 0, or let it die sooner by lowering `left`.
    strike(start, end, seconds = .5, {held = false, free = false, surface = 0} = {}) {
      if (!(seconds > 0)) throw new RangeError('An arc lives for more than 0 seconds');
      // The first free place, so that the draw stays short; else the oldest arc that nobody holds.
      const order = Array.from({length: capacity}, (_, i) => (next + i) % capacity), idle = arcs.findIndex(arc => arc.left <= 0), slot = idle >= 0 ? idle : order.find(i => !arcs[i].held) ?? next, arc = arcs[slot];
      Object.assign(arc, {held, free, surface, left: seconds, seconds, wait: 0, flash: 1});
      arc.start.copy(start);
      arc.end.copy(end);
      arc.aside.set(either(), either(), either()).normalize();
      shape(arc);
      lay(arc, slot);
      light(arc, slot);
      geometry.setDrawRange(0, Math.max(geometry.drawRange.count, (slot + 1) * perDraw));
      mesh.visible = true;
      next = (slot + 1) % capacity;
      return arc;
    },
    update(dt) {
      assertFrameTime(dt, 'Plasma arcs');
      let last = 0;
      arcs.forEach((arc, a) => {
        if (arc.left <= 0) return;
        arc.left -= dt;
        arc.wait += dt;
        if (arc.left > 0) last = a + 1;
        if (arc.seconds - arc.left > LEADER_SECONDS) arc.flash *= Math.exp(-dt / look.flicker.value / 1.6);
        arc.turn += dt * look.drift.value;
        if (arc.turn >= 1) { arc.now.set(arc.later); bend(arc.later, 0, FINE_FROM); arc.turn = 0; }
        const again = arc.wait >= look.flicker.value;
        if (again) {
          arc.wait = 0;
          if (random() < RESTRIKE) arc.flash = Math.max(arc.flash, between(...(arc.held ? HELD.flash : [.15, .9])));
          jump(arc);
        }
        if (arc.left > 0 && (again || arc.held)) lay(arc, a);
        light(arc, a);
      });
      geometry.setDrawRange(0, last * perDraw);
      mesh.visible = last > 0;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
