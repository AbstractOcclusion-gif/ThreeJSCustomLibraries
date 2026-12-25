// Tycho's hole, from outside (docs/Hollow-Moon.md): an opening in the crater's flat floor, and the wide tube under
// it, open right down to the inside of the Moon, whose core glows in its foot. From far it is one more crater in shadow:
// its collar lies under the ground's own soil, crater for crater, and its lights only show from near. The lift that comes up
// in it is demo-core/lift.js; demo-core/shaft.js is the same tube from inside.
// Kilometres. The ground itself stands aside in its own vertex shader (surface.js); a cap that only writes depth
// covers the mouth, so the hole is a clean circle from any distance, whatever the size of the ground's mesh there.
import {CircleGeometry, DoubleSide, Group, Matrix3, MathUtils, Matrix4, LatheGeometry, Mesh, MeshBasicMaterial, Quaternion, ShaderMaterial, Vector2, Vector3, Vector4} from 'three';
import {CRATERS, SHAFT_KM, UNIT_KM} from '../demo-core/layout.js';
import {LENGTH_KM, SHAFT_GLSL} from '../demo-core/shaft.js';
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
  lift: SHAFT_KM.floor - SHAFT_KM.lift,      // km from the mean sphere: where the lift comes up to; no pilot gets deeper without it
  ramp: 1.5,             // km from the wall over which that depth rises, for a pilot, to the crater's floor
});
// The ring round the opening: it stands proud of the floor and its skirt goes into the ground, over the ground's edge.
const COLLAR = {width: 1.5, lip: .15, skirt: .5};
const RIM = HOLE.radius + COLLAR.width / 2;   // km: where the ground ends, under the middle of the collar
const SIDES = 96;         // of the round things
const UNDER = 3;          // km under the foot: where the ground of the opening is put away
// Vertices nearer the rim than this many of their mesh's cells stay at floor level, so that no face leads from the
// ground outside straight down: a mesh easing into its parent has edges of two cells, across a diagonal.
const KEPT_CELLS = 3.2;
const STEEL = [.085, .09, .1];   // share of the light the wall returns, on the ground's light scale (light.js)
// The core, seen in the foot: km of its radius, its colour set for the picture, how much of that the void round it has and
// how far out, km, that goes.
const CORE = {radius: UNIT_KM, tone: [.045, .085, .2], round: .15, reach: 160};
const SEEN = {from: 60, to: 12};   // km from the mouth over which the lights in the tube come up
const LAMP_LIFT = 2.5;    // the steel is darker on the ground's light scale than in the shaft: its lamps make up for it
const SKY_REACH = 12;     // km down the shaft over which the light of the open sky dies out
const SUN_WIDTH = .0047;  // radians: the sun's radius, as the ground's shader has it
const LAMBERT = relative(2, 1, 1, 0);   // a matt face under a sun overhead, on the scale of reflectance.js
const drop = r => r * r / (2 * MOON.radius);   // km a level floor lies under the plane that touches it over the hole's middle
const glsl = values => `vec3(${values.map(v => v.toFixed(4)).join(',')})`, f = value => value.toFixed(4);

