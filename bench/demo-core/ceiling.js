// Where the lift comes out inside the Moon: a great plate that hangs under the hull, level round its hatch, with rings of
// light that lead a pilot to the middle. The same place from outside is demo-moon/pad.js. In the units of layout.js.
import {DoubleSide, Group, LatheGeometry, Mesh, ShaderMaterial, Vector2, Vector3} from 'three';
import {FINISH_GLSL} from '../../src/core/surface-finish.js';
import {INNER, landingGLSL, LIGHTS} from './landing.js';
import {CEILING, CRATERS, HULL, PAD_KM, TO_SHAFT, UNIT_KM} from './layout.js';
import {LIGHT_GLSL} from './steel.js';
import {createHatch} from './well.js';

const SIDES = 96, KM = 1 / UNIT_KM, METRE = KM / 1000;
const [LEVEL, OUTER] = PAD_KM.plate;       // km
const FAR_LIGHTS = [600, 1200, 2400, 4800], GLOW = .7;   // m: rings that only this side has; how bright they are on the steel
const EDGE = {over: .5, step: .06};         // km: how far the slope goes on past the hull; how high the steps are inside the outer rings
const f = value => value.toFixed(6);

// How far a craft is from the plate, for createNearest (layout.js), and into `out` the nearest place on it; null beside it.
export function plateGap(p, out) {
  const axis = CRATERS.tycho.direction, along = p.dot(axis);
  if (along <= 0) return null;
  const r = Math.sqrt(Math.max(0, p.lengthSq() - along * along)) * UNIT_KM;
  if (r >= OUTER) return null;
  const high = CEILING + Math.max(0, (r - LEVEL) / (OUTER - LEVEL)) * (HULL - CEILING);
  out.copy(p).addScaledVector(axis, high - along);
  return high - along;
}
// m under the hatch, for a craft under the level plate; Infinity elsewhere.
export function underHatch(p) {
  const along = p.dot(CRATERS.tycho.direction), aside = Math.sqrt(Math.max(0, p.lengthSq() - along * along)) * UNIT_KM;
  return along > 0 && along < CEILING && aside < LEVEL ? (CEILING - along) / METRE : Infinity;
}

// light: the uniforms of createSteelLight (steel.js). Returns {group, hatch, dispose()}: hatch: its shut iris, which the page
// hides while the lift's own is there.
export function createCeiling(light) {
  // Seen from the side, km from the axis and up from the hatch: level round it, then steps, then the slope to the hull.
  const step = i => i * EDGE.step, outline = [[INNER / 1000, 0]];
  FAR_LIGHTS.forEach((at, i) => { const r = at / 1000 * 1.06; outline.push([r, step(i)], [r, step(i)], [r, step(i + 1)], [r, step(i + 1)]); });
  outline.push([OUTER, PAD_KM.ceiling + EDGE.over]);
  const plate = new Mesh(new LatheGeometry(outline.map(([r, y]) => new Vector2(r * KM, y * KM)), SIDES), new ShaderMaterial({
    side: DoubleSide,
    uniforms: light,
    vertexShader: /* glsl */`
      varying vec3 vAt, vOwn, vViewPosition;
      void main() {
        vOwn = position * ${f(UNIT_KM * 1000)};
        vec4 at = modelMatrix * vec4(position, 1.0), seen = modelViewMatrix * vec4(position, 1.0);
        vAt = at.xyz;
        vViewPosition = -seen.xyz;
        gl_Position = projectionMatrix * seen;
      }`,
    fragmentShader: /* glsl */`
      ${LIGHT_GLSL}
      varying vec3 vAt, vOwn, vViewPosition;
      ${FINISH_GLSL}
      ${landingGLSL([...LIGHTS, ...FAR_LIGHTS])}
      void main() {
        // Metres from the axis. Three ways: out from it, round it, and up.
        float r = length(vOwn.xz), pixel = 0.7 * length(fwidth(vOwn)), strip;
        vec3 out_ = normalize(vAt - uTycho * dot(vAt, uTycho)), round_ = cross(out_, uTycho), flat_ = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
        flat_ = normalize(transpose(mat3(viewMatrix)) * (dot(flat_, vViewPosition) < 0.0 ? -flat_ : flat_));
        Plated plated = landingPlates(vOwn.xz, pixel);
        // Plates finer than the picture do not glitter.
        float fine = 1.0 - smoothstep(3.0, 14.0, pixel);
        vec2 lean = plated.lean * fine;
        plated.rough = mix(0.6, plated.rough, fine);
        vec3 n = normalize(flat_ + round_ * lean.x + out_ * lean.y), rings = landingLight(r, 0.7 * fwidth(r), strip);
        vec3 color = (finished(vAt, n, plated.steel, plated.metal, plated.rough, false) + plated.steel * rings * ${f(GLOW)}) * plated.shade;
        gl_FragColor = vec4(hazed(mix(color, LANDING_GLOW, strip), vAt), 1.0);
      }`,
  }));
  const hatch = createHatch(-1), group = new Group();
  hatch.group.scale.setScalar(METRE);
  group.add(plate, hatch.group);
  group.position.copy(CRATERS.tycho.direction).multiplyScalar(CEILING);
  group.quaternion.copy(TO_SHAFT).invert();
  return {group, hatch: hatch.group, dispose() { plate.geometry.dispose(); plate.material.dispose(); hatch.dispose(); }};
}
