// Tycho's shaft, from inside (docs/Hollow-Moon.md): the wall from the mouth in the crater's floor down to the inner
// face of the hull, the iris that shuts it there, the one that is its roof, and the daylight in its mouth. In the units
// of layout.js. With no craft about, all is open and the sun shines through; for a craft in the shaft the roof is shut.
// The same shaft from outside is demo-moon/hole.js, in kilometres: both lay the same plates.
import {BackSide, CircleGeometry, CylinderGeometry, DoubleSide, Group, Mesh, ShaderMaterial, Vector3} from 'three';
import {FINISH_GLSL} from '../../src/core/surface-finish.js';
import {createDoor, createIrisGeometry, IRIS_GLSL} from './iris.js';
import {CLEARANCE_KM, CRATERS, DIVE, diveSpeed, HULL, MOUTH, ROOF, SHAFT_KM, UNIT_KM} from './layout.js';
import {LIGHT_GLSL} from './steel.js';

const SIDES = 96;
// Plates round the shaft; km between two rings of them; plates along a blade of an iris; half width of a seam, as a share of a
// plate; how far plates differ in tone; how dark a seam is.
export const PLATES = Object.freeze({round: 48, ring: 2.2, blade: 5, seam: .006, tones: .3, groove: .6});
const f = value => value.toFixed(4);
// The plates of an iris go with its blades. vBlade: what irisBlade() was given.
export const BLADE_PLATES = `vec2(floor(vBlade.z + 0.5) + clamp(vBlade.x, 0.002, 0.998), vBlade.y * ${f(PLATES.blade)})`;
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
const IRIS_SECONDS = 2;                    // from shut to wholly open
const FOOT_NEAR = 12;                      // km over the foot: nearer than that a craft finds its iris open
const HATCH_LIGHT = [1.6, 1.75, 1.9];          // on white steel right beside the lift's hatch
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
  const foot = createDoor(IRIS_SECONDS, 1), roof = createDoor(IRIS_SECONDS, 1);
  const along = p => p.dot(axis), off = (p, h) => Math.sqrt(Math.max(0, p.lengthSq() - h * h));
  const space = {
    foot, roof,
    get open() { return foot.open; },
    // Inside the wall, above the hull's inner face.
    holds(p) { const h = along(p); return h > FOOT && off(p, h) < RADIUS; },
    // km under its roof, for a craft in the shaft; Infinity elsewhere.
    under: p => (space.holds(p) ? (ROOF - p.length()) * UNIT_KM : Infinity),
    // lift: which way the pilot asks for, below 0 is down. dive: m/s up or down.
    pace(p, lift) {
      if (!space.holds(p)) return null;
      const left = lift > 0 ? ROOF - p.length() : space.open < 1 ? along(p) - FOOT : Infinity;
      pace.dive = diveSpeed((left * UNIT_KM - CLEARANCE_KM) * 1000);
      return pace;
    },
    // For createNearest (layout.js): in the shaft and under it there is no hull. How far the wall, the iris and the
    // roof are, and into `out` the nearest place on them; null where the hull is whole.
    opening(p, out) {
      const h = along(p), r = off(p, h);
      if (h <= 0 || r >= RADIUS) return null;
      if (r > 1e-9) radial.copy(p).addScaledVector(axis, -h).multiplyScalar(1 / r);
      else radial.copy(spare);
      // The wall, or from below its lower edge.
      let gap = Math.hypot(RADIUS - r, Math.min(0, h - FOOT));
      out.copy(axis).multiplyScalar(Math.max(h, FOOT)).addScaledVector(radial, RADIUS);
      const hole = RADIUS * space.open, iris = Math.hypot(Math.max(0, hole - r), h - FOOT), top = ROOF - p.length();
      if (space.open < 1 && iris < gap) { gap = iris; out.copy(axis).multiplyScalar(FOOT).addScaledVector(radial, Math.max(r, hole)); }
      // Open or not, the roof is where the lift takes over.
      if (h > FOOT && top < gap) { gap = top; out.copy(p).setLength(ROOF); }
      return gap;
    },
  };
  return space;
}

