// Tycho's shaft, from inside (docs/Hollow-Moon.md): the wall from the mouth in the crater's floor down to the inner
// face of the hull, the iris that shuts it there, and the daylight in its mouth. In the units of layout.js.
// The same shaft from outside is demo-moon/hole.js, in kilometres: both lay the same plates.
import {BackSide, CircleGeometry, CylinderGeometry, DoubleSide, Group, Mesh, RingGeometry, ShaderMaterial, Vector3} from 'three';
import {FINISH_GLSL} from '../../src/core/surface-finish.js';
import {CLEARANCE_KM, CRATERS, DIVE, diveSpeed, HULL, MOUTH, SHAFT_KM, UNIT_KM} from './layout.js';
import {LIGHT_GLSL} from './steel.js';

const SIDES = 96;
// Plates round the shaft; km between two rings of them; petals of the iris; half width of a seam, as a share of a
// plate; how far plates differ in tone; how dark a seam is.
export const PLATES = Object.freeze({round: 48, ring: 2.2, petals: 12, seam: .006, tones: .3, groove: .6});
const f = value => value.toFixed(4);
// plated(at): how light the steel is at a place counted in plates, across and along: each plate its own tone, dark seams.
export const PLATED_GLSL = /* glsl */`
float plateTone(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float plated(vec2 at) {
  // Across, the count jumps by one where it comes round: its slope is taken where it does not.
  vec2 wide = vec2(min(fwidth(at.x), fwidth(fract(at.x + 0.5))), fwidth(at.y)), edge = 0.5 - abs(fract(at) - 0.5);
  vec2 line = 1.0 - smoothstep(vec2(${f(PLATES.seam)}), ${f(PLATES.seam)} + 1.5 * wide, edge);
  // Seams leave before they are finer than a pixel.
  float seam = max(line.x, line.y) * (1.0 - smoothstep(0.15, 0.5, max(wide.x, wide.y)));
  return (1.0 - ${f(PLATES.tones)} * (plateTone(floor(at)) - 0.5)) * (1.0 - ${f(PLATES.groove)} * seam);
}`;
// Mill scale, as on the hull (steel.js). The iris is a shade darker, as the shut plate is from outside.
const STEEL = {wall: [.33, .33, .345], iris: [.27, .27, .285], metal: .4, rough: .5};
const IRIS_SECONDS = 3;                    // from shut to wholly open
const DAY = {tone: [1, .94, .82], level: 6, edge: .6};   // the sky in the mouth, at full sunlight; how much fainter at its rim
// Across, a shaft is flown slower than the void, as craft.js paces it: the nearer the wall, the slower. Up and down, the
// wall beside the craft slows nothing: only the iris or the mouth ahead does (DIVE in layout.js).
const PACE = Object.freeze({share: .8, least: 300, most: 1200});
const RADIUS = SHAFT_KM.radius / UNIT_KM, FOOT = Math.sqrt(HULL * HULL - RADIUS * RADIUS);   // FOOT: along the axis, where the wall meets the hull
const glsl = values => `vec3(${values.map(f).join(', ')})`;

// The shaft as a pilot reads it. `open`: the iris, from 0 (shut) to 1.
export function createShaftSpace() {
  const axis = CRATERS.tycho.direction, radial = new Vector3(), spare = new Vector3(1, 0, 0).cross(axis).normalize();
  const pace = {...PACE, response: DIVE.response, dive: 0};
  const along = p => p.dot(axis), off = (p, h) => Math.sqrt(Math.max(0, p.lengthSq() - h * h));
  const space = {
    open: 1,
    // Inside the wall, above the hull's inner face.
    holds(p) { const h = along(p); return h > FOOT && off(p, h) < RADIUS; },
    // km under the crater's floor, for a craft in the shaft; -Infinity elsewhere.
    depth: p => (space.holds(p) ? (MOUTH - p.length()) * UNIT_KM : -Infinity),
    // lift: which way the pilot asks for, below 0 is down. dive: m/s up or down.
    pace(p, lift) {
      if (!space.holds(p)) return null;
      const left = lift > 0 ? MOUTH - p.length() : space.open < 1 ? along(p) - FOOT : Infinity;
      pace.dive = diveSpeed((left * UNIT_KM - CLEARANCE_KM) * 1000);
      return pace;
    },
    // For createNearest (layout.js): in the shaft and under it there is no hull. How far the wall, the iris and the
    // mouth are, and into `out` the nearest place on them; null where the hull is whole.
    opening(p, out) {
      const h = along(p), r = off(p, h);
      if (h <= 0 || r >= RADIUS) return null;
      if (r > 1e-9) radial.copy(p).addScaledVector(axis, -h).multiplyScalar(1 / r);
      else radial.copy(spare);
      // The wall, or from below its lower edge.
      let gap = Math.hypot(RADIUS - r, Math.min(0, h - FOOT));
      out.copy(axis).multiplyScalar(Math.max(h, FOOT)).addScaledVector(radial, RADIUS);
      const hole = RADIUS * space.open, iris = Math.hypot(Math.max(0, hole - r), h - FOOT), mouth = MOUTH - p.length();
      if (space.open < 1 && iris < gap) { gap = iris; out.copy(axis).multiplyScalar(FOOT).addScaledVector(radial, Math.max(r, hole)); }
      // No craft of the void leaves by the mouth: the page hands it to the surface before.
      if (h > FOOT && mouth < gap) { gap = mouth; out.copy(p).setLength(MOUTH); }
      return gap;
    },
  };
  return space;
}

