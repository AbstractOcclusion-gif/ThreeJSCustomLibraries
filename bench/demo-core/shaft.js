// Tycho's shaft, from inside (docs/Hollow-Moon.md): a wide tube, open from the mouth in the crater's floor down to the
// inner face of the hull, with the daylight in its mouth and the sun shining through. In the units of layout.js.
// The same shaft from outside is demo-moon/hole.js, in kilometres: both lay the same plates and the same rings of light.
import {BackSide, CircleGeometry, CylinderGeometry, Group, MathUtils, Mesh, MeshBasicMaterial, ShaderMaterial, Vector3} from 'three';
import {FINISH_GLSL} from '../../src/core/surface-finish.js';
import {CLEARANCE_KM, CRATERS, DIVE, diveSpeed, HULL, MOUTH, ROOF, SHAFT_KM, UNIT_KM} from './layout.js';
import {LIGHT_GLSL, PLATE_GLSL} from './steel.js';

const SIDES = 96;
const RADIUS_KM = SHAFT_KM.radius, f = value => value.toFixed(4);
const glsl = values => `vec3(${values.map(f).join(', ')})`;
// The plates are the hull's (PLATE_GLSL), made for a smaller wall: km of the shaft to a unit of theirs; km long and high.
const PLATES = {km: 1.8, long: 5.8, high: 2.9};
// Rings of light round the wall, in km: how far apart, half as high as their strip, and how bright: the strip, its
// light on white steel right beside it, and the share of that which all of them give everywhere. steel: the colour that worn steel has in it.
const RINGS = {every: 3.4, strip: .05, tone: [.64, .78, .92], glow: 4, light: 1.5, all: .035, steel: [.42, .56, .8]};
// Up close every plate is made of small ones: how many of its rows, km to a unit of theirs, and the size of a pixel, km,
// between which they take over: while the seams of the large ones are thin lines still, and before their rivets show.
const CLOSE = {rows: 25, km: PLATES.km / 25, from: .06, to: .025};
// How far up the shaft the light of the core comes, km.
const CORE_REACH = 9;
export const TOP_RING = -1, RING_STEP = RINGS.every;   // km from the crater's floor, and from one to the next
const RING_COUNT = 9;
const RADIUS = SHAFT_KM.radius / UNIT_KM, FOOT = Math.sqrt(HULL * HULL - RADIUS * RADIUS);   // FOOT: along the axis, where the wall meets the hull
export const LENGTH_KM = (MOUTH - FOOT) * UNIT_KM;
// shaftPlates(): turn: 0 to 1 round the axis; high: km across the rows; at: km; pixel: km. shaftRings(): r, y: km from the
// axis and from the crater's floor; n: the face, out from the axis and up. strip: 1 on a strip of light.
export const SHAFT_GLSL = /* glsl */`
${PLATE_GLSL}
// plate: the place, counted in large plates; size: of one, km; small: how many small ones lie across and up it, seam on seam.
Plated twoSizes(vec2 plate, vec2 size, vec2 small, float id, float round_, vec3 at, float pixel) {
  float close = 1.0 - smoothstep(${f(CLOSE.to)}, ${f(CLOSE.from)}, pixel);
  Plated large, fine;
  if (close < 1.0) large = platesAt(plate, size / ${f(PLATES.km)}, vec3(floor(plate), id), round_, at / ${f(PLATES.km)}, pixel / ${f(PLATES.km)});
  if (close <= 0.0) return large;
  fine = platesAt(plate * small, size / small / ${f(CLOSE.km)}, vec3(floor(plate * small), id + 30.0), round_ * small.x, at / ${f(CLOSE.km)}, pixel / ${f(CLOSE.km)});
  if (close >= 1.0) return fine;
  return Plated(mix(large.steel, fine.steel, close), mix(large.lean, fine.lean, close), mix(large.metal, fine.metal, close), mix(large.rough, fine.rough, close), mix(large.shade, fine.shade, close));
}
Plated shaftPlates(float turn, float high, vec3 at, float pixel) {
  float row = floor(high / ${f(PLATES.high)}), around = ${f(RADIUS_KM * Math.PI * 2)}, many = max(floor(around / ${f(PLATES.long)} * (0.75 + 0.5 * hash13(vec3(row, 3.0, 1.0)))), 3.0);
  vec2 plate = vec2(turn * many + 7.0 * hash13(vec3(row, 1.0, 5.0)), high / ${f(PLATES.high)});
  return twoSizes(plate, vec2(around / many, ${f(PLATES.high)}), vec2(floor(around / many / ${f(PLATES.long / CLOSE.rows)} + 0.5), ${f(CLOSE.rows)}), 9.0, many, at, pixel);
}
vec3 shaftRings(float r, float y, vec2 n, float pixel, out float strip) {
  float middle = floor((${f(TOP_RING)} - y) / ${f(RINGS.every)} + 0.5), sum = 0.0, wall = step(${f(RADIUS_KM - .02)}, r);
  strip = 0.0;
  for (int i = -1; i <= 1; i++) {
    float k = middle + float(i), high = ${f(TOP_RING)} - k * ${f(RINGS.every)} - y;
    if (k < 0.0 || k > ${f(RING_COUNT - .5)}) continue;
    vec2 way = vec2(${f(RADIUS_KM)} - r, high);
    float far_ = dot(way, way);
    // The ring grazes the wall it stands on.
    sum += mix(max(dot(n, way) / sqrt(far_ + 0.01), 0.0), 0.5 + 0.5 * clamp(n.y * sign(high) * 3.0, -0.8, 0.8), wall) / (1.0 + far_ * 0.8);
    strip = max(strip, wall * (1.0 - smoothstep(${f(RINGS.strip)}, ${f(RINGS.strip)} + 1.5 * pixel, abs(high))) * min(1.0, ${f(RINGS.strip * 3)} / pixel));
  }
  return ${glsl(RINGS.tone.map((v, i) => v * RINGS.steel[i] * RINGS.light))} * (sum + ${f(RINGS.all)});
}
const vec3 RING_GLOW = ${glsl(RINGS.tone.map(v => v * RINGS.glow))};`;
const DARK = {from: 2, to: 14};            // km over the foot from which the way out of it is dark, for an eye higher up
const THROUGH = 1.5;                       // radii from the axis: as far as a craft is put back into the shaft
const DAY = {tone: [1, .94, .82], level: 6, edge: .6};   // the sky in the mouth, at full sunlight; how much fainter at its rim
// Across, a shaft is flown slower than the void, as craft.js paces it: the nearer the wall, the slower. Up and down, the
// wall beside the craft slows nothing: only the roof ahead does, where the lift takes over (DIVE in layout.js).
const PACE = Object.freeze({share: 1.5, least: 500, most: 6000});

