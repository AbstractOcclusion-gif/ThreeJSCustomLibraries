// Tycho's hole, from outside (docs/Hollow-Moon.md): an opening in the crater's flat floor with a steel collar round it,
// an iris that shuts it, and under that a chamber whose floor is the plate where the lift to the inside of the Moon
// starts (demo-core/lift.js; demo-core/shaft.js is what lies under the plate). Iris and collar have gathered dust: the
// soil on them is the ground's own, crater for crater, and rides on the blades. Shut, with nobody near, there is only ground.
// Kilometres. The ground itself stands aside in its own vertex shader (surface.js); a cap that only writes depth
// covers the mouth, so the hole is a clean circle from any distance, whatever the size of the ground's mesh there.
import {createDoor, createIrisGeometry, IRIS_GLSL} from '../demo-core/iris.js';
import {CircleGeometry, DoubleSide, Group, Matrix3, Matrix4, LatheGeometry, Mesh, MeshBasicMaterial, Quaternion, ShaderMaterial, Vector2, Vector3, Vector4} from 'three';
import {CRATERS, SHAFT_KM} from '../demo-core/layout.js';
import {COURSE, SHAFT_GLSL} from '../demo-core/shaft.js';
import {PLATES} from '../demo-core/steel.js';
import {NOISE_GLSL} from '../../src/core/lighting.js';
import {MOON} from './body.js';
import {FILL, fillShare} from './light.js';
import {SOIL_GLSL} from './surface.js';
import {relative} from './reflectance.js';
import {CELLS, DATA_LEVEL, locate} from './tiles.js';

// The inside of the Moon has its north on y and counts in units of UNIT_KM (demo-core/layout.js): the same place, here.
const outside = ({x, y, z}) => new Vector3(x, -z, y);
export const HOLE = Object.freeze({
  axis: outside(CRATERS.tycho.direction),   // from the Moon's centre through the middle of the hole
  radius: SHAFT_KM.radius,   // km: the opening. Tycho's floor is flat from 8 to 20 km from its middle
  floor: SHAFT_KM.floor,     // km from the mean sphere: that flat floor
  iris: SHAFT_KM.floor - SHAFT_KM.iris,      // km from the mean sphere: the iris
  plate: SHAFT_KM.floor - SHAFT_KM.plate,    // and the floor of the chamber under it
  ramp: 1.5,             // km from the wall over which the chamber's floor rises, for a pilot, to the crater's
});
// The ring round the opening: it stands proud of the floor and its skirt goes into the ground, over the ground's edge.
const COLLAR = {width: 1.5, lip: .15, skirt: .5};
const RIM = HOLE.radius + COLLAR.width / 2;   // km: where the ground ends, under the middle of the collar
const SIDES = 96, RINGS = 8;   // of the round things; steps of the plate from its middle to the wall
const IRIS_SECONDS = 2;    // from shut to wholly open
const HATCH_LIGHT = [3.6, 3.9, 4.3];   // of the lift on white steel right beside its hatch, set for the picture
const UNDER = 3;          // km under the plate: where the ground of the opening is put away
// Vertices nearer the rim than this many of their mesh's cells stay at floor level, so that no face leads from the
// ground outside straight down: a mesh easing into its parent has edges of two cells, across a diagonal.
const KEPT_CELLS = 3.2;
// The steel, on the ground's light scale (light.js): share of the light each part returns.
const STEEL = {wall: [.085, .09, .1], collar: [.15, .155, .165], iris: [.11, .115, .125], plate: [.07, .075, .085]};
// The dust: how far from the edge of a blade it lies, in radii, and how soft its border is; how far open the iris is when
// all of that shows. Shut, no edge is seen.
const DUST = {edge: .006, soft: .012, open: .06};
const LAMP_LIFT = 2.5;    // the steel is darker on the ground's light scale than in the shaft: its lamps make up for it
const CHAMBER_RING = -1;   // km from the floor: the ring of light round the chamber
const LEAN = .1;          // of the blades of the iris, each its own way
const SKY_REACH = 12;     // km down the shaft over which the light of the open sky dies out
const SUN_WIDTH = .0047;  // radians: the sun's radius, as the ground's shader has it
const LAMBERT = relative(2, 1, 1, 0);   // a matt face under a sun overhead, on the scale of reflectance.js
const drop = r => r * r / (2 * MOON.radius);   // km a level floor lies under the plane that touches it over the hole's middle
const glsl = values => `vec3(${values.map(v => v.toFixed(4)).join(',')})`, f = value => value.toFixed(4);

