// The lift between the two worlds, as it looks (ride.js holds its timing): a well little wider than the craft, that comes
// along Tycho's wide tube to fetch it, with rings of light; a car that closes round the craft and holds it with arcs; a hatch
// at both ends. Great arcs jump to it from the wall of the tube. It stands in the craft's own space, in metres, the craft at the origin, and is the same mesh with
// the same light in both worlds: so nothing shows when the page changes world.
import {BackSide, BufferGeometry, Color, CylinderGeometry, DoubleSide, Euler, Float32BufferAttribute, Group, LatheGeometry, MathUtils, Mesh, PointLight, Scene, ShaderMaterial, Vector2, Vector3} from 'three';
import {FINISH_GLSL} from '../../src/core/surface-finish.js';
import {createReflectionProbe} from '../../src/lighting/reflection-probe.js';
import {createPlasmaArcs} from '../../src/plasma/index.js';
import {createIrisGeometry, IRIS_GLSL} from './iris.js';
import {createRide, RIDE} from './ride.js';

const WELL = 18;                          // m: radius of the well: the eye rides inside it (saucer.js)
const REACH = 1000, HAZE = 230;           // m of it that are drawn each way, and over which its light dies out
const RINGS = {every: 42, collar: 2.2, strip: .42, rails: 8, rail: .055};   // m between two rings of light, half height of a ring's collar and of its strip; rails down the wall, half width as a share of the space between two
export const LAYERS = {rock: .42, blend: .035};  // share of the way that is rock; how soft the border is
const RIM = {wide: 3, high: 1.4, inset: .5, skin: REACH};   // m: the kerb round a hatch, how far it stands out from the wall, and how far the lift's own outside goes on from there
const GLOW = {ring: 0xd3e4f5, arc: 0x9fb0ff, strip: 5.5, wall: 4, deck: 1.2};   // colours; brightness of a strip, of its light on the wall and on the car
// The craft sees the rings as point lights, two for each of the two nearest: candela, m from the axis.
const LAMP = {count: 4, light: 1300, off: 15, arc: 1500};
const CAR = {parts: 6, inner: 8, outer: 13.5, y: -5.6, below: 13, above: 3, thick: .9, gap: .05, claw: [[12.4, -5.4, 1.1], [13.9, -1.5, .95], [13.2, 2.6, .7], [11, 4.6, .35], [9.4, 4.9, .14]]};   // below, above: m beyond the hatch where it waits, all of it out of the way of the blades
const CLEAR = [7, 11];                    // m from the eye: nearer than that the car is not drawn
const COME = {aside: 3, late: .45};      // m from the side that a part comes, and how much later the last one leaves (share)
const ARC = {capacity: 9, width: .07, jaggedness: .2, branches: 2, from: [8, 13], seconds: [.5, 1.2], perSecond: 9, hull: 5.5, hullY: -.35, flash: 5};
// From the wall of the tube to the lift. The wall is 15 km off, too far to draw to in short steps: an arc starts this many m away, on the
// line to it, and from there it looks the same. high: m up or down of where it leaves;
// turn: rad round from one to the next, so that some always show.
const GREAT = {capacity: 8, width: .35, jaggedness: .2, branches: 4, brightness: 3.5, from: 300, high: 60, seconds: [.35, .8], perSecond: 9, turn: 2.4, near: 60, flash: 3};
export const ARC_LAYER = 3;               // arcs write no depth: a page that draws the craft before the world draws this layer again, after it
const PROBE = {resolution: 64, near: 1, far: REACH};

