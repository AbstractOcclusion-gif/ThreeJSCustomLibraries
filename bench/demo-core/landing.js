// The steel round a hatch of the lift, in both worlds (demo-moon/pad.js, ceiling.js): plates laid in rings round the well, and
// rings of light let into them. Metres from the axis of the well.
import {GLOW} from './cabin.js';
import {ARC_RING, WELL} from './layout.js';
import {PLATE_GLSL} from './steel.js';
import {Color} from 'three';

const ROW = 24, LONG = 46, UNIT = 14;      // m: a ring of plates is so wide, a plate about so long; and to a unit of PLATE_GLSL
const STRIP = {half: .5, thin: .6, reach: 6, wider: .02, bright: .55};   // m: half as wide as a strip; in pixels, at least; m beside it that it lights, and how much more for every m from the axis; bright: beside the strips of the lift
export const INNER = WELL.radius + WELL.kerb - .5;   // m: where these plates begin, under the edge of the kerb
export const LIGHTS = [70, 140, ARC_RING];           // the rings of light that both have
const f = value => value.toFixed(4), tone = `vec3(${new Color(GLOW.ring).toArray().map(f).join(', ')})`;
// rings: their radii. landingPlates(at, pixel): the plates; lean.y points out from the axis. landingLight(r, pixel, strip):
// what the rings of light give there; strip: 1 on one of them. From far a strip is a line that never gets thinner than a pixel.
export const landingGLSL = rings => /* glsl */`
${PLATE_GLSL}
Plated landingPlates(vec2 at, float pixel) {
  float r = length(at), row = floor(r / ${f(ROW)}), many = max(floor((row + 0.5) * ${f(ROW * Math.PI * 2 / LONG)}), 3.0);
  vec2 plate = vec2(atan(at.y, at.x) * 0.15915494 * many + 0.5 * mod(row, 2.0), r / ${f(ROW)});
  return platesAt(plate, vec2(6.2831853 * r / many, ${f(ROW)}) / ${f(UNIT)}, vec3(floor(plate), 21.0), many, vec3(at.x, 0.0, at.y) / ${f(UNIT)}, pixel / ${f(UNIT)});
}
const vec3 LANDING_GLOW = ${tone} * ${f(GLOW.strip * STRIP.bright)};
vec3 landingLight(float r, float pixel, out float strip) {
  const float RINGS[${rings.length}] = float[${rings.length}](${rings.map(f).join(', ')});
  float sum = 0.0, wide = max(${f(STRIP.half)}, ${f(STRIP.thin)} * pixel);
  strip = 0.0;
  for (int i = 0; i < ${rings.length}; i++) {
    float off = abs(r - RINGS[i]), reach = ${f(STRIP.reach)} + ${f(STRIP.wider)} * RINGS[i];
    strip = max(strip, 1.0 - smoothstep(wide, wide + 0.7 * pixel, off));
    sum += 1.0 / (1.0 + off * off / (reach * reach));
  }
  return ${tone} * sum;
}`;
