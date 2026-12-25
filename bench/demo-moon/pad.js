// The landing pad of the lift, from outside (docs/Hollow-Moon.md): a made crater on Tycho's floor, its rim of the ground's own
// soil, crater for crater, so that from far it is one more of them; in it a bowl of steel, level, with rings of light round
// the iris hatch in its middle. What comes out of that hatch is demo-core/lift.js; the same place from inside is
// demo-core/ceiling.js.
// Kilometres. The ground itself stands aside in its own vertex shader (surface.js); a cap that only writes depth
// covers the crater, so it is whole from any distance, whatever the size of the ground's mesh there.
import {BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Matrix3, MathUtils, Matrix4, Mesh, MeshBasicMaterial, Quaternion, ShaderMaterial, Vector3, Vector4} from 'three';
import {AXES_INSIDE, CRATERS, PAD_KM, TO_SHAFT} from '../demo-core/layout.js';
import {INNER, landingGLSL, LIGHTS} from '../demo-core/landing.js';
import {createHatch} from '../demo-core/well.js';
import {FINISH_GLSL} from '../../src/core/surface-finish.js';
import {MOON} from './body.js';
import {FILL, fillShare} from './light.js';
import {SOIL_GLSL} from './surface.js';
import {relative} from './reflectance.js';
import {CELLS, DATA_LEVEL, locate} from './tiles.js';

// The inside of the Moon has its north on y and counts in units of UNIT_KM (demo-core/layout.js): the same place, here.
const outside = ({x, y, z}) => new Vector3(x, -z, y);
// The crater, from the middle out: the level pad, a slope of steel, its lip, then soil: up to the crest and down to the ground.
const BOWL = {level: .325, slope: .36, lip: .375, crest: .5, outer: .85, lipHigh: -.012, crestHigh: .036, foot: .05};
export const PAD = Object.freeze({
  axis: outside(CRATERS.tycho.direction),   // from the Moon's centre through the middle of the pad
  floor: PAD_KM.floor,                      // km from the mean sphere: the ground there
  hatch: PAD_KM.floor - PAD_KM.depth,       // and the pad
  level: BOWL.level, steel: BOWL.lip, outer: BOWL.outer,   // km from the axis: the level pad, all the steel, and the whole crater
});
const RIM = .62;          // km: where the ground ends, under the outer slope
const SIDES = 144;        // round it
const UNDER = .4;         // km under the ground: where the ground of the crater is put away
// Vertices nearer the rim than this many of their mesh's cells stay at floor level, so that no face leads from the
// ground outside straight down: a mesh easing into its parent has edges of two cells, across a diagonal.
const KEPT_CELLS = 3.2;
// An eye down in the bowl, less than `over` km above the pad, has the cap over it, or too near to be drawn: a square of the ground's
// mesh is as wide as the whole crater. Then the edge goes down too, by `sinks`: the crest hides what that does outside.
const DEEP_EYE = {over: .1, sinks: .045};
const SEEN = {from: 260, to: 120};   // km off, over which the rings of light come up
const LAMP = .55;         // how bright they are on the steel beside them
const SUN_WIDTH = .0047;  // radians: the sun's radius, as the ground's shader has it
const LAMBERT = relative(2, 1, 1, 0);   // a matt face under a sun overhead, on the scale of reflectance.js
const CLOSER = {share: .025, from: 2, to: 20};   // from far the ground's mesh is coarse and may lie over the crater: so many km off, it is drawn this much nearer to the eye, and as much smaller
const STEEL = .24;        // share of the light that the plates return, on the ground's light scale (light.js), for each of their own
const {smoothstep} = MathUtils;
const drop = r => r * r / (2 * MOON.radius);   // km a level floor lies under the plane that touches it over the pad's middle
const f = value => value.toFixed(4);
// No real crater is round. -1 to 1, round it.
const uneven = turn => .4 * Math.sin(3 * turn + 1) + .3 * Math.sin(5 * turn + 2.3) + .2 * Math.sin(11 * turn + .7) + .1 * Math.sin(23 * turn);
// Its height over the ground, km, this far from the axis.
// buried: with the foot of its outer slope under the ground, which hides where the two meet.
export function bowlAt(r, turn = 0, buried = true) {
  const {level, slope, lip, crest, outer, lipHigh, crestHigh, foot} = BOWL;
  if (r <= level) return -PAD_KM.depth;
  if (r <= slope) return -PAD_KM.depth + (lipHigh + PAD_KM.depth) * (r - level) / (slope - level);
  if (r <= lip) return lipHigh;
  const high = crestHigh * (1 + .22 * uneven(turn));
  if (r <= crest) return lipHigh + (high - lipHigh) * smoothstep(r, lip, crest);
  const s = (r - crest) / (outer - crest);
  return high * (1 - s) ** 2 * (1 + 2 * s) - (buried ? foot * smoothstep(s, .8, 1) : 0);
}