// light: the uniforms of createSteelLight (steel.js). Returns the shaft: its `group` for the scene and what
// createShaftSpace gives, with shut() to close the iris: it opens again by itself.
export function createShaft(light) {
  const space = createShaftSpace(), day = {value: 0}, gap = {value: RADIUS};
  const vertexShader = /* glsl */`
    uniform float uGap;
    varying vec3 vAt, vOwn, vNormal, vViewPosition;
    void main() {
      vec3 own = position;
      // The inner edge of the iris follows its opening.
      if (length(own.xz) < ${f(RADIUS * .75)}) own.xz = normalize(own.xz) * uGap;
      vOwn = own; vNormal = mat3(modelMatrix) * normal;
      vec4 at = modelMatrix * vec4(own, 1.0);
      vAt = at.xyz;
      vec4 seen = viewMatrix * at;
      vViewPosition = -seen.xyz;
      gl_Position = projectionMatrix * seen;
    }`;
  // part: 'wall' or 'iris'. Plates in the same courses as from outside: counted from the crater's floor, in km.
  const steel = part => new ShaderMaterial({
    side: part === 'wall' ? BackSide : DoubleSide,
    uniforms: {...light, uGap: gap},
    vertexShader,
    fragmentShader: /* glsl */`
      ${LIGHT_GLSL}
      varying vec3 vAt, vOwn, vNormal, vViewPosition;
      ${FINISH_GLSL}
      ${PLATED_GLSL}
      void main() {
        float turn = atan(vOwn.z, vOwn.x) * 0.15915494;
        vec2 at = ${part === 'wall' ? `vec2(turn * ${f(PLATES.round)}, (vOwn.y - ${f(MOUTH)}) * ${f(UNIT_KM / PLATES.ring)})` : `vec2(turn * ${f(PLATES.petals)}, length(vOwn.xz) * ${f(UNIT_KM / PLATES.ring)})`};
        vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        // The lamp shines along the wall: its shadow, read there, is chance. Every plate sees the core past the rim.
        gl_FragColor = vec4(hazed(finished(vAt, n, ${glsl(STEEL[part])} * plated(at), ${f(STEEL.metal)}, ${f(STEEL.rough)}, false), vAt), 1.0);
      }`,
  });
  const wall = new Mesh(new CylinderGeometry(RADIUS, RADIUS, MOUTH - FOOT, SIDES, 1, true).translate(0, (MOUTH + FOOT) / 2, 0), steel('wall'));
  const iris = new Mesh(new RingGeometry(RADIUS / 2, RADIUS, SIDES).rotateX(-Math.PI / 2).translate(0, FOOT, 0), steel('iris'));
  // The mouth, from below: daylight. Until the page gives the real sky, it shines as Tycho's hole in the hull did.
  const sky = new Mesh(new CircleGeometry(RADIUS, SIDES).rotateX(Math.PI / 2).translate(0, MOUTH, 0), new ShaderMaterial({
    uniforms: {uDay: day},
    vertexShader: /* glsl */`varying float vOff; void main() { vOff = length(position.xz) / ${f(RADIUS)}; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`uniform float uDay; varying float vOff; void main() { gl_FragColor = vec4(${glsl(DAY.tone)} * (uDay * ${f(DAY.level)} * (1.0 - ${f(DAY.edge)} * vOff)), 1.0); }`,
  }));
  const group = new Group();
  group.add(wall, iris, sky);
  group.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), CRATERS.tycho.direction);
  return Object.assign(space, {
    group,
    shut() { space.open = 0; },
    // power: sunlight from Tycho, 0 to 1.
    update(dt, power) {
      space.open = Math.min(1, space.open + dt / IRIS_SECONDS);
      iris.visible = space.open < 1;
      gap.value = RADIUS * space.open;
      day.value = power;
    },
    dispose() { for (const mesh of [wall, iris, sky]) { mesh.geometry.dispose(); mesh.material.dispose(); } },
  });
}
