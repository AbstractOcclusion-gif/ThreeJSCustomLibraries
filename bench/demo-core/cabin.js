// What the elevator is made of (lift.js moves it, ride.js times it): a steel cabin that builds itself round the craft, with
// windows, shutters, a floor and a roof of iris blades, and in it the car, whose claws hold the craft. And the wide tube
// outside while it rides: Tycho's own again, plate for plate and ring for ring (shaft.js), so nobody sees one take the
// place of the other. The eye stays far off, outside the cabin: what stands between it and the craft is not drawn.
// In metres, the craft at the origin, turned the way the tube is: the same mesh and light in both worlds.
import {BackSide, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, LatheGeometry, MathUtils, Mesh, ShaderMaterial, Vector2} from 'three';
import {NOISE_GLSL} from '../../src/core/lighting.js';
import {FINISH_GLSL} from '../../src/core/surface-finish.js';
import {createIrisGeometry, IRIS_GLSL} from './iris.js';
import {DAY, LENGTH_KM, RING_STEP, SHAFT_GLSL, TOP_RING} from './shaft.js';
import {SHAFT_KM} from './layout.js';

// m: its radius, and from the craft up to its roof and down to its floor.
export const ARC_LAYER = 3;               // for what writes no depth: a page that draws the craft before the world draws this layer again, after it
export const CABIN = {radius: 18, half: 17};
export const GLOW = {ring: 0xd3e4f5, arc: 0x9fb0ff, strip: 5.5, deck: .85, own: .75, plates: .5};   // colours; brightness of a strip, of its light, of the cabin's own lamps beside the light that comes in, and of the riveted steel
export const CAR = {parts: 6, inner: 8, outer: 13.5, y: -5.6, waits: 1.5, thick: .9, gap: .004, claw: [[12.4, -5.4, 1.1], [13.9, -1.5, .95], [13.2, 2.6, .7], [11, 4.6, .35], [9.4, 4.9, .14]]};   // waits: m over the floor, until the cabin is there
// One between every two claws. m: half its width and height, its corners, its middle over the craft, its frame, and one slat of its shutter.
const WINDOW = {x: 7, y: 9.5, corner: 2.2, high: 1.5, frame: .7, slat: 1.6};
const PLATE = {unit: 2.4, round: 12, high: 3.8, rib: .9};   // m of the cabin to a unit of PLATE_GLSL; plates round it; m high; half a rib
const LAMP = {inset: 1.4, strip: .16};    // m from floor and roof to the cabin's rings of light, half as high as they are
const RIM = {wide: 2, high: .6, inset: .5, skirt: 3};   // m: the kerb round floor and roof, how far it stands out from the wall, and how far it reaches over that
const PASS = 42;                          // m: rings of the tube that go by light the cabin as if they were this far apart
// Shares of `built`: the car is up, the wall starts to rise with the roof, it stands, and then the roof shuts.
const STAGE = {car: .6, rises: .25, stands: .8};
// The tube outside is drawn this much smaller, towards the eye, so that it fits before the camera's far end: it looks the same.
const TUBE = {scale: .053, sides: 96};
const CLEAR = [7, 11];                    // m from the eye: nearer than that the car is not drawn
const COME = {aside: 3, late: .45};       // m from the side that a part comes, and how much later the last one leaves (share)