const {clamp, smoothstep, randFloat, randInt} = MathUtils;
const f = value => value.toFixed(4), glsl = hex => `vec3(${new Color(hex).toArray().map(f).join(', ')})`;
// Light of the rings at a place. at: m from the craft; n: which way the face looks. A ring lights all round: what looks at
// the wall takes its light whatever way it turns, what looks up or down only from the rings above or below.
const LIGHT = /* glsl */`
uniform float uScroll, uTop, uBottom, uShare, uArc;
varying vec3 vAt, vFace;
float strips(float y) { return (fract((y - uScroll) / ${f(RINGS.every)} + 0.5) - 0.5) * ${f(RINGS.every)}; }   // m to the nearest ring
vec3 ringLight(vec3 at, vec3 n) {
  float first = at.y - strips(at.y), sum = 0.0;
  for (int i = -1; i <= 1; i++) {
    float high = first + float(i) * ${f(RINGS.every)} - at.y;
    if (high + at.y > uTop + 1.0 || high + at.y < uBottom - 1.0) continue;
    sum += (0.45 * length(n.xz) * ${f(WELL)} + max(n.y * high, 0.0)) * ${f(WELL)} / (${f(WELL * WELL)} + 6.0 * high * high);
  }
  float off = length(at);
  // What the kerbs of the hatches give, most beyond them, where no ring shines.
  sum += at.y > uTop || at.y < uBottom ? 0.7 : 0.12;
  return ${glsl(GLOW.ring)} * sum * ${f(GLOW.deck)} + ${glsl(GLOW.arc)} * uArc * max(dot(n, -at) / off, 0.0) * 260.0 / (120.0 + off * off);
}
float hazeOf(vec3 at) { return exp(-abs(at.y) / ${f(HAZE)}); }`;
const VERTEX = (body, declarations = '') => /* glsl */`
varying vec3 vAt, vFace, vViewPosition;
uniform float uBuilt, uFromY, uTop, uBottom, uOpen, uY, uSide;
${declarations}
void main() {
  vec3 at = position, face = normal;
  ${body}
  vAt = at; vFace = face;
  vec4 seen = modelViewMatrix * vec4(at, 1.0);
  vViewPosition = -seen.xyz;
  gl_Position = projectionMatrix * seen;
}`;
// The face of broken rock, 0 to 1. Worn steel close by: broad stains, fine grain, and the relief of both. at: m on the steel itself, which moves with it.
const STEEL = /* glsl */`
float roughOf(vec3 at) { return 0.6 * valueNoise(at * 0.33) + 0.4 * valueNoise(at * vec3(1.1, 1.9, 1.1)); }
vec3 steel(vec3 at, inout vec3 n, vec3 base) {
  float pixel = length(fwidth(at)), fine = 1.0 - smoothstep(0.03, 0.2, pixel), broad = valueNoise(at * 0.35), grain = mix(0.5, valueNoise(at * vec3(9.0, 2.0, 9.0)), fine);
  return base * (0.78 + 0.28 * (broad - 0.3) + 0.35 * (grain - 0.5));
}`;