// uniforms: of the ground (createSurface): the hole takes its sun, earth, exposure, light in shadows and the craft's
// lamps from them, and gives the ground's shader where it has to stand aside. lampsGLSL: `lightLocal` of the page's rig.
export function createHole(uniforms, lampsGLSL) {
  const {axis, radius, floor} = HOLE, lip = COLLAR.lip - drop(radius), outer = radius + COLLAR.width;
  // Seen from the side, from the foot up the wall, over the collar and into the ground. y: km from the floor.
  const corner = (r, y) => [new Vector2(r, y), new Vector2(r, y)];   // twice, so that it stays sharp
  const outline = [new Vector2(radius, -LENGTH_KM), ...corner(radius, lip), ...corner(outer, lip), new Vector2(outer, -COLLAR.skirt - drop(outer))];
  const toLocal = new Quaternion().setFromUnitVectors(axis, new Vector3(0, 1, 0)), sun = new Vector3(), earth = new Vector3();
  const own = {sunLocal: {value: sun}, earthLocal: {value: earth}, open: {value: 1}, ambient: {value: 0}, middle: {value: new Vector3()}, seen: {value: 0},
    axes: {value: new Matrix3().setFromMatrix4(new Matrix4().makeRotationFromQuaternion(toLocal.clone().invert()))}}, rim = new Vector4(), [face] = locate(axis);
  const vertexShader = /* glsl */`
      varying vec3 vAt, vNormal, vGround, vFacing;
      void main() {
        vAt = position; vNormal = normal;
        // As the ground's shader has them: km from the eye, in the Moon's axes.
        vGround = (modelMatrix * vec4(position, 1.0)).xyz; vFacing = mat3(modelMatrix) * normal;
        gl_Position = projectionMatrix * viewMatrix * vec4(vGround, 1.0);
      }`;
  // The wall and the collar.
  const steel = new Mesh(new LatheGeometry(outline, SIDES), new ShaderMaterial({
    side: DoubleSide,
    uniforms: {...uniforms, ...own},
    vertexShader,
    fragmentShader: /* glsl */`
      uniform vec3 sunLocal, earthLocal, craft;
      uniform float exposure, earthLight, open, ambient, craftSize, seen;
      uniform mat3 craftFrame, axes;
      varying vec3 vAt, vNormal, vGround, vFacing;
      ${lampsGLSL}
      ${NOISE_GLSL}
      ${SHAFT_GLSL}
      uniform float sunWidth, shadowLight;
      uniform vec3 sun, earth, holeAxis, holeAt;
      ${SOIL_GLSL}
      // What the ground's shader makes of bare, level soil (surface.js). at: km from the hole's axis, on the crater's floor;
      // axes: the same three ways in the Moon's axes. open_: the share of the sun.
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
        // The collar.
        if (length(vAt.xz) > ${f(radius + .01)}) { gl_FragColor = vec4(dust(vAt.xz, axes, open), 1.0); return; }
        float side = gl_FrontFacing ? 1.0 : -1.0, r = length(vAt.xz), turn = atan(vAt.z, vAt.x) * 0.15915494, pixel = 0.7 * length(fwidth(vAt));
        // Three ways: out from the axis, round it, and up.
        vec3 n = normalize(vNormal) * side, out_ = vec3(vAt.x, 0.0, vAt.z) / max(r, 0.001), round_ = vec3(-out_.z, 0.0, out_.x);
        Plated plated = shaftPlates(turn, vAt.y, vAt, pixel);
        n = normalize(n + round_ * plated.lean.x + vec3(0.0, plated.lean.y, 0.0));
        float under = ${f(lip)} - vAt.y, strip, sky = exp(-under / ${f(SKY_REACH)});
        float lit = max(dot(n, sunLocal), 0.0) * ${f(LAMBERT)} * open * through(sunLocal, under, ${f(radius)}), glow = earthLight * max(dot(n, earthLocal), 0.0) * through(earthLocal, under, ${f(radius)});
        // The rings of light, set for the picture and not for the sun's exposure.
        vec3 base = ${glsl(STEEL)} * plated.steel * plated.shade / ${f(PLATES.scale[0])}, rings = shaftRings(r, vAt.y, vec2(dot(n, out_), n.y), pixel, strip) * seen;
        vec3 colour = base * rings * ${f(LAMP_LIFT)} + base * (lit + ambient * sky + glow * vec3(0.8, 0.92, 1.15)) * exposure;
        // The craft's lamps, as on the ground: in metres, set for the picture and not for the sun's exposure.
        if (craftSize > 0.0) colour += base * lightLocal(craftFrame * normalize(vFacing) * side, craftFrame * (vGround - craft) * 1000.0, 0.15) * 0.3183;
        colour = mix(colour, RING_GLOW, strip * seen);
        // The picture is stored in 32 bits: the ground's own noise hides its steps.
        gl_FragColor = vec4(colour * (1.0 + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) * 0.03), 1.0);
      }`,
  }));
  // What shows in the foot: the core, straight ahead of whoever looks down there. middle: the Moon's, km from the eye.
  const foot = new Mesh(new CircleGeometry(radius, SIDES).rotateX(-Math.PI / 2).translate(0, -LENGTH_KM, 0), new ShaderMaterial({
    uniforms: own,
    vertexShader,
    fragmentShader: /* glsl */`
      uniform vec3 middle;
      uniform float seen;
      varying vec3 vGround;
      void main() {
        float miss = length(cross(normalize(vGround), middle)) / ${f(CORE.radius)}, soft = fwidth(miss);
        float core = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, miss);
        gl_FragColor = vec4(${glsl(CORE.tone)} * seen * mix(${f(CORE.round)} * exp((1.0 - miss) * ${f(CORE.radius / CORE.reach)}), 0.45 + 0.55 * sqrt(max(1.0 - miss * miss, 0.0)), core), 1.0);
      }`,
  }));
  // Over the mouth, drawn before the ground and after the steel: no ground shows inside the opening from above.
  const cap = new Mesh(new CircleGeometry(radius, SIDES).rotateX(-Math.PI / 2).translate(0, lip, 0), new MeshBasicMaterial({colorWrite: false}));
  steel.renderOrder = foot.renderOrder = -2;
  cap.renderOrder = -1;
  for (const mesh of [steel, foot, cap]) mesh.frustumCulled = false;
  const group = new Group();
  group.add(steel, foot, cap);
  group.quaternion.copy(toLocal).invert();
  uniforms.holeAxis.value.copy(axis);
  // Where the ground's shader puts what lies inside the rim: the rim's radius, its height, how far under it the rest goes,
  // and the km next to the rim that stay level, for a tile whose half width is 1 of a cube face.
  rim.set(RIM, floor - drop(RIM), UNDER + LENGTH_KM, KEPT_CELLS * 2 * MOON.radius / CELLS);
  return {
    group,
    // km of ground between a place and the collar, 0 over it. eye: from the Moon's centre.
    apart: eye => Math.max(0, axis.angleTo(eye) * (MOON.radius + floor) - outer),
    // Before each picture. eye: km from the Moon's centre, where the picture is taken from. sunlit: the share of the sun
    // that the crater lets onto its floor, 0 to 1.
    update(eye, sunlit) {
      group.position.copy(axis).multiplyScalar(MOON.radius + floor).sub(eye);
      uniforms.holeAt.value.copy(axis).multiplyScalar(MOON.radius).sub(eye);
      sun.copy(uniforms.sun.value).applyQuaternion(toLocal);
      earth.copy(uniforms.earth.value).applyQuaternion(toLocal);
      own.open.value = sunlit;
      own.middle.value.copy(eye).negate();
      own.seen.value = 1 - MathUtils.smoothstep(group.position.length(), SEEN.to, SEEN.from);
      uniforms.holeRim.value.copy(rim);
      own.ambient.value = uniforms.shadowLight.value * fillShare(sun.y);
    },
    dispose() {
      for (const mesh of [steel, foot, cap]) { mesh.geometry.dispose(); mesh.material.dispose(); }
      uniforms.holeRim.value.setScalar(0);
    },
  };
}