// uniforms: of the ground (createSurface): the hole takes its sun, earth, exposure, light in shadows and the craft's
// lamps from them, and gives the ground's shader where it has to stand aside. lampsGLSL: `lightLocal` of the page's rig.
export function createHole(uniforms, lampsGLSL) {
  const {axis, radius, floor} = HOLE, deep = HOLE.plate - floor, shut = HOLE.iris - floor, lip = COLLAR.lip - drop(radius), outer = radius + COLLAR.width;
  // Seen from the side, from the plate up the wall, over the collar and into the ground. y: km from the floor.
  const corner = (r, y) => [new Vector2(r, y), new Vector2(r, y)];   // twice, so that it stays sharp
  const outline = [new Vector2(radius, deep - drop(radius)), ...corner(radius, lip), ...corner(outer, lip), new Vector2(outer, -COLLAR.skirt - drop(outer))];
  const toLocal = new Quaternion().setFromUnitVectors(axis, new Vector3(0, 1, 0)), sun = new Vector3(), earth = new Vector3();
  const own = {axes: {value: new Matrix3().setFromMatrix4(new Matrix4().makeRotationFromQuaternion(toLocal.clone().invert()))}, sunLocal: {value: sun}, earthLocal: {value: earth}, open: {value: 1}, ambient: {value: 0}, door: {value: 0}, hatch: {value: 0}};
  const door = createDoor(IRIS_SECONDS), rim = new Vector4(), [face] = locate(axis);
  // part: 'steel' (wall and collar), 'plate' or 'iris'.
  const material = part => new ShaderMaterial({
    side: DoubleSide,
    defines: {[part.toUpperCase()]: 1},
    uniforms: {...uniforms, ...own},
    vertexShader: /* glsl */`
      varying vec3 vAt, vNormal, vGround, vFacing;
      void main() {
        vec3 at = position, face = normal;
        #ifdef IRIS
        at = vec3(at.x * ${f(radius)}, ${f(shut)}, at.z * ${f(radius)});
        at.y -= dot(at.xz, at.xz) * ${(1 / (2 * MOON.radius)).toExponential(6)};
        #endif
        vAt = at; vNormal = face;
        // As the ground's shader has them: km from the eye, in the Moon's axes.
        vGround = (modelMatrix * vec4(at, 1.0)).xyz; vFacing = mat3(modelMatrix) * face;
        gl_Position = projectionMatrix * viewMatrix * vec4(vGround, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 sunLocal, earthLocal, craft;
      uniform float exposure, earthLight, open, ambient, craftSize, door, hatch;
      uniform mat3 craftFrame, axes;
      varying vec3 vAt, vNormal, vGround, vFacing;
      ${lampsGLSL}
      ${NOISE_GLSL}
      ${SHAFT_GLSL}
      ${IRIS_GLSL}
      uniform float sunWidth, shadowLight;
      uniform vec3 sun, earth, holeAxis, holeAt;
      ${SOIL_GLSL}
      // What the ground's shader makes of bare, level soil (surface.js). at: km from the hole's axis, on the crater's floor, as
      // the dust lay when the iris was shut; axes: the same three ways in the Moon's axes. open_: the share of the sun.
      vec3 dust(vec2 at, mat3 axes, float open_) {
        vec3 up = normalize(holeAxis + (axes[0] * at.x + axes[2] * at.y) * ${(1 / MOON.radius).toExponential(8)}), u = axisU[${face}], v = axisV[${face}];
        float reach = 1.0 / dot(up, cross(u, v)), level = ${f(DATA_LEVEL)};
        vec3 stepU = (u - up * dot(up, u)) / reach, stepV = (v - up * dot(up, v)) / reach, along = normalize(stepU), across = cross(up, along);
        vec2 onTiles = (vec2(dot(up, u), dot(up, v)) * reach + 1.0) * ${f(2 ** DATA_LEVEL / 2)}, whole = floor(onTiles), slope = vec2(0.0), dx = dFdx(onTiles), dy = dFdy(onTiles);
        float grain = 1.0, bowls = 1.0;
        if (inventedOn) {
          vec3 gx = dFdx(vGround), gy = dFdy(vGround);
          float pixelKm = 0.82 * sqrt(dot(gx, gx) + dot(gy, gy)), run;
          vec2 toSun = vec2(dot(sun, along), dot(sun, across));
          run = max(0.001, length(toSun));
          slope = inventedSlope(vec3(whole, level), onTiles - whole, ${f(face)}, mat2(dot(stepU, along), dot(stepU, across), dot(stepV, along), dot(stepV, across)) * ${f(MOON.radius)}, pixelKm, toSun / run, dot(sun, up) / run, bowls);
          if (pixelKm < 0.03) grain = soilGrain(onTiles - whole, dx, dy, level, 1.0, slope);
        }
        vec3 n = normalize(up - along * slope.x - across * slope.y), eye = normalize(-vGround), facing = normalize(up * 0.8 - (sun - up * dot(sun, up)));
        float light = dot(n, sun) * open_ * bowls, high = dot(up, sun);
        vec3 albedo = soilColour(up, grain);
        float lit = reflectance(model, light, max(dot(n, eye), 0.02), degrees(acos(clamp(dot(eye, sun), -1.0, 1.0))));
        float fill = shadowLight * max(${f(FILL.night)}, smoothstep(${f(FILL.from)}, ${f(FILL.to)}, high)) * (0.45 + 0.55 * max(0.0, dot(n, facing)));
        return albedo * (lit + fill + earthLight * max(0.0, dot(n, earth)) * vec3(0.8, 0.92, 1.15)) * exposure;
      }
      // The share of a far light that comes down to a place through a round opening this wide and this far above it.
      float through(vec3 light, float under, float wide) {
        if (light.y <= 0.0) return 0.0;
        float way = under / light.y, soft = 0.02 + way * ${f(SUN_WIDTH)};
        return 1.0 - smoothstep(wide - soft, wide + soft, length(vAt.xz + light.xz * way));
      }
      void main() {
        #ifdef IRIS
        float blade, edge, cover; vec2 on, lean;
        if (!irisAt(vAt.xz / ${f(radius)}, door, blade, on, edge, cover, lean)) discard;
        float side = dot(vFacing, vGround) < 0.0 ? 1.0 : -1.0;
        #else
        float side = gl_FrontFacing ? 1.0 : -1.0;
        #endif
        float r = length(vAt.xz), turn = atan(vAt.z, vAt.x) * 0.15915494, pixel = 0.7 * length(fwidth(vAt));
        // Three ways: out from the axis, round it, and up.
        vec3 n = normalize(vNormal) * side, out_ = vec3(vAt.x, 0.0, vAt.z) / max(r, 0.001), round_ = vec3(-out_.z, 0.0, out_.x);
        bool wall = r < ${f(radius)} + 0.01;
        #if defined(IRIS)
        Plated plated = bladePlates(blade, on, pixel);
        plated.shade *= irisShade(edge, cover, pixel / ${f(radius)});
        n = normalize(n + vec3(lean.x, 0.0, lean.y) * ${f(LEAN)} + 0.5 * (out_ * plated.lean.x + round_ * plated.lean.y));
        #elif defined(PLATE)
        // Courses round the floor of the chamber.
        Plated plated = shaftPlates(turn, r, (floor(r / ${f(COURSE)}) + 0.5) * ${f(COURSE * Math.PI * 2)}, vAt, pixel);
        n = normalize(n + round_ * plated.lean.x + out_ * plated.lean.y);
        #else
        // Courses down the wall, one on the collar.
        Plated plated = shaftPlates(turn, wall ? vAt.y : (r - ${f(radius)}) * ${f(COURSE / COLLAR.width * .999)}, ${f(radius * Math.PI * 2)}, vAt, pixel);
        n = normalize(n + round_ * plated.lean.x + (wall ? vec3(0.0, 1.0, 0.0) : out_) * plated.lean.y);
        #endif
        #ifdef STEEL
        vec3 base = wall ? ${glsl(STEEL.wall)} : ${glsl(STEEL.collar)};
        #else
        vec3 base = ${glsl(STEEL[part] ?? STEEL.wall)};
        #endif
        base *= plated.steel * plated.shade / ${f(PLATES.scale[0])};
        float lit = max(dot(n, sunLocal), 0.0) * ${f(LAMBERT)} * open, glow = earthLight * max(dot(n, earthLocal), 0.0), sky = 1.0, strip = 0.0;
        vec3 chamber = vec3(0.0);
        if (wall) {
          float under = ${f(lip)} - vAt.y;
          lit *= through(sunLocal, under, ${f(radius)});
          glow *= through(earthLocal, under, ${f(radius)});
          sky = exp(-under / ${f(SKY_REACH)});
          // Under the iris only what it lets in.
          float low = ${f(shut)} - r * r * ${(1 / (2 * MOON.radius)).toExponential(6)} - vAt.y;
          if (low > 0.001 || side < 0.0) {
            lit *= through(sunLocal, max(low, 0.0), ${f(radius)} * door);
            glow *= through(earthLocal, max(low, 0.0), ${f(radius)} * door);
            sky *= door;
            // The chamber's own ring of light, set for the picture and not for the sun's exposure.
            chamber = shaftRings(r, vAt.y + r * r * ${(1 / (2 * MOON.radius)).toExponential(6)}, vec2(dot(n, out_), n.y), ${f(CHAMBER_RING)}, 1.0, pixel, strip);
          }
        }
        // The light of the lift's hatch, under the craft.
        vec3 off = (vGround - craft) * 10.0;
        vec3 colour = base * ${glsl(HATCH_LIGHT)} * hatch / (1.0 + dot(off, off)) + base * chamber * ${f(LAMP_LIFT)};
        colour += base * (lit + ambient * sky + glow * vec3(0.8, 0.92, 1.15)) * exposure;
        // The craft's lamps, as on the ground: in metres, set for the picture and not for the sun's exposure.
        if (craftSize > 0.0) colour += base * lightLocal(craftFrame * normalize(vFacing) * side, craftFrame * (vGround - craft) * 1000.0, 0.15) * 0.3183;
        colour = mix(colour, RING_GLOW, strip);
        #ifndef PLATE
        // Dust on what looks up: on the collar, and on the blades of the iris, which it rides.
        float lies = step(0.5, vNormal.y * side) * step(${f(radius - .001)}, r);
        vec2 lay = vAt.xz;
        #ifdef IRIS
        lies = side > 0.0 ? 1.0 - smoothstep(0.0, ${f(DUST.open)}, door) * (1.0 - smoothstep(${f(DUST.edge)}, ${f(DUST.edge + DUST.soft)}, edge)) : 0.0;
        lay = irisLay(blade, on) * ${f(radius)};
        #endif
        if (lies > 0.0) {
          float open_ = open;
          #ifdef IRIS
          open_ *= through(sunLocal, ${f(lip - shut)}, ${f(radius)});
          #endif
          vec3 soil = dust(lay, axes, open_);
          #ifdef IRIS
          soil *= mix(1.0, irisShade(1.0, cover, pixel / ${f(radius)}), smoothstep(0.0, ${f(DUST.open)}, door));
          #endif
          colour = mix(colour, soil, lies);
        }
        #endif
        // The picture is stored in 32 bits: the ground's own noise hides its steps.
        gl_FragColor = vec4(colour * (1.0 + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) * 0.03), 1.0);
      }`,
  });
  const level = Array.from({length: RINGS + 1}, (_, i) => { const r = i / RINGS * radius; return new Vector2(r, deep - drop(r)); });
  const steel = new Mesh(new LatheGeometry(outline, SIDES), material('steel')), plate = new Mesh(new LatheGeometry(level, SIDES), material('plate')), iris = new Mesh(createIrisGeometry(), material('iris'));
  // Over the mouth, drawn before the ground and after the steel: no ground shows inside the opening from above.
  const cap = new Mesh(new CircleGeometry(radius, SIDES).rotateX(-Math.PI / 2).translate(0, lip, 0), new MeshBasicMaterial({colorWrite: false}));
  steel.renderOrder = plate.renderOrder = iris.renderOrder = -2;
  cap.renderOrder = -1;
  for (const mesh of [steel, plate, iris, cap]) mesh.frustumCulled = false;
  const group = new Group();
  group.add(steel, plate, iris, cap);
  group.quaternion.copy(toLocal).invert();
  uniforms.holeAxis.value.copy(axis);
  // Where the ground's shader puts what lies inside the rim: the rim's radius, its height, how far under it the rest goes,
  // and the km next to the rim that stay level, for a tile whose half width is 1 of a cube face.
  rim.set(RIM, floor - drop(RIM), UNDER - deep, KEPT_CELLS * 2 * MOON.radius / CELLS);
  return {
    group,
    // The iris: set `want` to open or shut it.
    door,
    // km of ground between a place and the collar, 0 over it. eye: from the Moon's centre.
    apart: eye => Math.max(0, axis.angleTo(eye) * (MOON.radius + floor) - outer),
    // Before each picture. eye: km from the Moon's centre, where the picture is taken from. sunlit: the share of the sun
    // that the crater lets onto its floor, 0 to 1. hatch: how bright the light of the lift's hatch is, 0 to 1.
    update(eye, sunlit, hatch) {
      group.position.copy(axis).multiplyScalar(MOON.radius + floor).sub(eye);
      uniforms.holeAt.value.copy(axis).multiplyScalar(MOON.radius).sub(eye);
      sun.copy(uniforms.sun.value).applyQuaternion(toLocal);
      earth.copy(uniforms.earth.value).applyQuaternion(toLocal);
      own.open.value = sunlit;
      own.door.value = door.open;
      own.hatch.value = hatch;
      // Shut and with nobody near there is no hole: the ground lies where it always did.
      const away = eye.length() - MOON.radius, gone = door.open === 0 && !door.want && away > HOLE.iris;
      uniforms.holeRim.value.copy(rim);
      if (gone) uniforms.holeRim.value.x = 0;
      steel.visible = cap.visible = !gone;
      iris.visible = !gone && door.open < 1;
      // From the lift, under the plate, the hatch shows what is over it.
      plate.visible = !gone && away > HOLE.plate;
      own.ambient.value = uniforms.shadowLight.value * fillShare(sun.y);
    },
    dispose() {
      for (const mesh of [steel, plate, iris, cap]) { mesh.geometry.dispose(); mesh.material.dispose(); }
      uniforms.holeRim.value.setScalar(0);
    },
  };
}