const {euclideanModulo, smoothstep} = MathUtils, TURN = (1 / (Math.PI * 2)).toFixed(8), {radius: R, half: H} = CABIN;
const f = value => value.toFixed(4), glsl = hex => `vec3(${new Color(hex).toArray().map(f).join(', ')})`;
// Light at a place: of the cabin's two rings, of the tube's that go by outside while the shutters are open, and of the arcs.
// at: m from the craft; n: which way the face looks. A ring lights all round: what looks at the wall takes its light
// whatever way it turns, what looks up or down only from the rings above or below.
const LIGHT = /* glsl */`
uniform float uAway, uPass, uWindow, uShare, uArc;
varying vec3 vAt, vFace, vViewPosition, vToEye;
float ringAt(float high, vec3 n) { return (0.45 * length(n.xz) * ${f(R)} + max(n.y * high, 0.0)) * ${f(R)} / (${f(R * R)} + 6.0 * high * high); }
vec3 ringLight(vec3 at, vec3 n) {
  float sum = 0.2 + ${f(GLOW.own)} * (ringAt(uAway + ${f(H - LAMP.inset)} - at.y, n) + ringAt(uAway - ${f(H - LAMP.inset)} - at.y, n)), off = length(at);
  for (int i = -1; i <= 1; i++) sum += 2.0 * uWindow * ringAt(uPass + float(i) * ${f(PASS)} - at.y, n);
  return ${glsl(GLOW.ring)} * sum * ${f(GLOW.deck)} + ${glsl(GLOW.arc)} * uArc * max(dot(n, -at) / off, 0.0) * 260.0 / (120.0 + off * off);
}`;
const VERTEX = (body, declarations = '') => /* glsl */`
varying vec3 vAt, vFace, vViewPosition, vToEye;
uniform float uAway, uBuilt, uY;
${declarations}
void main() {
  vec3 at = position, face = normal;
  ${body}
  vAt = at; vFace = face;
  vec4 seen = modelViewMatrix * vec4(at, 1.0);
  vViewPosition = -seen.xyz;
  vToEye = transpose(mat3(modelViewMatrix)) * vViewPosition;
  gl_Position = projectionMatrix * seen;
}`;
// Worn steel close by: broad stains and fine grain. at: m on the steel itself, which moves with it.
const STEEL = /* glsl */`
vec3 steel(vec3 at, vec3 base) {
  float fine = 1.0 - smoothstep(0.03, 0.2, length(fwidth(at)));
  return base * (0.78 + 0.28 * (valueNoise(at * 0.35) - 0.3) + 0.35 * (mix(0.5, valueNoise(at * vec3(9.0, 2.0, 9.0)), fine) - 0.5));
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
    for (const end of [first, first + STEPS * outline.length]) index.push(end, end + 1, end + 4, end, end + 4, end + 5);   // the faces between two parts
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

// Returns {group, uniforms, tube, pose(ride, scroll, arc), dispose()}.
export function createCabin() {
  const group = new Group();
  const uniforms = {uAway: {value: 0}, uPass: {value: 0}, uWindow: {value: 0}, uShare: {value: 0}, uArc: {value: 0}, uBuilt: {value: 0}, uTop: {value: 0}, uGrows: {value: 0}, uDepth: {value: 0}, uHides: {value: 0}, uDay: {value: 0}};
  const make = (vertex, fragment, own = {}, side = DoubleSide) => new ShaderMaterial({uniforms: {...uniforms, ...own}, vertexShader: vertex, fragmentShader: `${LIGHT}\n${FINISH_GLSL}\n${STEEL}\n${fragment}`, side});
  const wall = new Mesh(new CylinderGeometry(R, R, H * 2, 72, 1, true), make(VERTEX('at.y += uAway;'), /* glsl */`
    ${SHAFT_GLSL}
    uniform float uTop, uGrows;
    void main() {
      vec3 own = vAt - vec3(0.0, uAway, 0.0), out_ = vec3(vAt.x, 0.0, vAt.z) / ${f(R)}, round_ = vec3(-out_.z, 0.0, out_.x);
      if (own.y > uTop) discard;
      float turn = atan(own.z, own.x) * 0.15915494, cell = ${f(Math.PI * 2 * R / CAR.parts)}, pixel = 0.7 * length(fwidth(own));
      // The window: m from its middle, and from its edge, below 0 inside.
      vec2 on = vec2((fract(turn * ${f(CAR.parts)}) - 0.5) * cell, own.y - ${f(WINDOW.high)});
      float edge = length(max(abs(on) - vec2(${f(WINDOW.x - WINDOW.corner)}, ${f(WINDOW.y - WINDOW.corner)}), 0.0)) - ${f(WINDOW.corner)};
      // Two shutters slide away from its middle, up and down.
      float gap = abs(on.y) - ${f(WINDOW.y)} * uWindow;
      if (edge < 0.0 && gap < 0.0) discard;
      vec3 n = -out_, base;
      float shade = 1.0;
      if (edge < 0.0) {
        float slat = fract(gap / ${f(WINDOW.slat)}) - 0.5;
        n = normalize(n + vec3(0.0, slat * 0.8 * sign(on.y), 0.0));
        base = steel(vec3(on.x, gap, turn * 40.0), vec3(0.13, 0.135, 0.15));
        shade = (1.0 - 0.7 * smoothstep(0.44, 0.49, abs(slat))) * (0.35 + 0.65 * smoothstep(0.0, 0.8, -edge));
      } else {
        vec2 plate = vec2(turn * ${f(PLATE.round)}, own.y / ${f(PLATE.high)});
        plate.x += 0.5 * mod(floor(plate.y), 2.0);
        Plated plated = platesAt(plate, vec2(${f(Math.PI * 2 * R / PLATE.round / PLATE.unit)}, ${f(PLATE.high / PLATE.unit)}), vec3(floor(plate), 3.0), ${f(PLATE.round)}, own / ${f(PLATE.unit)}, pixel / ${f(PLATE.unit)});
        // A rib behind every claw, and a frame round every window.
        float rib = (fract(turn * ${f(CAR.parts)} + 0.5) - 0.5) * cell / ${f(PLATE.rib)}, frame = 1.0 - step(${f(WINDOW.frame)}, edge);
        n = normalize(n + round_ * plated.lean.x + vec3(0.0, plated.lean.y, 0.0) + round_ * (abs(rib) < 1.0 ? rib * 0.9 : 0.0));
        base = mix(plated.steel * ${f(GLOW.plates)}, steel(own, vec3(0.24, 0.245, 0.26)), max(frame, step(abs(rib), 1.0)));
        shade = mix(plated.shade, 1.0 - 0.6 * smoothstep(${f(WINDOW.frame - .12)}, ${f(WINDOW.frame)}, edge), frame);
      }
      vec3 colour = base * shade * ringLight(vAt, n);
      // The rings of light under the roof and over the floor, and a thin line round every window.
      float strip = 1.0 - smoothstep(${f(LAMP.strip)}, ${f(LAMP.strip)} + pixel, abs(abs(own.y) - ${f(H - LAMP.inset)}));
      float line = (1.0 - smoothstep(0.03, 0.03 + pixel, abs(edge - ${f(WINDOW.frame * 1.4)}))) * min(1.0, 0.1 / pixel);
      colour = mix(colour, ${glsl(GLOW.ring)} * ${f(GLOW.strip)}, strip) + ${glsl(GLOW.arc)} * line;
      // While it builds itself its edge glows.
      colour += ${glsl(GLOW.arc)} * uGrows * 6.0 * exp(-2.5 * (uTop - own.y));
      gl_FragColor = vec4(colour * uShare, 1.0);
    }`, {}, BackSide));
  // Floor and roof: iris blades in a kerb with a ring of light. side: 1 the roof, -1 the floor. Seen from inside only.
  const kerb = side => new LatheGeometry([[R - RIM.inset, -1.6], [R - RIM.inset, RIM.high], [R - RIM.inset, RIM.high], [R + RIM.wide * .55, RIM.high], [R + RIM.wide * .55, RIM.high], [R + RIM.wide, -.5], [R + RIM.wide, -.5], [R + RIM.wide, -RIM.skirt]].map(([r, y]) => new Vector2(r, y * side)), 72);
  const [roof, floor] = [1, -1].map(side => {
    const own = {uOpen: {value: 0}, uY: {value: side * H}};
    const blades = new Mesh(createIrisGeometry(), make(VERTEX(`at = vec3(at.x * ${f(R)}, uY + uAway, at.z * ${f(R)}); face = vec3(0.0, 1.0, 0.0);`), /* glsl */`
      ${IRIS_GLSL}
      uniform float uOpen;
      void main() {
        if (vToEye.y * ${f(side)} > 0.0) discard;
        float blade, rim, cover; vec2 on, lean;
        if (!irisAt(vAt.xz / ${f(R)}, uOpen, blade, on, rim, cover, lean)) discard;
        vec3 n = normalize(vec3(lean.x * 0.14, ${f(-side)}, lean.y * 0.14));
        vec3 base = steel(vec3(on.x, blade * 0.3, on.y) * ${f(R)}, vec3(0.17, 0.175, 0.19)) * irisShade(rim, cover, length(fwidth(vAt)) / ${f(R)});
        float edge = ${f(R)} - length(vAt.xz);
        gl_FragColor = vec4(base * (ringLight(vAt, n) + ${glsl(GLOW.ring)} * (0.35 + 1.6 / (1.0 + edge * edge * 0.02))) * uShare, 1.0);
      }`, own));
    const rim = new Mesh(kerb(side), make(VERTEX('at.y += uY + uAway;'), /* glsl */`
      uniform float uY;
      void main() {
        vec3 n = normalize(vFace) * (dot(vFace, vToEye) < 0.0 ? -1.0 : 1.0);
        float r = length(vAt.xz), strip = 1.0 - smoothstep(0.3, 0.3 + fwidth(r), abs(r - ${f(R + .4)}));
        vec3 colour = steel(vAt - vec3(0.0, uY + uAway, 0.0), vec3(0.08, 0.09, 0.12)) * (ringLight(vAt, n) + ${glsl(GLOW.ring)} * 0.15);
        gl_FragColor = vec4(mix(colour, ${glsl(GLOW.ring)} * ${f(GLOW.strip)}, strip) * uShare, 1.0);
      }`, own));
    return {own, blades, rim};
  });
  const car = new Mesh(carGeometry(), make(VERTEX(/* glsl */`
    float s = clamp((uBuilt - part.x * ${f(COME.late)}) / ${f(1 - COME.late)}, 0.0, 1.0); s = s * s * (3.0 - 2.0 * s);
    at.xz += part.yz * ${f(COME.aside)} * (1.0 - s) * (1.0 + 2.0 * s) * 0.8;
    at.y += ${f(CAR.waits - H - CAR.y)} * (1.0 - s) + uAway;`, 'attribute vec3 part;'), /* glsl */`
    void main() {
      // A claw right before the eye does not hide the craft.
      if (hash12(gl_FragCoord.xy) > smoothstep(${f(CLEAR[0])}, ${f(CLEAR[1])}, length(vViewPosition))) discard;
      vec3 n = normalize(vFace) * (dot(vFace, vToEye) < 0.0 ? -1.0 : 1.0);
      vec3 colour = steel(vAt, vec3(0.19, 0.195, 0.21)) * ringLight(vAt, n);
      // A line of light round the inner edge of the ring.
      float r = length(vAt.xz);
      colour += ${glsl(GLOW.arc)} * 1.8 * (1.0 - smoothstep(0.1, 0.1 + fwidth(r), abs(r - ${f(CAR.inner + .5)}))) * step(0.5, vFace.y) * step(vAt.y, ${f(CAR.y + .1)});
      gl_FragColor = vec4(colour * uShare, 1.0);
    }`));
  const tube = new Mesh(new CylinderGeometry(SHAFT_KM.radius, SHAFT_KM.radius, LENGTH_KM, TUBE.sides).translate(0, -LENGTH_KM / 2, 0), new ShaderMaterial({
    side: BackSide, transparent: true, depthWrite: false, uniforms,
    vertexShader: /* glsl */`
      uniform float uDepth;
      varying vec3 vKm;   // from the axis, and from the crater's floor
      varying float vEnd;
      void main() {
        vKm = position; vEnd = normal.y;
        vec3 eye = -(transpose(mat3(modelViewMatrix)) * modelViewMatrix[3].xyz), at = (position + vec3(0.0, uDepth, 0.0)) * 1000.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(eye + (at - eye) * ${f(TUBE.scale)}, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uHides, uDay;
      varying vec3 vKm;
      varying float vEnd;
      ${NOISE_GLSL}
      ${SHAFT_GLSL}
      void main() {
        float r = length(vKm.xz), pixel = 0.7 * length(fwidth(vKm)), strip;
        vec3 out_ = vec3(vKm.x, 0.0, vKm.z) / max(r, 0.001), round_ = vec3(-out_.z, 0.0, out_.x);
        Plated plated = shaftPlates(atan(vKm.z, vKm.x) * ${TURN}, vKm.y, vKm, pixel);
        vec3 n = normalize(-out_ + round_ * plated.lean.x + vec3(0.0, plated.lean.y, 0.0)), rings = shaftRings(${f(SHAFT_KM.radius)}, vKm.y, vec2(dot(n, out_), n.y), pixel, strip);
        vec3 colour = mix(plated.steel * plated.shade * rings, RING_GLOW, strip);
        // Its ends: the sky in the mouth, and the dark.
        if (vEnd > 0.5) colour = vec3(${DAY.tone.map(f).join(', ')}) * uDay * ${f(DAY.level)} * (1.0 - ${f(DAY.edge / SHAFT_KM.radius)} * r);
        if (vEnd < -0.5) colour = vec3(0.0);
        gl_FragColor = vec4(colour, uHides);
      }`,
  }));
  tube.renderOrder = -1;   // under the arcs
  group.add(tube, wall, roof.blades, roof.rim, floor.blades, floor.rim, car);
  for (const mesh of group.children) mesh.frustumCulled = false;
  return {
    group, uniforms,
    // m up from the craft to the floor.
    base: ride => -H - ride.away,
    // arc: brightness of the arcs.
    pose(ride, arc) {
      const {built, windows} = ride, stands = smoothstep(built, STAGE.rises, STAGE.stands), top = H * (2 * stands - 1);
      uniforms.uAway.value = -ride.away;
      uniforms.uTop.value = roof.own.uY.value = top;
      uniforms.uGrows.value = built < 1 && stands > 0 ? 1 - smoothstep(built, STAGE.stands, 1) : 0;
      uniforms.uBuilt.value = Math.min(1, built / STAGE.car);
      uniforms.uWindow.value = windows.open;
      uniforms.uShare.value = ride.phase === 'pull' || ride.phase === 'catch' ? 1 : ride.share;   // coming, it brings its own light out of the dark
      uniforms.uArc.value = arc;
      uniforms.uDepth.value = ride.depth;
      uniforms.uHides.value = ride.hides;
      uniforms.uDay.value = smoothstep(ride.way, .75, 1);   // the sky in the mouth: black outside, bright inside
      // Where between two of them the tube's rings stand, from -.5 to .5.
      uniforms.uPass.value = (euclideanModulo((ride.depth + TOP_RING) / RING_STEP + .5, 1) - .5) * PASS;
      roof.own.uOpen.value = 1 - smoothstep(built, STAGE.stands, 1);
      // On the way the floor opens too: the tube goes down into the dark under the craft.
      floor.own.uOpen.value = windows.open;
      // While the arcs pull the craft to the middle nothing of it has come yet.
      floor.blades.visible = floor.rim.visible = car.visible = ride.phase !== 'pull';
      wall.visible = roof.rim.visible = stands > 0;
      roof.blades.visible = roof.own.uOpen.value < 1;
      // Half there it goes over the world, whole it is the world: then what glows on the craft goes over it.
      tube.visible = ride.hides > 0;
      tube.layers.set(ride.sealed ? 0 : ARC_LAYER);
      group.visible = ride.active && uniforms.uShare.value > 0;
    },
    car,
    // How bright the ring of the tube that goes by is on the craft, and where: 0 to 1, and m up.
    get passing() { return {share: uniforms.uWindow.value * Math.cos(Math.PI * uniforms.uPass.value / PASS) ** 2, y: uniforms.uPass.value}; },
    dispose() { for (const mesh of group.children) { mesh.geometry.dispose(); mesh.material.dispose(); } },
  };
}