// km of a place from the hole's axis, along the ground. up: unit vector from the Moon's centre.
const fromAxis = up => (up.dot(HOLE.axis) > 0 ? MOON.radius * Math.sqrt(Math.max(0, 1 - up.dot(HOLE.axis) ** 2)) : Infinity);
// No soil in the opening or on its collar: nothing there for a craft to stir.
export const onSteel = up => fromAxis(up) < HOLE.radius + COLLAR.width;
// m over where the lift comes up to, for a craft in the tube and clear of its wall; Infinity elsewhere. at: km from the
// Moon's centre.
export function overLift(at) {
  const along = at.dot(HOLE.axis), km = at.length() - MOON.radius;
  return along > 0 && km < HOLE.floor && at.lengthSq() - along * along < (HOLE.radius - HOLE.ramp) ** 2 ? (km - HOLE.lift) * 1000 : Infinity;
}
// A place at least that far from the wall, over the same side of the hole. at: changed in place.
export function clearOfWall(at) {
  const length = at.length(), most = (HOLE.radius - HOLE.ramp) * .98, along = at.dot(HOLE.axis), off = Math.sqrt(Math.max(0, length * length - along * along));
  if (off <= most) return at;
  return at.addScaledVector(HOLE.axis, -along).multiplyScalar(most / off).addScaledVector(HOLE.axis, along).setLength(length);
}
// The ground as a surface pilot reads it, km from the mean sphere. In the opening it is where the lift comes up
// to, which rises to the crater's floor at the wall: a pilot that follows the ground takes the wall for a slope. Over the collar it is
// the collar. real(up): the ground of the relief.
export function pilotGround(up, real) {
  const r = fromAxis(up);
  if (r >= HOLE.radius + COLLAR.width) return real(up);
  if (r >= HOLE.radius) return Math.max(real(up), HOLE.floor + COLLAR.lip);
  const back = Math.min(1, Math.max(0, (r - (HOLE.radius - HOLE.ramp)) / HOLE.ramp));
  return HOLE.lift + (HOLE.floor - HOLE.lift) * back * back * (3 - 2 * back);
}