// The shaft as a pilot reads it.
export function createShaftSpace() {
  const axis = CRATERS.tycho.direction, radial = new Vector3(), spare = new Vector3(1, 0, 0).cross(axis).normalize();
  const pace = {...PACE, response: DIVE.response, dive: 0};
  const along = p => p.dot(axis), off = (p, h) => Math.sqrt(Math.max(0, p.lengthSq() - h * h));
  const space = {
    // Inside the wall, above the hull's inner face.
    holds(p) { const h = along(p); return h > FOOT && off(p, h) < RADIUS; },
    // km under its roof, for a craft in the shaft; Infinity elsewhere.
    under: p => (space.holds(p) ? (ROOF - p.length()) * UNIT_KM : Infinity),
    // lift: which way the pilot asks for, below 0 is down. dive: m/s up or down.
    pace(p, lift) {
      if (!space.holds(p)) return null;
      const left = lift > 0 ? ROOF - p.length() : Infinity;
      pace.dive = diveSpeed((left * UNIT_KM - CLEARANCE_KM) * 1000);
      return pace;
    },
    // For createNearest (layout.js): in the shaft and under it there is no hull. How far the wall and the roof are, and
    // into `out` the nearest place on them; null where the hull is whole.
    opening(p, out) {
      const h = along(p), r = off(p, h);
      // Beside the shaft, over the hull, there is only rock: a craft that got there came through the wall.
      if (h <= 0 || (r >= RADIUS && (h < FOOT || r > RADIUS * THROUGH))) return null;
      if (r > 1e-9) radial.copy(p).addScaledVector(axis, -h).multiplyScalar(1 / r);
      else radial.copy(spare);
      // The wall, or from below its lower edge.
      let gap = h < FOOT ? Math.hypot(RADIUS - r, h - FOOT) : RADIUS - r;
      out.copy(axis).multiplyScalar(Math.max(h, FOOT)).addScaledVector(radial, RADIUS);
      const top = ROOF - p.length();
      // Nothing is there, but the lift takes over.
      if (h > FOOT && top < gap) { gap = top; out.copy(p).setLength(ROOF); }
      return gap;
    },
  };
  return space;
}