// The whole bowl round the hatch, as one height field. y: km over the plane of the pad.
function bowlGeometry() {
  const {level, slope, lip, crest, outer} = BOWL, bend = .0004, between = (a, b, n) => Array.from({length: n}, (_, i) => a + (b - a) * (i + 1) / (n + 1));
  const radii = [INNER / 1000, .15, level - bend, level + bend, slope - bend, slope + bend, lip, ...between(lip, crest, 7), crest, ...between(crest, outer, 9), outer];
  const at = [], normal = [], index = [], high = (r, turn, buried = false) => bowlAt(r, turn, buried) + PAD_KM.depth - drop(r), n = new Vector3(), step = 1e-4;
  for (const r of radii) for (let i = 0; i <= SIDES; i++) {
    const turn = i / SIDES * Math.PI * 2, c = Math.cos(turn), s = Math.sin(turn), out = (high(r + step, turn) - high(r - step, turn)) / (2 * step), round = (high(r, turn + step) - high(r, turn - step)) / (2 * step * r);
    at.push(r * c, high(r, turn, true), r * s);
    n.set(-out * c + round * s, 1, -out * s - round * c).normalize();
    normal.push(n.x, n.y, n.z);
  }
  for (let k = 0; k < radii.length - 1; k++) for (let i = 0; i < SIDES; i++) { const a = k * (SIDES + 1) + i, b = a + SIDES + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(at, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  geometry.setIndex(index);
  // The cap: from crest to crest.
  const first = radii.indexOf(crest) * (SIDES + 1) * 3, rim = at.slice(first, first + (SIDES + 1) * 3), cap = new BufferGeometry(), fan = [];
  for (let i = 1; i <= SIDES; i++) fan.push(0, i + 1, i);
  cap.setAttribute('position', new Float32BufferAttribute([0, BOWL.crestHigh + PAD_KM.depth, 0, ...rim], 3));
  cap.setIndex(fan);
  return {geometry, cap};
}

// uniforms: of the ground (createSurface): the pad takes its sun, earth, exposure, light in shadows and the craft's
// lamps from them, and gives the ground's shader where it has to stand aside. lampsGLSL: `lightLocal` of the page's rig.
export function createPad(uniforms, lampsGLSL) {
  const {axis, floor, hatch: high} = PAD, {geometry, cap: lid} = bowlGeometry(), crest = BOWL.crestHigh + PAD_KM.depth;
  const toLocal = new Quaternion().multiplyQuaternions(TO_SHAFT, AXES_INSIDE), sun = new Vector3(), earth = new Vector3();
  const own = {sunLocal: {value: sun}, earthLocal: {value: earth}, open: {value: 1}, ambient: {value: 0}, seen: {value: 0},
    axes: {value: new Matrix3().setFromMatrix4(new Matrix4().makeRotationFromQuaternion(toLocal.clone().invert()))}}, rim = new Vector4(), [face] = locate(axis);
  const bowl = new Mesh(geometry, new ShaderMaterial({
    side: DoubleSide,
    uniforms: {...uniforms, ...own},
    vertexShader: /* glsl */`
      varying vec3 vAt, vNormal, vGround, vFacing, vViewPosition;
      void main() {
        vAt = position; vNormal = normal;
        // As the ground's shader has them: km from the eye, in the Moon's axes.
        vGround = (modelMatrix * vec4(position, 1.0)).xyz; vFacing = mat3(modelMatrix) * normal;
        vec4 seen = viewMatrix * vec4(vGround, 1.0);
        vViewPosition = -seen.xyz;
        gl_Position = projectionMatrix * seen;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 sunLocal, earthLocal, craft;
      uniform float exposure, earthLight, open, ambient, craftSize, seen;
      uniform mat3 craftFrame, axes;
      varying vec3 vAt, vNormal, vGround, vFacing, vViewPosition;
      ${lampsGLSL}
      ${FINISH_GLSL}
      ${landingGLSL(LIGHTS)}
      uniform float sunWidth, shadowLight;
      uniform vec3 sun, earth, holeAxis, holeAt;
      ${SOIL_GLSL}
      // What the ground's shader makes of bare soil (surface.js). at: km from the hole's axis, on the crater's floor;
      // face: which way it looks; axes: the same three ways, in the Moon's axes. open_: the share of the sun.
      vec3 dust(vec2 at, vec3 face, mat3 axes, float open_) {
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
        vec3 n = normalize(face - along * slope.x - across * slope.y), eye = normalize(-vGround), facing = normalize(up * 0.8 - (sun - up * dot(sun, up)));
        float light = dot(n, sun) * open_ * bowls, high = dot(up, sun);
        vec3 albedo = soilColour(up, grain);
        float lit = reflectance(model, light, max(dot(n, eye), 0.02), degrees(acos(clamp(dot(eye, sun), -1.0, 1.0))));
        float fill = shadowLight * max(${f(FILL.night)}, smoothstep(${f(FILL.from)}, ${f(FILL.to)}, high)) * (0.45 + 0.55 * max(0.0, dot(n, facing)));
        return albedo * (lit + fill + earthLight * max(0.0, dot(n, earth)) * vec3(0.8, 0.92, 1.15)) * exposure;
      }
      // The share of a far light that comes over the crest to a place in the bowl.
      float over(vec3 light) {
        float under = ${f(crest)} - vAt.y, r = length(vAt.xz);
        if (light.y <= 0.0) return 0.0;
        if (under <= 0.0 || r > ${f(BOWL.crest)}) return 1.0;
        float way = under / light.y, soft = 0.004 + way * ${f(SUN_WIDTH)};
        return 1.0 - smoothstep(${f(BOWL.crest)} - soft, ${f(BOWL.crest)} + soft, length(vAt.xz + light.xz * way));
      }
      void main() {
        float r = length(vAt.xz), pixel = 0.7 * length(fwidth(vAt)), lit = open * over(sunLocal), strip;
        vec3 metres = vAt * 1000.0;
        // Dust has drifted over the lip, thinner and thinner.
        float drift = ${f(BOWL.lip)} - 0.016 * valueNoise(metres * 0.045) - 0.006 * valueNoise(metres * 0.2), covered = smoothstep(-0.007, 0.002, r - drift - 0.003 * valueNoise(metres * 1.3));
        vec3 soil = covered > 0.0 ? dust(vAt.xz, normalize(vFacing), axes, lit) : vec3(0.0);
        if (covered >= 1.0) { gl_FragColor = vec4(soil, 1.0); return; }
        // Three ways: out from the axis, round it, and up.
        vec3 out_ = vec3(vAt.x, 0.0, vAt.z) / max(r, 0.001), round_ = vec3(-out_.z, 0.0, out_.x), n;
        Plated plated = landingPlates(metres.xz, pixel * 1000.0);
        n = normalize(normalize(vNormal) + round_ * plated.lean.x + out_ * plated.lean.y);
        vec3 rings = landingLight(r * 1000.0, 700.0 * fwidth(r), strip) * seen;
        vec3 base = plated.steel * plated.shade;
        float bright = max(dot(n, sunLocal), 0.0) * ${f(LAMBERT)} * lit, glow = earthLight * max(dot(n, earthLocal), 0.0);
        vec3 colour = base * rings * ${f(LAMP)} + base * ${f(STEEL)} * (bright + ambient + glow * vec3(0.8, 0.92, 1.15)) * exposure;
        // The craft's lamps, as on the ground: in metres, set for the picture and not for the sun's exposure.
        if (craftSize > 0.0) colour += base * lightLocal(craftFrame * normalize(vFacing), craftFrame * (vGround - craft) * 1000.0, 0.15) * 0.3183;
        colour = mix(mix(colour, LANDING_GLOW, strip * seen), soil, covered);
        // The picture is stored in 32 bits: the ground's own noise hides its steps.
        gl_FragColor = vec4(colour * (1.0 + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) * 0.03), 1.0);
      }`,
  }));
  // Over the crater, drawn before the ground and after the bowl: no ground shows inside it from above.
  const cap = new Mesh(lid, new MeshBasicMaterial({colorWrite: false, side: DoubleSide})), hatch = createHatch(1);
  hatch.group.scale.setScalar(.001);
  bowl.renderOrder = -2;
  for (const mesh of hatch.group.children) mesh.renderOrder = -2;
  cap.renderOrder = -1;
  for (const mesh of [bowl, cap]) mesh.frustumCulled = false;
  const group = new Group();
  group.add(bowl, hatch.group, cap);
  group.quaternion.copy(toLocal).invert();
  uniforms.holeAxis.value.copy(axis);
  // Where the ground's shader puts what lies inside the rim: the rim's radius, its height, how far under it the rest goes,
  // and the km next to the rim that stay level, for a tile whose half width is 1 of a cube face.
  rim.set(RIM, floor - drop(RIM), UNDER, KEPT_CELLS * 2 * MOON.radius / CELLS);
  return {
    group,
    // km of ground between a place and the crater, 0 over it. eye: from the Moon's centre.
    apart: eye => Math.max(0, axis.angleTo(eye) * (MOON.radius + floor) - BOWL.outer),
    // Before each picture. eye: km from the Moon's centre, where the picture is taken from. sunlit: the share of the sun
    // that Tycho lets onto its floor, 0 to 1. hatched: whether it shows, or the lift's is there.
    update(eye, sunlit, hatched = true) {
      group.position.copy(axis).multiplyScalar(MOON.radius + high).sub(eye);
      const off = group.position.length(), nearer = 1 - CLOSER.share * smoothstep(off, CLOSER.from, CLOSER.to);
      group.position.multiplyScalar(nearer);
      group.scale.setScalar(nearer);
      uniforms.holeAt.value.copy(axis).multiplyScalar(MOON.radius).sub(eye);
      sun.copy(uniforms.sun.value).applyQuaternion(toLocal);
      earth.copy(uniforms.earth.value).applyQuaternion(toLocal);
      own.open.value = sunlit;
      own.seen.value = 1 - smoothstep(off, SEEN.to, SEEN.from);
      hatch.group.visible = hatched;
      // Down in the bowl the cap would hide what stands behind it over the crest.
      const deep = overHatch(eye) < DEEP_EYE.over * 1000;
      cap.visible = !deep;
      uniforms.holeRim.value.copy(rim);
      if (deep) uniforms.holeRim.value.y -= DEEP_EYE.sinks;
      own.ambient.value = uniforms.shadowLight.value * fillShare(sun.y);
    },
    dispose() {
      for (const mesh of [bowl, cap]) { mesh.geometry.dispose(); mesh.material.dispose(); }
      hatch.dispose();
      uniforms.holeRim.value.setScalar(0);
    },
  };
}

// km of a place from the pad's axis, along the ground. up: unit vector from the Moon's centre.
const fromAxis = up => (up.dot(PAD.axis) > 0 ? MOON.radius * Math.sqrt(Math.max(0, 1 - up.dot(PAD.axis) ** 2)) : Infinity);
// No soil on the steel: nothing there for a craft to stir.
export const onSteel = up => fromAxis(up) < PAD.steel;
// m over the hatch, for a craft over the crater; Infinity elsewhere. at: km from the Moon's centre.
export function overHatch(at) {
  const along = at.dot(PAD.axis);
  return along > 0 && at.lengthSq() - along * along < BOWL.crest ** 2 ? (along - MOON.radius - PAD.hatch) * 1000 : Infinity;
}
// The two level ways that the bowl is counted from, in the Moon's axes.
const fromBowl = new Quaternion().multiplyQuaternions(TO_SHAFT, AXES_INSIDE).invert(), WIDE = new Vector3(1, 0, 0).applyQuaternion(fromBowl), DEEP = new Vector3(0, 0, 1).applyQuaternion(fromBowl);
// The ground as a surface pilot reads it, km from the mean sphere: the crater where that is, else the relief. real(up): the relief.
export function pilotGround(up, real) {
  const r = fromAxis(up);
  if (r >= PAD.outer) return real(up);
  const made = PAD.floor + bowlAt(r, Math.atan2(up.dot(DEEP), up.dot(WIDE)));
  return r > BOWL.crest ? Math.max(real(up), made) : made;
}
