// An iris door: blades that swing on a pin at the rim, overlap when shut and slide into the wall when open. One door for
// every opening of the Moon: whoever draws it gives it a material that calls irisBlade() in its vertex shader.
// Counted in radii of the opening: the door fills a circle of radius 1 in the plane y = 0.
import {BufferAttribute, BufferGeometry, MathUtils} from 'three';

const {degToRad} = MathUtils;
// A blade is a piece of ring: how wide, how far round, and how far it swings in from beside the opening until the door is
// shut. steps: faces along and across it. slope: how much each blade leans, so that one is told from the next.
export const IRIS = Object.freeze({blades: 12, wide: .4, span: degToRad(110), swing: degToRad(62), steps: [20, 2], slope: .16});
const PIN = 1 + IRIS.wide / 2;

// Of a blade: across and along it, 0 to 1, and which one it is.
export function createIrisGeometry() {
  const [along, across] = IRIS.steps, at = [], index = [];
  for (let blade = 0; blade < IRIS.blades; blade++) {
    const first = at.length / 3;
    for (let i = 0; i <= along; i++) for (let j = 0; j <= across; j++) at.push(j / across, i / along, blade);
    for (let i = 0; i < along; i++) for (let j = 0; j < across; j++) {
      const a = first + i * (across + 1) + j, b = a + across + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  geometry.setIndex(index);
  return geometry;
}
// Where a place of a blade is in the plane of the door. open: 0 shut, 1 wholly open. The same as irisBlade below.
export function bladeAt(across, along, blade, open, out) {
  const r = 1 + IRIS.wide * across, a = IRIS.span * along, x = r * Math.cos(a) - PIN, z = r * Math.sin(a);
  const swing = IRIS.swing * (1 - open), turn = blade / IRIS.blades * Math.PI * 2;
  const u = x * Math.cos(swing) - z * Math.sin(swing) + PIN, v = x * Math.sin(swing) + z * Math.cos(swing);
  return out.set(u * Math.cos(turn) - v * Math.sin(turn), u * Math.sin(turn) + v * Math.cos(turn));
}
const f = value => value.toFixed(5);
// xz: the place in the plane, y: how high in the stack of blades, 0 to 1. lean: which way the blade's upper face leans.
export const IRIS_GLSL = /* glsl */`
vec3 irisBlade(vec3 blade, float open, out vec3 lean) {
  float r = 1.0 + ${f(IRIS.wide)} * blade.x, a = ${f(IRIS.span)} * blade.y, swing = ${f(IRIS.swing)} * (1.0 - open), turn = blade.z * ${f(Math.PI * 2 / IRIS.blades)};
  vec2 at = r * vec2(cos(a), sin(a)) - vec2(${f(PIN)}, 0.0);
  at = vec2(at.x * cos(swing) - at.y * sin(swing) + ${f(PIN)}, at.x * sin(swing) + at.y * cos(swing));
  float way = turn + swing + 0.5 * ${f(IRIS.span)};
  lean = normalize(vec3(cos(way) * ${f(IRIS.slope)}, 1.0, sin(way) * ${f(IRIS.slope)}));
  return vec3(at.x * cos(turn) - at.y * sin(turn), 1.0 - blade.y, at.x * sin(turn) + at.y * cos(turn));
}`;
// A door that opens and shuts by itself. seconds: from one to the other.
export function createDoor(seconds, open = 0) {
  return {
    open, want: open > 0,
    update(dt) { this.open = MathUtils.clamp(this.open + (this.want ? dt : -dt) / seconds, 0, 1); },
  };
}