// light: the uniforms of createSteelLight (steel.js). Returns the shaft: its `group` for the scene and what
// createShaftSpace gives, with shut() for a craft that arrives by the lift: both irises are shut.
export function createShaft(light) {
  const space = createShaftSpace(), day = {value: 0}, hatch = {value: new Vector3()}, glow = {value: 0};
  const vertexShader = /* glsl */`
    uniform float uOpen, uHigh;
    varying vec3 vAt, vOwn, vNormal, vViewPosition, vBlade;
    ${IRIS_GLSL}
    void main() {
      vec3 own = position, face = normal;
      vBlade = position;
      #ifdef IRIS
      // On a ball round the Moon's centre, as the floors a craft keeps its height from.
      own = irisBlade(position, uOpen, face);
      own.xz *= ${f(RADIUS)};
      own.y = sqrt(uHigh * uHigh - dot(own.xz, own.xz)) + own.y * ${(SHAFT_KM.blades / UNIT_KM).toFixed(7)};
      #endif
      vOwn = own; vNormal = mat3(modelMatrix) * face;
      vec4 at = modelMatrix * vec4(own, 1.0);
      vAt = at.xyz;
      vec4 seen = viewMatrix * at;
      vViewPosition = -seen.xyz;
      gl_Position = projectionMatrix * seen;
    }`;
  // part: 'wall' or 'iris'. Plates in the same courses as from outside: counted from the crater's floor, in km.
  const steel = (part, own = {}) => new ShaderMaterial({
    defines: part === 'iris' ? {IRIS: 1} : {},
    side: part === 'wall' ? BackSide : DoubleSide,
    uniforms: {...light, uHatch: hatch, uGlow: glow, ...own},
    vertexShader,
    fragmentShader: /* glsl */`
      ${LIGHT_GLSL}
      varying vec3 vAt, vOwn, vNormal, vViewPosition, vBlade;
      ${FINISH_GLSL}
      ${PLATED_GLSL}
      uniform vec3 uHatch;
      uniform float uGlow;
      void main() {
        ${part === 'iris' ? `if (length(vOwn.xz) > ${f(RADIUS)}) discard;` : ''}
        float turn = atan(vOwn.z, vOwn.x) * 0.15915494;
        vec2 at = ${part === 'wall' ? `vec2(turn * ${f(PLATES.round)}, (vOwn.y - ${f(MOUTH)}) * ${f(UNIT_KM / PLATES.ring)})` : BLADE_PLATES};
        vec3 n = normalize(vNormal) * (${part === 'iris' ? 'dot(vNormal, cameraPosition - vAt) > 0.0' : 'gl_FrontFacing'} ? 1.0 : -1.0);
        // The lamp shines along the wall: its shadow, read there, is chance. Every plate sees the core past the rim.
        gl_FragColor = vec4(hazed(finished(vAt, n, ${glsl(STEEL[part])} * plated(at), ${f(STEEL.metal)}, ${f(STEEL.rough)}, false), vAt), 1.0);
        // The light of the lift's hatch on the steel round it.
        vec3 off = (vAt - uHatch) * ${f(UNIT_KM / .1)};
        gl_FragColor.rgb += ${glsl(STEEL[part])} * ${glsl(HATCH_LIGHT)} * uGlow / (1.0 + dot(off, off));
      }`,
  });
  const wall = new Mesh(new CylinderGeometry(RADIUS, RADIUS, MOUTH - FOOT, SIDES, 1, true).translate(0, (MOUTH + FOOT) / 2, 0), steel('wall'));
  const door = (state, high) => {
    const own = {uOpen: {value: 0}, uHigh: {value: high}}, mesh = new Mesh(createIrisGeometry(), steel('iris', own));
    mesh.frustumCulled = false;
    return {mesh, state, own};
  };
  const foot = door(space.foot, HULL), roof = door(space.roof, ROOF);
  // The mouth, from below: daylight. Until the page gives the real sky, it shines as Tycho's hole in the hull did.
  const sky = new Mesh(new CircleGeometry(RADIUS, SIDES).rotateX(Math.PI / 2).translate(0, MOUTH, 0), new ShaderMaterial({
    uniforms: {uDay: day},
    vertexShader: /* glsl */`varying float vOff; void main() { vOff = length(position.xz) / ${f(RADIUS)}; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`uniform float uDay; varying float vOff; void main() { gl_FragColor = vec4(${glsl(DAY.tone)} * (uDay * ${f(DAY.level)} * (1.0 - ${f(DAY.edge)} * vOff)), 1.0); }`,
  }));
  const group = new Group();
  group.add(wall, foot.mesh, roof.mesh, sky);
  group.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), CRATERS.tycho.direction);
  return Object.assign(space, {
    group,
    shut() { foot.state.open = roof.state.open = 0; },
    // The share of the sun that comes down the shaft.
    get clear() { return roof.state.open * foot.state.open; },
    // The lift's hatch in the roof: where it is, and how bright its light is, 0 to 1.
    light(at, share) { hatch.value.copy(at).setLength(ROOF); glow.value = share; },
    // power: sunlight from Tycho, 0 to 1. craft: where one flies, or null. eye: where the picture is taken from.
    update(dt, power, craft, eye) {
      const inside = craft && space.holds(craft);
      roof.state.want = !inside;
      foot.state.want = !inside || (craft.length() - HULL) * UNIT_KM < FOOT_NEAR;
      for (const {mesh, state, own} of [foot, roof]) {
        state.update(dt);
        own.uOpen.value = state.open;
        mesh.visible = state.open < 1;
      }
      // From the lift, above the roof, the hatch shows what is under it.
      if (eye.length() > ROOF) roof.mesh.visible = false;
      day.value = power;
    },
    dispose() { for (const mesh of [wall, foot.mesh, roof.mesh, sky]) { mesh.geometry.dispose(); mesh.material.dispose(); } },
  });
}
