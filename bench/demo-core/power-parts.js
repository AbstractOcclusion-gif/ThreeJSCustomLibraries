// The high-voltage parts of the Moon, turned on a lathe as real ones are: towers with a stack of glazed insulators, a
// wound copper coil and spun aluminium toroids, and the small coils of the rings. In metres of the truss library, the
// axis on y, y growing towards the core.
import {BufferAttribute, Color, LatheGeometry, ShaderMaterial, TorusGeometry, Vector2} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {FINISH_GLSL} from '../../src/core/surface-finish.js';
import {METRE} from './skeleton.js';
import {LIGHT_GLSL} from './steel.js';

// color, metal, rough; lines: grooves or windings over one metre of its outline; relief: how deep they look.
const STUFF = {
  steel: {color: 0xc5c6c8, metal: 1, rough: .5, lines: 0, relief: 0},
  aluminium: {color: 0xd8dadc, metal: 1, rough: .26, lines: 14, relief: .1},
  copper: {color: 0xc87b4a, metal: 1, rough: .3, lines: 13, relief: .75},
  brass: {color: 0xcaa35a, metal: 1, rough: .22, lines: 0, relief: 0},
  porcelain: {color: 0x5a2c1c, metal: 0, rough: .12, lines: 0, relief: 0},
};
const SIDES = {full: 36, plain: 12}, SHED = {pitch: .34, wide: .46, narrow: .33, core: .2};       // m: glazed discs, wide and narrow in turn
const TORUS_SEGMENTS = 16;                                                                       // sheets a toroid is welded from
// Along the tower: insulators inside the lattice between grading rings, then the head past its tip. [y, ...], m.
const COLUMN = {from: 1.2, to: 17, sections: 4, gap: .5, ring: [.5, .07]};
const HEAD = {
  collar: [[17.3, .5], [17.3, 1.05], [17.55, 1.05], [17.55, .7], [18.1, .7], [18.1, .95], [18.35, .95], [18.35, .6]],
  coil: {from: 18.35, to: 20, radius: .62}, cap: [[20, .6], [20, .9], [20.18, .9], [20.18, .3]],
  corona: {y: 17.2, ring: 1.75, tube: .14},
  toroids: [{y: 20.75, ring: 2.3, tube: .66}, {y: 21.95, ring: 1.25, tube: .4}],
  plates: [[20.75, 1.75], [21.95, .95]], rod: {from: 20.1, to: 23.1, radius: .13}, ball: .34,
};
export const TOWER_SPARK = (HEAD.rod.to + HEAD.ball) * METRE;                                     // units from the hull to where its arcs leave
// The head of a tower as rods for a pilot, in units: [a, b, radius], each end [out from its axis, round it (rad), from the hull].
const HOOP_SIDES = 8;
export const TOWER_HEAD = [
  [[0, 0, COLUMN.to * METRE], [0, 0, HEAD.rod.from * METRE], HEAD.coil.radius * METRE],
  [[0, 0, HEAD.rod.from * METRE], [0, 0, TOWER_SPARK], HEAD.ball * METRE],
  ...HEAD.toroids.flatMap(({y, ring, tube}) => Array.from({length: HOOP_SIDES}, (_, i) => [i, i + 1].map(k => [ring * METRE, k / HOOP_SIDES * Math.PI * 2, y * METRE]).concat(tube * METRE))),
];
export const TOWER_TOROID = {y: HEAD.toroids[0].y * METRE, ring: HEAD.toroids[0].ring * METRE, tube: HEAD.toroids[0].tube * METRE};   // units, from the hull
const COIL = {base: [[0, .62], [.12, .62], [.12, .5], [.2, .5]], from: .2, to: 1.05, radius: .44, flange: [[1.05, .43], [1.05, .58], [1.15, .58], [1.15, .25]], sheds: [1.2, 1.75], toroid: {y: 1.85, ring: .34, tube: .13}, rod: {from: 1.7, to: 2.2, radius: .06}, ball: .11};
export const COIL_HEIGHT = (COIL.rod.to + COIL.ball) * METRE;