// km of a place from the hole's axis, along the ground. up: unit vector from the Moon's centre.
const fromAxis = up => (up.dot(HOLE.axis) > 0 ? MOON.radius * Math.sqrt(Math.max(0, 1 - up.dot(HOLE.axis) ** 2)) : Infinity);
// No soil in the opening or on its collar: nothing there for a craft to stir.
export const onSteel = up => fromAxis(up) < HOLE.radius + COLLAR.width;
// m over the floor of the chamber, for a craft under the iris and clear of the wall; Infinity elsewhere. at: km from the
// Moon's centre.
export function overPlate(at) {
  const along = at.dot(HOLE.axis), km = at.length() - MOON.radius;
  return along > 0 && km < HOLE.iris && at.lengthSq() - along * along < (HOLE.radius - HOLE.ramp) ** 2 ? (km - HOLE.plate) * 1000 : Infinity;
}
// A place at least that far from the wall, over the same side of the hole. at: changed in place.
export function clearOfWall(at) {
  const length = at.length(), most = (HOLE.radius - HOLE.ramp) * .98, along = at.dot(HOLE.axis), off = Math.sqrt(Math.max(0, length * length - along * along));
  if (off <= most) return at;
  return at.addScaledVector(HOLE.axis, -along).multiplyScalar(most / off).addScaledVector(HOLE.axis, along).setLength(length);
}
// The ground as a surface pilot reads it, km from the mean sphere. In the opening it is the floor of the chamber, which
// rises to the crater's at the wall: a pilot that follows the ground takes the wall for a slope. Over the collar it is
// the collar. real(up): the ground of the relief.
export function pilotGround(up, real) {
  const r = fromAxis(up);
  if (r >= HOLE.radius + COLLAR.width) return real(up);
  if (r >= HOLE.radius) return Math.max(real(up), HOLE.floor + COLLAR.lip);
  const back = Math.min(1, Math.max(0, (r - (HOLE.radius - HOLE.ramp)) / HOLE.ramp));
  return HOLE.plate + (HOLE.floor - HOLE.plate) * back * back * (3 - 2 * back);
}
// The same for an eye without a craft, while the iris is not open.
export const shutGround = (up, real) => (fromAxis(up) < HOLE.radius ? Math.max(HOLE.iris, pilotGround(up, real)) : pilotGround(up, real));
const GAP = .01, CLEAR = .6;   // km a craft keeps from the shut iris; how far open lets one through
// Where a craft that goes from one height to another ends up, km: a shut iris stops it on either side. open: of the iris.
export function irisLid(up, open, from, to) {
  if (open >= CLEAR || fromAxis(up) >= HOLE.radius) return to;
  return from >= HOLE.iris ? Math.max(to, HOLE.iris + GAP) : Math.min(to, HOLE.iris - GAP);
}
// The share of the daylight that reaches a height, km, over the hole.
export const irisDaylight = (up, open, km) => (km < HOLE.iris && fromAxis(up) < HOLE.radius ? open : 1);