// A strip of four sides along a path, for the claws: points [m from the axis, m high, half width].
function claw(points) {
  const at = [], normal = [], index = [], sides = [[-1, 0], [0, 1], [1, 0], [0, -1]];
  points.forEach(([r, y, half], i) => {
    const [r0, y0] = points[Math.max(0, i - 1)], [r1, y1] = points[Math.min(points.length - 1, i + 1)], l = Math.hypot(r1 - r0, y1 - y0), out = [(y1 - y0) / l, -(r1 - r0) / l];
    for (const [z, o] of sides) for (const turn of [-1, 1]) {
      // Each corner twice: once for each face that meets there.
      const next = sides[(sides.indexOf(sides.find(s => s[0] === z && s[1] === o)) + (turn > 0 ? 1 : 3)) % 4], nz = z + next[0], no = o + next[1];
      at.push(r + out[0] * o * half, y + out[1] * o * half, z * half * 1.3);
      normal.push(out[0] * no * .7, out[1] * no * .7, nz * .7);
    }
  });
  const ring = sides.length * 2;
  for (let i = 0; i < points.length - 1; i++) for (let s = 0; s < sides.length; s++) {
    const a = i * ring + s * 2 + 1, b = i * ring + (s * 2 + 2) % ring;
    index.push(a, b, a + ring, b, b + ring, a + ring);
  }
  return {at, normal, index};
}
// One part of the car: a piece of the ring under the craft, open in the middle so that the way down stays in sight, and
// its claw. `part` tells which one, 0 to 1.
function carGeometry() {
  const at = [], normal = [], part = [], index = [], {parts, inner, outer, y, thick, gap} = CAR, STEPS = 8, half = Math.PI / parts - gap;
  const outline = [[inner, y, 0, 1], [outer, y, 0, 1], [outer, y, 1, 0], [outer, y - thick, 1, 0], [outer, y - thick, 0, -1], [inner, y - thick, 0, -1], [inner, y - thick, -1, 0], [inner, y, -1, 0]];
  for (let p = 0; p < parts; p++) {
    const middle = p / parts * Math.PI * 2, put = (r, high, z, nr, ny, nz, a) => {
      const c = Math.cos(a), s = Math.sin(a);
      at.push(r * c - z * s, high, r * s + z * c);
      normal.push(nr * c - nz * s, ny, nr * s + nz * c);
      part.push(p / (parts - 1), c, s);
    };
    let first = at.length / 3;
    for (let i = 0; i <= STEPS; i++) for (const [r, high, nr, ny] of outline) put(r, high, 0, nr, ny, 0, middle + (i / STEPS * 2 - 1) * half);
    for (let i = 0; i < STEPS; i++) for (let k = 0; k < outline.length; k += 2) { const a = first + i * outline.length + k, b = a + outline.length; index.push(a, b, a + 1, a + 1, b, b + 1); }
    first = at.length / 3;
    const arm = claw(CAR.claw);
    for (let i = 0; i < arm.at.length; i += 3) put(arm.at[i], arm.at[i + 1], arm.at[i + 2], arm.normal[i], arm.normal[i + 1], arm.normal[i + 2], middle);
    index.push(...arm.index.map(i => first + i));
  }
  const geometry = new BufferGeometry();
  for (const [name, values] of [['position', at], ['normal', normal], ['part', part]]) geometry.setAttribute(name, new Float32BufferAttribute(values, 3));
  geometry.setIndex(index);
  return geometry;
}