// segments: seams across the part, 0 for none.
function part(geometry, stuff, segments = 0) {
  const {color, metal, rough, lines, relief} = STUFF[stuff], tone = new Color(color), {count} = geometry.getAttribute('position');
  const fill = (...values) => new BufferAttribute(new Float32Array(Array.from({length: count}, () => values).flat()), values.length);
  geometry.setAttribute('paint', fill(tone.r, tone.g, tone.b));
  geometry.setAttribute('look', fill(metal, rough, lines, relief));
  geometry.setAttribute('segments', fill(segments));
  return geometry;
}
// outline: [[y, radius], ...]. The uv runs in turns round the axis and in metres along the outline.
function turned(outline, stuff, sides) {
  // Every corner twice, so that it stays sharp.
  const sharp = outline.length < 9 ? outline.flatMap((p, i) => (i && i < outline.length - 1 ? [p, p] : [p])) : outline, geometry = new LatheGeometry(sharp.map(([y, r]) => new Vector2(r, y)), sides), uv = geometry.getAttribute('uv');
  let along = 0;
  const metres = sharp.map(([y, r], i) => (i ? along += Math.hypot(y - sharp[i - 1][0], r - sharp[i - 1][1]) : 0));
  for (let i = 0; i < uv.count; i++) uv.setY(i, metres[i % sharp.length]);
  return part(geometry, stuff);
}
function toroid({y, ring, tube}, stuff, sides, segments = 0) {
  const geometry = new TorusGeometry(ring, tube, Math.round(sides * .5), sides + 4).rotateX(Math.PI / 2).translate(0, y, 0), uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 2 * Math.PI * tube);
  return part(geometry, stuff, segments);
}
const cylinder = (from, to, radius, stuff, sides) => turned([[from, radius], [to, radius]], stuff, sides);
const closed = (from, to, radius, stuff, sides) => turned([[from, 0], [from, radius], [to, radius], [to, 0]], stuff, sides);
const ball = (y, radius, sides) => turned(Array.from({length: 13}, (_, i) => [y - radius * Math.cos(i / 12 * Math.PI), radius * Math.sin(i / 12 * Math.PI)]), 'brass', sides);
function sheds(from, to, scale, sides) {
  const many = Math.max(2, Math.round((to - from) / (SHED.pitch * scale))), step = (to - from) / many;
  // Each disc droops and has a round lip.
  return turned(Array.from({length: many}, (_, i) => {
    const y = from + i * step, wide = (i % 2 ? SHED.narrow : SHED.wide) * scale, core = SHED.core * scale;
    return [[y, core], [y + step * .22, core], [y + step * .42, wide * .96], [y + step * .52, wide], [y + step * .6, wide * .95], [y + step * .72, core * 1.15]];
  }).flat().concat([[to, SHED.core * scale]]), 'porcelain', sides);
}
export function createTowerPower(detail = 'full') {
  const sides = SIDES[detail], full = detail === 'full', parts = [], {coil, corona, toroids, plates, rod} = HEAD;
  const length = (COLUMN.to - COLUMN.from) / COLUMN.sections;
  for (let i = 0; full && i < COLUMN.sections; i++) {
    const from = COLUMN.from + i * length;
    parts.push(sheds(from + COLUMN.gap / 2, from + length - COLUMN.gap / 2, 1, 20), cylinder(from - COLUMN.gap / 2, from + COLUMN.gap / 2, SHED.core * 1.5, 'aluminium', 16), toroid({y: from, ring: COLUMN.ring[0], tube: COLUMN.ring[1]}, 'aluminium', 20));
  }
  parts.push(turned(HEAD.collar, 'steel', sides), cylinder(coil.from, coil.to, coil.radius, 'copper', sides), turned(HEAD.cap, 'aluminium', sides), toroid(corona, 'aluminium', sides));
  toroids.forEach((t, i) => parts.push(toroid(t, 'aluminium', sides, TORUS_SEGMENTS), turned([[plates[i][0] - .05, .1], [plates[i][0] - .05, plates[i][1]], [plates[i][0] + .05, plates[i][1]], [plates[i][0] + .05, .1]], 'aluminium', sides)));
  parts.push(cylinder(rod.from, rod.to, rod.radius, 'brass', 12), ball(rod.to, HEAD.ball, sides / 2));
  return merged(parts);
}
export function createRingCoil(detail = 'full') {
  if (detail === 'plain') return merged([closed(0, COIL.from, .55, 'steel', 6), closed(COIL.from, COIL.to, COIL.radius, 'copper', 6), closed(COIL.to, COIL.rod.from, SHED.narrow * .62, 'porcelain', 5), closed(COIL.toroid.y - .1, COIL.toroid.y + .1, COIL.toroid.ring + COIL.toroid.tube, 'aluminium', 8), closed(COIL.rod.from, COIL.rod.to + COIL.ball, COIL.rod.radius, 'brass', 4)]);
  const sides = 14;
  return merged([
    turned(COIL.base, 'steel', sides), cylinder(COIL.from, COIL.to, COIL.radius, 'copper', sides), turned(COIL.flange, 'steel', sides), sheds(...COIL.sheds, .62, 10),
    toroid(COIL.toroid, 'aluminium', 12), cylinder(COIL.rod.from, COIL.rod.to, COIL.rod.radius, 'brass', 6), ball(COIL.rod.to, COIL.ball, 8),
  ]);
}
function merged(parts) {
  const geometry = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return geometry;
}
// sparks: where arcs leave, [Vector3], and charge: how strongly each one glows just now, 0 to 1; both live, or none.
export function createPowerMaterial(light, {sparks = [], charge = []} = {}) {
  const many = sparks.length;
  return new ShaderMaterial({
    defines: {SPARKS: many}, uniforms: {...light, uGlow: {value: new Color(0x6f8cff)}, ...(many && {uSparks: {value: sparks}, uCharge: {value: charge}})},
    vertexShader: /* glsl */`
      attribute vec3 paint;
      attribute vec4 look;
      attribute float segments;
      varying vec3 vAt, vFacing, vViewPosition, vPaint, vRest;
      varying vec4 vLook;
      varying vec3 vUv;
      void main() {
        mat4 place = modelMatrix * instanceMatrix;
        vec4 at = place * vec4(position, 1.0), seen = viewMatrix * at;
        vAt = at.xyz; vFacing = mat3(place) * normal; vViewPosition = -seen.xyz / ${METRE.toFixed(4)};
        vPaint = paint; vLook = look; vUv = vec3(uv, segments);
        vRest = position + 30.0 * fract(instanceMatrix[3].xyz * 7.3);
        gl_Position = projectionMatrix * seen;
      }`,
    fragmentShader: /* glsl */`
      ${LIGHT_GLSL}
      varying vec3 vAt, vFacing, vViewPosition, vPaint, vRest;
      varying vec4 vLook;
      varying vec3 vUv;
      ${FINISH_GLSL}
      uniform vec3 uGlow;
      #if SPARKS > 0
      uniform vec3 uSparks[SPARKS];
      uniform float uCharge[SPARKS];
      #endif
      void main() {
        vec3 normal = normalize(mat3(viewMatrix) * vFacing), base = vPaint;
        float metal = vLook.x, rough = vLook.y;
        // Windings and the marks of the lathe, each a small round ridge, until they are finer than a pixel.
        float turn = vUv.y * vLook.z, blur = fwidth(turn), seen = step(0.5, vLook.z) * (1.0 - smoothstep(0.2, 0.6, blur)), across = fract(turn) * 2.0 - 1.0;
        normal = normalize(normal + finishAlong(finishSlope(vUv.y, normal)) * across * vLook.w * seen);
        base *= 1.0 - vLook.w * mix(0.35, smoothstep(0.5, 1.0, abs(across)) * 0.8, seen);
        // Sheets of a toroid meet in a welded seam with a row of rivets on either side.
        if (vUv.z > 0.5) {
          float sheet = vUv.x * vUv.z, off = abs(fract(sheet) - 0.5), wide = fwidth(sheet), cut = (1.0 - smoothstep(0.006, 0.006 + 1.5 * wide, 0.5 - off)) * min(1.0, 0.012 / wide);
          vec2 stud = vec2(abs(0.5 - off - 0.045) * 0.9, (abs(fract(vUv.y * 6.0) - 0.5)) / 6.0);
          float head = 1.0 - smoothstep(0.012, 0.02, length(stud));
          base *= 1.0 - 0.7 * cut;
          rough += 0.25 * cut + 0.2 * head;
          base *= 1.0 - 0.35 * head;
        }
        // Handled, scorched and dusty: no two square metres shine alike.
        float broad = valueNoise(vRest * 0.9), fine = valueNoise(vRest * vec3(5.0, 1.2, 5.0)), film = smoothstep(0.35, 0.95, broad * 0.6 + fine * 0.4);
        base = mix(base, base * vec3(0.42, 0.38, 0.36), film * 0.75);
        rough = clamp(rough + 0.35 * film, 0.05, 1.0);
        vec3 n = normalize(transpose(mat3(viewMatrix)) * normal);
        vec3 color = finished(vAt, n, base, metal, rough);
        #if SPARKS > 0
        // Corona: a violet breath round the electrode, bright only while an arc stands on it. Its light on the part
        // is a lamp of the rig (towers.js).
        for (int i = 0; i < SPARKS; i++) color += uGlow * uCharge[i] * 0.9 * exp(-distance(vAt, uSparks[i]) * 26.0);
        #endif
        gl_FragColor = vec4(hazed(color, vAt), 1.0);
      }`,
  });
}