// light: the uniforms of createSteelLight (steel.js). Returns the shaft: its `group` for the scene and what
// createShaftSpace gives.
export function createShaft(light) {
  const space = createShaftSpace(), day = {value: 0}, along = p => p.dot(CRATERS.tycho.direction);
  // Plates in the same courses as from outside: counted from the crater's floor, in km.
  const wall = new Mesh(new CylinderGeometry(RADIUS, RADIUS, MOUTH - FOOT, SIDES, 1, true).translate(0, (MOUTH + FOOT) / 2, 0), new ShaderMaterial({
    side: BackSide,
    uniforms: light,
    vertexShader: /* glsl */`
      varying vec3 vAt, vOwn, vViewPosition;
      void main() {
        vOwn = position;
        vec4 at = modelMatrix * vec4(position, 1.0), seen = viewMatrix * at;
        vAt = at.xyz;
        vViewPosition = -seen.xyz;
        gl_Position = projectionMatrix * seen;
      }`,
    fragmentShader: /* glsl */`
      ${LIGHT_GLSL}
      varying vec3 vAt, vOwn, vViewPosition;
      ${FINISH_GLSL}
      ${SHAFT_GLSL}
      void main() {
        // In km: from the axis, and from the crater's floor. Three ways: out from the axis, round it, and up.
        vec3 km = vOwn * ${f(UNIT_KM)};
        float y = km.y - ${f(MOUTH * UNIT_KM)}, pixel = 0.7 * length(fwidth(km)), strip;
        vec3 out_ = normalize(vAt - uTycho * dot(vAt, uTycho)), round_ = cross(out_, uTycho);
        Plated plated = shaftPlates(atan(km.z, km.x) * 0.15915494, y, km, pixel);
        vec3 n = normalize(-out_ + round_ * plated.lean.x + uTycho * plated.lean.y);
        vec3 rings = shaftRings(length(km.xz), y, vec2(dot(n, out_), dot(n, uTycho)), pixel, strip);
        // From the void it is a part of the hull. In the shaft the core's light comes up from the foot and dies out on the
        // way; the rings do the rest.
        float risen = exp(-max(length(vAt) - ${f(HULL)}, 0.0) * ${f(UNIT_KM / CORE_REACH)});
        vec3 color = (length(cameraPosition) < ${f(HULL)} ? finished(vAt, n, plated.steel, plated.metal, plated.rough, false) : lit(vAt, n, plated.steel)) * risen;
        color = (color + plated.steel * rings) * plated.shade;
        gl_FragColor = vec4(hazed(mix(color, RING_GLOW, strip), vAt), 1.0);
      }`,
  }));
  // The mouth, from below: daylight. Until the page gives the real sky, it shines as Tycho's hole in the hull did.
  const sky = new Mesh(new CircleGeometry(RADIUS, SIDES).rotateX(Math.PI / 2).translate(0, MOUTH, 0), new ShaderMaterial({
    uniforms: {uDay: day},
    vertexShader: /* glsl */`varying float vOff; void main() { vOff = length(position.xz) / ${f(RADIUS)}; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`uniform float uDay; varying float vOff; void main() { gl_FragColor = vec4(${glsl(DAY.tone)} * (uDay * ${f(DAY.level)} * (1.0 - ${f(DAY.edge)} * vOff)), 1.0); }`,
  }));
  // From high up the shaft ends in the dark: the core only shows to who comes near the foot.
  const dark = new Mesh(new CircleGeometry(RADIUS, SIDES).rotateX(-Math.PI / 2).translate(0, FOOT, 0), new MeshBasicMaterial({color: 0x000000, transparent: true, depthWrite: false}));
  dark.renderOrder = 10;   // over the light of the beam
  const group = new Group();
  group.add(wall, sky, dark);
  group.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), CRATERS.tycho.direction);
  return Object.assign(space, {
    group,
    // power: sunlight from Tycho, 0 to 1. eye: the camera's place.
    update(power, eye) {
      day.value = power;
      dark.material.opacity = MathUtils.smoothstep((along(eye) - FOOT) * UNIT_KM, DARK.from, DARK.to);
      dark.visible = dark.material.opacity > 0;
    },
    dispose() { for (const mesh of [wall, sky, dark]) { mesh.geometry.dispose(); mesh.material.dispose(); } },
  });
}
