// An iris door: blades that swing on a pin at the rim, overlap when shut and slide into the wall when open. One door for
// every opening of the Moon: whoever draws it lays a flat disc in the opening and asks irisAt() in its pixel shader which
// blade is on top there. So no blade ever cuts through another, whatever the distance.
// Counted in radii of the opening: the door fills a circle of radius 1.
import {MathUtils, RingGeometry} from 'three';

const {degToRad} = MathUtils;
const WIDE = .5, PIN = 1 + WIDE / 2;
// A blade is a piece of ring: how wide, how far round, and how far it swings in from beside the opening until its inner
// edge runs through the middle, where all of them meet. With this width and span every place has a blade, and only one
// that no other covers (tests/demo-core/ride.test.js).
export const IRIS = Object.freeze({blades: 12, wide: WIDE, span: degToRad(69), swing: 2 * Math.asin(1 / (2 * PIN)) * 1.0005});
const DISC = [6, 72];   // faces from the middle to the rim, and round

export const createIrisGeometry = () => new RingGeometry(0, 1, DISC[1], DISC[0]).rotateX(-Math.PI / 2);
// How far inside blade k a place is, below 0 outside it. The same as irisInside below.
export function insideBlade(x, z, k, open) {
  const turn = k / IRIS.blades * Math.PI * 2, swing = IRIS.swing * (1 - open);
  const a = x * Math.cos(turn) + z * Math.sin(turn) - PIN, b = z * Math.cos(turn) - x * Math.sin(turn);
  const u = a * Math.cos(swing) + b * Math.sin(swing) + PIN, v = b * Math.cos(swing) - a * Math.sin(swing), r = Math.hypot(u, v);
  return Math.min(r - 1, 1 + WIDE - r, v, u * Math.sin(IRIS.span) - v * Math.cos(IRIS.span));
}
const f = value => value.toFixed(6);
// irisAt(): false where the door is open. blade: which one is on top; on: where on it, across from its inner edge and
// round, in radii; edge: how far that place is from its border; cover: how far from the border of the blade that lies over
// it: near 0 stands its shadow. lean: which way that blade leans, so that one is told from the next.
export const IRIS_GLSL = /* glsl */`
vec2 irisOn(vec2 at, vec2 swing) { at.x -= ${f(PIN)}; return vec2(at.x * swing.x + at.y * swing.y + ${f(PIN)}, at.y * swing.x - at.x * swing.y); }
float irisInside(vec2 on) { float r = length(on); return min(min(r - 1.0, ${f(1 + WIDE)} - r), min(on.y, on.x * ${f(Math.sin(IRIS.span))} - on.y * ${f(Math.cos(IRIS.span))})); }
bool irisAt(vec2 at, float open, out float blade, out vec2 on, out float edge, out float cover, out vec2 lean) {
  const vec2 STEP = vec2(${f(Math.cos(Math.PI * 2 / IRIS.blades))}, ${f(Math.sin(Math.PI * 2 / IRIS.blades))});
  float turn = ${f(IRIS.swing)} * (1.0 - open);
  vec2 swing = vec2(cos(turn), sin(turn)), way = vec2(1.0, 0.0);
  // The last blade lies over the first.
  float over = irisInside(irisOn(vec2(at.x * STEP.x - at.y * STEP.y, at.y * STEP.x + at.x * STEP.y), swing));
  blade = -1.0; on = lean = vec2(0.0); edge = cover = 0.0;
  for (int k = 0; k < ${IRIS.blades}; k++) {
    vec2 here = irisOn(vec2(at.x * way.x + at.y * way.y, at.y * way.x - at.x * way.y), swing);
    float inside = irisInside(here);
    // The middle, where all meet, goes to the first.
    if (inside > 0.0 && (over <= 0.0 || (blade < 0.0 && dot(at, at) < 0.0004))) { blade = float(k); on = here; edge = inside; cover = -over; lean = way; }
    over = inside;
    way = vec2(way.x * STEP.x - way.y * STEP.y, way.y * STEP.x + way.x * STEP.y);
  }
  on = vec2(length(on) - 1.0, atan(on.y, on.x));
  return blade >= 0.0;
}
// Where a place of a blade is while the door is shut. on, blade: from irisAt().
vec2 irisLay(float blade, vec2 on) {
  float turn = blade * ${f(Math.PI * 2 / IRIS.blades)};
  vec2 at = (1.0 + on.x) * vec2(cos(on.y), sin(on.y)) - vec2(${f(PIN)}, 0.0);
  at = vec2(at.x * ${f(Math.cos(IRIS.swing))} - at.y * ${f(Math.sin(IRIS.swing))} + ${f(PIN)}, at.x * ${f(Math.sin(IRIS.swing))} + at.y * ${f(Math.cos(IRIS.swing))});
  return vec2(at.x * cos(turn) - at.y * sin(turn), at.x * sin(turn) + at.y * cos(turn));
}
// The shadow at the foot of the blade above, and a lighter line where a blade ends. pixel: in radii.
float irisShade(float edge, float cover, float pixel) {
  return (1.0 - 0.7 * exp(-cover / max(0.018, pixel))) * (1.0 + 0.5 * (1.0 - smoothstep(0.004, 0.004 + 1.5 * pixel, edge)) * smoothstep(0.012, 0.002, pixel));
}`;
// A door that opens and shuts by itself. seconds: from one to the other.
export function createDoor(seconds, open = 0) {
  return {
    open, want: open > 0,
    update(dt) { this.open = MathUtils.clamp(this.open + (this.want ? dt : -dt) / seconds, 0, 1); },
  };
}
