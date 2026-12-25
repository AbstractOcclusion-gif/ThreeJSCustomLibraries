// Tycho's shaft, from inside (docs/Hollow-Moon.md): the wall from the mouth in the crater's floor down to the inner
// face of the hull, the iris that shuts it there, the one that is its roof, and the daylight in its mouth. In the units
// of layout.js. With no craft about, all is open and the sun shines through; for a craft in the shaft the roof is shut.
// The same shaft from outside is demo-moon/hole.js, in kilometres: both lay the same plates.
import {BackSide, CircleGeometry, CylinderGeometry, DoubleSide, Group, Mesh, ShaderMaterial, Vector3} from 'three';
import {FINISH_GLSL} from '../../src/core/surface-finish.js';
import {createDoor, createIrisGeometry, IRIS, IRIS_GLSL} from './iris.js';
import {CLEARANCE_KM, CRATERS, DIVE, diveSpeed, HULL, MOUTH, ROOF, SHAFT_KM, UNIT_KM} from './layout.js';
import {LIGHT_GLSL, PLATE_GLSL} from './steel.js';

const SIDES = 96;
const RADIUS_KM = SHAFT_KM.radius, f = value => value.toFixed(4);
const glsl = values => `vec3(${values.map(f).join(', ')})`;
// The plates are the hull's (PLATE_GLSL), made for a smaller wall: km of the shaft to a unit of theirs; km long and high.
const PLATES = {km: 1.8, long: 5.8, high: 2.9};
export const COURSE = PLATES.high;
// Rings of light round the wall, in km: how far apart, half as high as their strip, and how bright: the strip, its
// light on white steel right beside it, and the share of that which all of them give everywhere.
const RINGS = {every: 3.4, strip: .05, tone: [.64, .78, .92], glow: 4, light: 1.5, all: .035};
// Up close every plate is made of small ones: how many of its rows, km to a unit of theirs, and the size of a pixel, km,
// between which they take over: while the seams of the large ones are thin lines still, and before their rivets show.
const CLOSE = {rows: 25, km: PLATES.km / 25, from: .06, to: .025};
// How far up the shaft the light of the core comes, km, while its foot is open.
const CORE_REACH = 9;
export const TOP_RING = -SHAFT_KM.roof - 1.5, RING_COUNT = 7;       // of the shaft proper, km from the crater's floor
// shaftPlates(): level: on a floor, not on the wall; turn: 0 to 1 round the axis; high: km across the rows; at: km; pixel: km.
// bladePlates(): on, blade: from irisAt(). shaftRings(): r, y: km from the axis and from the crater's floor; n: the face,
// out from the axis and up; first, many: the rings. strip: 1 on a strip of light.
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
Plated shaftPlates(bool level, float turn, float high, vec3 at, float pixel) {
  float row = floor(high / ${f(PLATES.high)}), low = floor(high / ${f(PLATES.high / CLOSE.rows)});
  // km round the shaft, or on a level floor round the middle of the row, large and small.
  vec2 around = level ? vec2(row + 0.5, (low + 0.5) / ${f(CLOSE.rows)}) * ${f(PLATES.high * Math.PI * 2)} : vec2(${f(RADIUS_KM * Math.PI * 2)});
  float many = max(floor(around.x / ${f(PLATES.long)} * (0.75 + 0.5 * hash13(vec3(row, 3.0, 1.0)))), 3.0);
  vec2 plate = vec2(turn * many + 7.0 * hash13(vec3(row, 1.0, 5.0)), high / ${f(PLATES.high)});
  float small = max(floor(around.y / many / ${f(PLATES.long / CLOSE.rows)} + 0.5), 1.0);
  return twoSizes(plate, vec2(around.x / many, ${f(PLATES.high)}), vec2(small, ${f(CLOSE.rows)}), 9.0, many, at, pixel);
}
Plated bladePlates(float blade, vec2 on, float pixel) {
  vec2 size = vec2(${f(PLATES.long)}, ${f(IRIS.wide * RADIUS_KM / 2)}), plate = vec2(on.y * ${f((1 + IRIS.wide / 2) * RADIUS_KM)}, on.x * ${f(RADIUS_KM)}) / size;
  return twoSizes(plate, size, floor(size / vec2(${f(PLATES.long / CLOSE.rows)}, ${f(PLATES.high / CLOSE.rows)}) + 0.5), 20.0 + blade, 0.0, vec3(on.x, blade, on.y) * ${f(RADIUS_KM)}, pixel);
}
vec3 shaftRings(float r, float y, vec2 n, float first, float many, float pixel, out float strip) {
  float middle = floor((first - y) / ${f(RINGS.every)} + 0.5), sum = 0.0, wall = step(${f(RADIUS_KM - .02)}, r);
  strip = 0.0;
  for (int i = -1; i <= 1; i++) {
    float k = middle + float(i), high = first - k * ${f(RINGS.every)} - y;
    if (k < 0.0 || k > many - 0.5) continue;
    vec2 way = vec2(${f(RADIUS_KM)} - r, high);
    float far_ = dot(way, way);
    // The ring grazes the wall it stands on.
    sum += mix(max(dot(n, way) / sqrt(far_ + 0.01), 0.0), 0.5 + 0.5 * clamp(n.y * sign(high) * 3.0, -0.8, 0.8), wall) / (1.0 + far_ * 0.8);
    strip = max(strip, wall * (1.0 - smoothstep(${f(RINGS.strip)}, ${f(RINGS.strip)} + 1.5 * pixel, abs(high))) * min(1.0, ${f(RINGS.strip * 3)} / pixel));
  }
  return ${glsl(RINGS.tone)} * (sum + ${f(RINGS.all)}) * ${f(RINGS.light)};
}
const vec3 RING_GLOW = ${glsl(RINGS.tone.map(v => v * RINGS.glow))};`;
const LEAN = .1;                           // of the blades of an iris, each its own way
const IRIS_SECONDS = 2;                    // from shut to wholly open
const THROUGH = 1.5;                       // radii from the axis: as far as a craft is put back into the shaft
const FOOT_NEAR = 12;                      // km over the foot: nearer than that a craft finds its iris open
const HATCH_LIGHT = [1.3, 1.4, 1.5];          // on white steel right beside the lift's hatch
const DAY = {tone: [1, .94, .82], level: 6, edge: .6};   // the sky in the mouth, at full sunlight; how much fainter at its rim
// Across, a shaft is flown slower than the void, as craft.js paces it: the nearer the wall, the slower. Up and down, the
// wall beside the craft slows nothing: only the iris or the mouth ahead does (DIVE in layout.js).
const PACE = Object.freeze({share: 1.5, least: 500, most: 6000});
const RADIUS = SHAFT_KM.radius / UNIT_KM, FOOT = Math.sqrt(HULL * HULL - RADIUS * RADIUS);   // FOOT: along the axis, where the wall meets the hull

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
      // Beside the shaft, over the hull, there is only rock: a craft that got there came through the wall.
      if (h <= 0 || (r >= RADIUS && (h < FOOT || r > RADIUS * THROUGH))) return null;
      if (r > 1e-9) radial.copy(p).addScaledVector(axis, -h).multiplyScalar(1 / r);
      else radial.copy(spare);
      // The wall, or from below its lower edge.
      let gap = h < FOOT ? Math.hypot(RADIUS - r, h - FOOT) : RADIUS - r;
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
  const space = createShaftSpace(), day = {value: 0}, hatch = {value: new Vector3()}, glow = {value: 0}, lower = {value: 1};
  const vertexShader = /* glsl */`
    uniform float uHigh;
    varying vec3 vAt, vOwn, vViewPosition;
    void main() {
      vOwn = position;
      #ifdef IRIS
      // On a ball round the Moon's centre, as the floors a craft keeps its height from.
      vOwn.xz *= ${f(RADIUS)};
      vOwn.y = sqrt(uHigh * uHigh - dot(vOwn.xz, vOwn.xz));
      #endif
      vec4 at = modelMatrix * vec4(vOwn, 1.0);
      vAt = at.xyz;
      vec4 seen = viewMatrix * at;
      vViewPosition = -seen.xyz;
      gl_Position = projectionMatrix * seen;
    }`;
  // part: 'wall' or 'iris'. Plates in the same courses as from outside: counted from the crater's floor, in km.
  const steel = (part, own = {}) => new ShaderMaterial({
    defines: part === 'iris' ? {IRIS: 1} : {},
    side: part === 'wall' ? BackSide : DoubleSide,
    uniforms: {...light, uHatch: hatch, uGlow: glow, uFoot: lower, ...own},
    vertexShader,
    fragmentShader: /* glsl */`
      ${LIGHT_GLSL}
      varying vec3 vAt, vOwn, vViewPosition;
      ${FINISH_GLSL}
      ${SHAFT_GLSL}
      ${IRIS_GLSL}
      uniform vec3 uHatch;
      uniform float uGlow, uOpen, uHigh, uFoot;
      void main() {
        // In km: from the axis, and from the crater's floor. Three ways: out from the axis, round it, and up.
        vec3 km = vOwn * ${f(UNIT_KM)};
        float r = length(km.xz), y = km.y - ${f(MOUTH * UNIT_KM)}, pixel = 0.7 * length(fwidth(km)), strip;
        vec3 out_ = normalize(vAt - uTycho * dot(vAt, uTycho)), round_ = cross(out_, uTycho), n;
        #ifdef IRIS
        float blade, edge, cover; vec2 on, lean;
        if (!irisAt(vOwn.xz / ${f(RADIUS)}, uOpen, blade, on, edge, cover, lean)) discard;
        Plated plated = bladePlates(blade, on, pixel);
        plated.shade *= irisShade(edge, cover, pixel / ${f(RADIUS_KM)});
        lean = lean * ${f(LEAN)} + 0.5 * plated.lean;
        float up = dot(cameraPosition - vAt, uTycho) > 0.0 ? 1.0 : -1.0;
        vec2 away = km.xz / max(r, 0.001);
        n = normalize(uTycho * up + out_ * dot(lean, away) + round_ * dot(lean, vec2(-away.y, away.x)));
        #else
        Plated plated = shaftPlates(false, atan(km.z, km.x) * 0.15915494, y, km, pixel);
        n = normalize(-out_ + round_ * plated.lean.x + uTycho * plated.lean.y);
        #endif
        vec3 rings = shaftRings(r, y, vec2(dot(n, out_), dot(n, uTycho)), ${f(TOP_RING)}, ${f(RING_COUNT)}, pixel, strip);
        // From the void it is a part of the hull. In the shaft the core's light comes up while the foot is open, and dies
        // out on the way; the rings do the rest.
        float risen = max(length(vAt) - ${f(HULL)}, 0.0) * ${f(UNIT_KM / CORE_REACH)};
        vec3 color = length(cameraPosition) < ${f(HULL)} ? finished(vAt, n, plated.steel, plated.metal, plated.rough, false) * exp(-risen) : lit(vAt, n, plated.steel) * uFoot * exp(-risen);
        color = (color + plated.steel * rings) * plated.shade;
        // The light of the lift's hatch on the steel round it.
        vec3 off = (vAt - uHatch) * ${f(UNIT_KM / .1)};
        color += plated.steel * ${glsl(HATCH_LIGHT)} * uGlow / (1.0 + dot(off, off));
        gl_FragColor = vec4(hazed(mix(color, RING_GLOW, strip), vAt), 1.0);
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
    clear: () => roof.state.open * foot.state.open,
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
      lower.value = foot.state.open;
    },
    dispose() { for (const mesh of [wall, foot.mesh, roof.mesh, sky]) { mesh.geometry.dispose(); mesh.material.dispose(); } },
  });
}