// Returns {ride, group, lamps(scene), dress(scene, texture, rotation), update(dt, shut), prepare(), dispose()}.
export function createLift(renderer) {
  const ride = createRide(), group = new Group(), lamps = [], none = new Euler();
  const uniforms = {uScroll: {value: 0}, uTop: {value: 0}, uBottom: {value: 0}, uShare: {value: 0}, uArc: {value: 0}, uBuilt: {value: 0}, uFromY: {value: 0}};
  const make = (vertex, fragment, own = {}, options = {}) => new ShaderMaterial({uniforms: {...uniforms, ...own}, vertexShader: vertex, fragmentShader: `${LIGHT}\nvarying vec3 vViewPosition;\n${FINISH_GLSL}\n${STEEL}\n${fragment}`, side: DoubleSide, ...options});
  const wall = new Mesh(new CylinderGeometry(WELL, WELL, REACH * 2, 72, 1, true), make(VERTEX(''), /* glsl */`
    void main() {
      if (vAt.y > uTop || vAt.y < uBottom) discard;
      // The wall itself stands still: a place on it is counted from a ring that passes.
      vec3 own = vec3(vAt.x, vAt.y - uScroll, vAt.z), n = normalize(vec3(-vAt.x, 0.0, -vAt.z));
      float way = clamp((uTop - vAt.y) / (uTop - uBottom), 0.0, 1.0), ragged = (valueNoise(own * 0.03) - 0.5) * 0.05;
      float armour = smoothstep(${f(LAYERS.rock - LAYERS.blend)}, ${f(LAYERS.rock + LAYERS.blend)}, way + ragged);
      float pixel = length(fwidth(own)), near_ = 1.0 - smoothstep(0.4, 3.0, pixel);
      // Rock in beds of uneven thickness, broken across, with a face of its own on every block.
      float bed = own.y * 0.16 + 1.6 * valueNoise(own * 0.045) + 0.5 * valueNoise(own * 0.21);
      float tone = valueNoise(vec3(floor(bed) * 7.3, 2.0, 1.0)), crack = smoothstep(0.0, 0.12, abs(fract(bed) - 0.5) * 2.0), rough = roughOf(own);
      vec3 rock = mix(vec3(0.20, 0.185, 0.17), vec3(0.42, 0.40, 0.375), 0.55 * tone + 0.45 * rough) * mix(0.55, 1.0, crack);
      // How it leans up or down, from its height a little higher up: that is where its light comes from.
      vec3 rockN = normalize(n + vec3(0.0, (rough - roughOf(own + vec3(0.0, 0.35, 0.0))) * 3.2 * near_, 0.0));
      // Armour: black plates between the rails, each with its own shade, seams between them.
      float turn = atan(vAt.z, vAt.x) * ${f(RINGS.rails / (Math.PI * 2))}, across = abs(fract(turn) - 0.5) * 2.0;
      vec2 plate = vec2(floor(turn * 2.0), floor((own.y + 7.0) / ${f(RINGS.every / 3)}));
      float seam = min(abs(fract((own.y + 7.0) / ${f(RINGS.every / 3)}) - 0.5), 0.5), shade = hash13(vec3(plate, 4.0));
      vec3 metalN = normalize(n + vec3(0.0, (shade - 0.5) * 0.5, 0.0));
      vec3 metal = steel(own, metalN, vec3(0.115, 0.12, 0.135)) * (0.7 + 0.6 * shade) * (1.0 - 0.75 * smoothstep(0.485, 0.497, seam) * near_);
      vec3 base = mix(rock, metal, armour);
      n = normalize(mix(rockN, metalN, armour));
      // Steel all the way down: the rails, and a collar round every ring.
      float off = strips(vAt.y), collar = 1.0 - step(${f(RINGS.collar)}, abs(off)), rail = 1.0 - step(${f(RINGS.rail * 2)}, 1.0 - across), kept = max(collar, rail);
      vec3 frame = steel(own, n, vec3(0.2, 0.205, 0.215));
      base = mix(base, frame, kept);
      // The light of the rings above and below, grazing along the wall.
      float light = 0.0;
      for (int i = -1; i <= 1; i++) { float high = off - float(i) * ${f(RINGS.every)}, lean = 0.55 + 0.45 * clamp(-n.y * sign(high) * 1.6 + 0.4, 0.0, 1.0); light += lean / (1.0 + high * high * 0.035); }
      vec3 colour = base * ${glsl(GLOW.ring)} * light * ${f(GLOW.wall)} * 0.5;
      colour += base * ${glsl(GLOW.arc)} * uArc * 0.35 * exp(-vAt.y * vAt.y / 900.0);
      float strip = 1.0 - smoothstep(${f(RINGS.strip)}, ${f(RINGS.strip)} + fwidth(own.y), abs(off));
      colour = mix(colour, ${glsl(GLOW.ring)} * ${f(GLOW.strip)}, strip * (1.0 - rail));
      gl_FragColor = vec4(colour * hazeOf(vAt) * uShare, 1.0);
    }`, {}, {side: BackSide}));
  const cap = way => new Mesh(new CylinderGeometry(WELL * 1.01, WELL * 1.01, .1, 24).translate(0, way * REACH, 0), new ShaderMaterial({vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }', side: DoubleSide}));
  const caps = [cap(1), cap(-1)];
  // A hatch: the iris of the great doors, small, in a kerb with a ring of light. side: 1 at the top of the well, -1 at its foot.
  const kerb = side => new LatheGeometry([[WELL - RIM.inset, -2], [WELL - RIM.inset, RIM.high], [WELL - RIM.inset, RIM.high], [WELL + RIM.wide * .55, RIM.high], [WELL + RIM.wide * .55, RIM.high], [WELL + RIM.wide, -.5], [WELL + RIM.wide, -.5], [WELL + RIM.wide, -RIM.skin]].map(([r, y]) => new Vector2(r, y * side)), 72);
  const hatches = [[1, ride.upper], [-1, ride.lower]].map(([side, door]) => {
    const own = {uOpen: {value: 0}, uY: {value: 0}, uSide: {value: side}};
    const blades = new Mesh(createIrisGeometry(), make(VERTEX(`at = vec3(at.x * ${f(WELL)}, uY, at.z * ${f(WELL)}); face = vec3(0.0, 1.0, 0.0);`), /* glsl */`
      ${IRIS_GLSL}
      uniform float uY, uOpen;
      void main() {
        float blade, rim, cover; vec2 on, lean;
        if (!irisAt(vAt.xz / ${f(WELL)}, uOpen, blade, on, rim, cover, lean)) discard;
        float side = dot(vFace, cameraWay()) < 0.0 ? -1.0 : 1.0;
        vec3 n = normalize(vec3(lean.x * 0.14, side, lean.y * 0.14));
        vec3 base = steel(vec3(on.x, blade * 0.3, on.y) * ${f(WELL)}, n, vec3(0.17, 0.175, 0.19)) * irisShade(rim, cover, length(fwidth(vAt)) / ${f(WELL)});
        float edge = ${f(WELL)} - length(vAt.xz);
        vec3 colour = base * (ringLight(vAt, n) + ${glsl(GLOW.ring)} * (0.35 + 1.6 / (1.0 + edge * edge * 0.02)));
        gl_FragColor = vec4(colour * hazeOf(vAt) * uShare, 1.0);
      }`.replace('cameraWay()', '(transpose(mat3(viewMatrix)) * vViewPosition)'), own));
    const rim = new Mesh(kerb(side), make(VERTEX('at.y += uY;'), /* glsl */`
      uniform float uY;
      void main() {
        vec3 n = normalize(vFace) * (dot(vFace, transpose(mat3(viewMatrix)) * vViewPosition) < 0.0 ? -1.0 : 1.0);
        float r = length(vAt.xz), on_ = vAt.y - uY, strip = 1.0 - smoothstep(0.35, 0.35 + fwidth(r), abs(r - ${f(WELL + .8)}));
        // Down its outside the same rings of light as within.
        if (abs(on_) > 1.5) strip = 1.0 - smoothstep(${f(RINGS.strip)}, ${f(RINGS.strip)} + fwidth(vAt.y), abs(strips(vAt.y)));
        vec3 colour = steel(vAt - vec3(0.0, uY, 0.0), n, vec3(0.2, 0.205, 0.215)) * (ringLight(vAt, n) + ${glsl(GLOW.ring)} * 1.2);
        gl_FragColor = vec4(mix(colour, ${glsl(GLOW.ring)} * ${f(GLOW.strip)}, strip) * hazeOf(vAt) * uShare, 1.0);
      }`, own));
    return {side, door, own, blades, rim};
  });
  const car = new Mesh(carGeometry(), make(VERTEX(/* glsl */`
    float s = clamp((uBuilt - part.x * ${f(COME.late)}) / ${f(1 - COME.late)}, 0.0, 1.0); s = s * s * (3.0 - 2.0 * s);
    at.xz += part.yz * ${f(COME.aside)} * (1.0 - s) * s * 2.0 + part.yz * ${f(COME.aside)} * (1.0 - s);
    at.y += (uFromY - ${f(CAR.y)}) * (1.0 - s);`, 'attribute vec3 part;'), /* glsl */`
    void main() {
      // A claw right before the eye does not hide the craft.
      if (hash12(gl_FragCoord.xy) > smoothstep(${f(CLEAR[0])}, ${f(CLEAR[1])}, length(vViewPosition))) discard;
      vec3 n = normalize(vFace) * (dot(vFace, transpose(mat3(viewMatrix)) * vViewPosition) < 0.0 ? -1.0 : 1.0);
      vec3 colour = steel(vAt, n, vec3(0.19, 0.195, 0.21)) * ringLight(vAt, n);
      // A line of light round the inner edge of the ring.
      float r = length(vAt.xz), wide = fwidth(r);
      colour += ${glsl(GLOW.arc)} * 1.8 * (1.0 - smoothstep(0.1, 0.1 + wide, abs(r - ${f(CAR.inner + .5)}))) * step(0.5, vFace.y) * step(vAt.y, ${f(CAR.y + .1)});
      gl_FragColor = vec4(colour * uShare, 1.0);
    }`));
  const arcs = createPlasmaArcs({capacity: ARC.capacity, width: ARC.width, jaggedness: ARC.jaggedness, branches: ARC.branches});
  const great = createPlasmaArcs({capacity: GREAT.capacity, width: GREAT.width, jaggedness: GREAT.jaggedness, branches: GREAT.branches, brightness: GREAT.brightness});
  group.add(wall, ...caps, ...hatches.flatMap(({blades, rim}) => [blades, rim]), car, arcs.mesh, great.mesh);
  for (const mesh of group.children) mesh.frustumCulled = false;
  for (const {mesh} of [arcs, great]) mesh.layers.set(ARC_LAYER);
  const tip = new Vector3(), foot = new Vector3(), tone = {ring: new Color(GLOW.ring), arc: new Color(GLOW.arc)};
  let owed = 0, owedGreat = 0, turned = 0, probe = null, flash = 0, scroll = 0;   // scroll: m the wall has passed
  // From the point of a claw, or from the wall while there is no car yet, to the rim of the hull.
  function strike() {
    const angle = randInt(0, CAR.parts - 1) / CAR.parts * Math.PI * 2, [r, y] = ride.built > .9 ? CAR.claw.at(-1) : [randFloat(...ARC.from), ride.descending ? ride.up : -ride.down];
    const land = angle + randFloat(-.35, .35);
    arcs.strike(tip.set(Math.cos(angle) * r, y, Math.sin(angle) * r), foot.set(Math.cos(land) * ARC.hull, ARC.hullY, Math.sin(land) * ARC.hull), randFloat(...ARC.seconds));
    flash = 1;
  }
  // From the wall of the tube to the kerb of the hatch the craft is at.
  function strikeGreat() {
    const angle = (turned += GREAT.turn), high = ends()[ride.up < ride.down ? 0 : 1];
    great.strike(tip.set(Math.cos(angle) * GREAT.from, high + randFloat(-GREAT.high, GREAT.high), Math.sin(angle) * GREAT.from), foot.set(Math.cos(angle) * (WELL + RIM.wide * .55), high, Math.sin(angle) * (WELL + RIM.wide * .55)), randFloat(...GREAT.seconds));
    flash = Math.max(flash, GREAT.flash / ARC.flash);
  }
  // m from the craft up to the top of the well and to its foot. It comes from below for a craft from above, and the other way round.
  function ends() {
    const way = ride.descending === (ride.phase === 'catch') ? -ride.away : ride.away;
    return [ride.up + way, way - ride.down];
  }
  function pose() {
    const [top, bottom] = ends(), lit = ride.phase === 'catch' ? 1 : ride.share;
    uniforms.uTop.value = top;
    uniforms.uBottom.value = bottom;
    // The rings are fixed to the wall: they pass as the craft goes.
    uniforms.uScroll.value = scroll;
    uniforms.uShare.value = lit;   // coming, it brings its own light out of the dark
    uniforms.uBuilt.value = ride.built;
    // It comes from beyond the hatch: over a craft from above it, under one from below.
    uniforms.uFromY.value = (ride.descending ? ride.phase === 'free' : ride.phase !== 'free') ? CAR.above - ride.down : ride.up - CAR.below;
    uniforms.uArc.value = flash * ARC.flash;
    for (const {side, door, own} of hatches) { own.uY.value = side > 0 ? top : bottom; own.uOpen.value = door.open; }
    caps[0].visible = ride.up > REACH;
    caps[1].visible = ride.down > REACH;
    hatches[0].blades.visible = hatches[0].rim.visible = ride.up < REACH;
    hatches[1].blades.visible = hatches[1].rim.visible = ride.down < REACH;
    car.visible = ride.built > 0;
    group.visible = ride.active && lit > 0;
    // The two rings of light nearest to the craft, each as strong as it is near: together they never change.
    const pass = ((scroll % RINGS.every) + RINGS.every) % RINGS.every;
    for (const set of lamps) set.forEach((lamp, i) => {
      const ring = i >> 1, y = pass - ring * RINGS.every, side = i % 2 ? -1 : 1, near = Math.cos(Math.PI * y / (2 * RINGS.every)) ** 2;
      lamp.position.set(ring ? 0 : side * LAMP.off, y, ring ? side * LAMP.off : 0);
      lamp.color.copy(tone.ring).lerp(tone.arc, clamp(flash * .7, 0, 1));
      lamp.intensity = ride.active ? (near * LAMP.light + flash * LAMP.arc) * ride.share : 0;
    });
  }
  return {
    ride, group,
    // Its lights on what else stands in the craft's scene. A scene keeps them for good, dark: their number is part of every shader there.
    lamps(scene) {
      const set = Array.from({length: LAMP.count}, () => new PointLight(GLOW.ring, 0));
      lamps.push(set);
      scene.add(...set);
    },
    // What the craft mirrors: the world it is in, or the lift. One fades out before the other comes.
    dress(scene, texture, rotation) {
      const {share} = ride, own = share > .5 && probe;
      scene.environment = own ? probe.texture : texture;
      scene.environmentRotation.copy(own ? none : rotation);
      scene.environmentIntensity = probe ? Math.abs(1 - 2 * share) : 1;
      if (ride.active && group.parent !== scene) scene.add(group);
    },
    // Before the first ride: its shaders, and what a craft in it mirrors.
    prepare() {
      if (probe) return;
      const room = new Scene();
      ride.start(true, RIDE.above, 0);
      while (!ride.sealed) ride.update(.05);
      scroll = RINGS.every / 2;
      pose();
      strike();
      room.add(group);
      const made = createReflectionProbe({renderer, scene: room, position: new Vector3(), ...PROBE, hide: [car]});
      made.capture();
      probe = made;
      ride.stop();
      arcs.update(ARC.seconds[1]);
      flash = scroll = 0;
      room.remove(group);
      pose();
    },
    update(dt) {
      if (!ride.active) { if (group.visible) { pose(); arcs.update(ARC.seconds[1]); great.update(GREAT.seconds[1]); } return; }
      ride.update(dt);
      scroll += (ride.descending ? 1 : -1) * ride.speed * dt;
      const holds = ride.phase === 'catch' ? smoothstep(ride.share, 0, .3) * .8 + .2 : ride.phase === 'free' ? 0 : ride.phase === 'build' ? 1 : .55;
      for (owed += dt * ARC.perSecond * holds; owed >= 1; owed--) strike();
      // While it stands in the tube, and nothing shuts the craft off from it.
      if (!ride.sealed && ride.away < GREAT.near) for (owedGreat += dt * GREAT.perSecond; owedGreat >= 1; owedGreat--) strikeGreat();
      flash *= Math.exp(-7 * dt);
      arcs.update(dt);
      great.update(dt);
      pose();
    },
    dispose() {
      probe?.dispose();
      arcs.dispose();
      great.dispose();
      for (const mesh of group.children) { mesh.geometry.dispose(); mesh.material.dispose(); }
      group.removeFromParent();
    },
  };
}
