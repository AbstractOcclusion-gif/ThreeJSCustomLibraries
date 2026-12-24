// Tycho's hole, from outside (docs/Hollow-Moon.md): an opening in the crater's flat floor with a steel collar round it,
// and the wall of the shaft down to the inner face of the hull, shut there by a plate until the way in is built.
// Kilometres. The ground itself stands aside in its own vertex shader (surface.js); a cap that only writes depth
// covers the mouth, so the hole is a clean circle from any distance, whatever the size of the ground's mesh there.
import {CircleGeometry, DoubleSide, Group, LatheGeometry, Mesh, MeshBasicMaterial, Quaternion, ShaderMaterial, Vector2, Vector3} from 'three';
import {CRATERS, HULL, UNIT_KM} from '../demo-core/layout.js';
import {MOON} from './body.js';
import {fillShare} from './light.js';
import {relative} from './reflectance.js';
import {CELLS} from './tiles.js';

// The inside of the Moon has its north on y and counts in units of UNIT_KM (demo-core/layout.js): the same place, here.
const outside = ({x, y, z}) => new Vector3(x, -z, y);
export const HOLE = Object.freeze({
  axis: outside(CRATERS.tycho.direction),   // from the Moon's centre through the middle of the hole
  radius: 15,            // km: the opening. Tycho's floor is flat from 8 to 20 km from its middle
  floor: -3.3,           // km from the mean sphere: that flat floor, within 150 m (read from the relief)
  bottom: HULL * UNIT_KM - MOON.radius,   // km from the mean sphere: the inner face of the hull, where the shaft ends
  switch: 2.5,           // km under the floor from where the mouth's rim hides all ground: as deep as a surface pilot goes
  ramp: 1.5,             // km from the wall over which that pilot's floor rises back to the real one
});
// The ring round the opening: it stands proud of the floor and its skirt goes into the ground, over the ground's edge.
const COLLAR = {width: 1.5, lip: .15, skirt: .5};
const RIM = HOLE.radius + COLLAR.width / 2;   // km: where the ground ends, under the middle of the collar
const SIDES = 96;
const UNDER = 3;          // km under the plate: where the ground of the opening is put away
// Vertices nearer the rim than this many of their mesh's cells stay at floor level, so that no face leads from the
// ground outside straight down: a mesh easing into its parent has edges of two cells, across a diagonal.
const KEPT_CELLS = 3.2;
// The steel, on the ground's light scale (light.js): share of the light each part returns.
const STEEL = {wall: [.085, .09, .1], collar: [.15, .155, .165], plate: [.07, .075, .085]};
const PLATES = {round: 48, ring: 2.2, petals: 12, seam: .006, tones: .3, groove: .6};   // plates round the shaft; km between two rings; of the shut plate; half width of a seam, share of a plate; how far plates differ; how dark a seam is
const SKY_REACH = 12;     // km down the shaft over which the light of the open sky dies out
const SUN_WIDTH = .0047;  // radians: the sun's radius, as the ground's shader has it
const LAMBERT = relative(2, 1, 1, 0);   // a matt face under a sun overhead, on the scale of reflectance.js
const drop = r => r * r / (2 * MOON.radius);   // km a level floor lies under the plane that touches it over the hole's middle
const glsl = values => `vec3(${values.map(v => v.toFixed(4)).join(',')})`, f = value => value.toFixed(4);

// uniforms: of the ground (createSurface): the hole takes its sun, earth, exposure, light in shadows and the craft's
// lamps from them, and gives the ground's shader where it has to stand aside. lampsGLSL: `lightLocal` of the page's rig.
export function createHole(uniforms, lampsGLSL) {
  const {axis, radius, floor, bottom} = HOLE, deep = bottom - floor, lip = COLLAR.lip - drop(radius), outer = radius + COLLAR.width;
  // Seen from the side, from the middle of the plate up the wall, over the collar and into the ground. y: km from the floor.
  const corner = (r, y) => [new Vector2(r, y), new Vector2(r, y)];   // twice, so that it stays sharp
  const outline = [new Vector2(0, deep), ...corner(radius, deep), ...corner(radius, lip), ...corner(outer, lip), new Vector2(outer, -COLLAR.skirt - drop(outer))];
  const toLocal = new Quaternion().setFromUnitVectors(axis, new Vector3(0, 1, 0)), sun = new Vector3(), earth = new Vector3();
  const own = {sunLocal: {value: sun}, earthLocal: {value: earth}, open: {value: 1}, ambient: {value: 0}};
  const material = new ShaderMaterial({
    side: DoubleSide,
    uniforms: {...uniforms, ...own},
    vertexShader: /* glsl */`
      varying vec3 vAt, vNormal, vGround, vFacing;
      void main() {
        vAt = position; vNormal = normal;
        // As the ground's shader has them: km from the eye, in the Moon's axes.
        vGround = (modelMatrix * vec4(position, 1.0)).xyz; vFacing = mat3(modelMatrix) * normal;
        gl_Position = projectionMatrix * viewMatrix * vec4(vGround, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 sunLocal, earthLocal, craft;
      uniform float exposure, earthLight, open, ambient, craftSize;
      uniform mat3 craftFrame;
      varying vec3 vAt, vNormal, vGround, vFacing;
      ${lampsGLSL}
      float cell(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      // The share of a far light that comes down the mouth to a place in the shaft: 1 while its ray leaves by the opening.
      float through(vec3 light, float under) {
        if (light.y <= 0.0) return 0.0;
        float way = under / light.y, soft = 0.02 + way * ${f(SUN_WIDTH)};
        return 1.0 - smoothstep(${f(radius)} - soft, ${f(radius)} + soft, length(vAt.xz + light.xz * way));
      }
      void main() {
        float side = gl_FrontFacing ? 1.0 : -1.0, r = length(vAt.xz), turn = atan(vAt.z, vAt.x) * 0.15915494;
        vec3 n = normalize(vNormal) * side;
        // Plates: petals on the shut plate, courses between rings on the wall, one course on the collar.
        bool plate = vAt.y < ${f(deep)} + 0.01, wall = !plate && r < ${f(radius)} + 0.01;
        vec2 at = plate ? vec2(turn * ${f(PLATES.petals)}, r / ${f(PLATES.ring)}) : vec2(turn * ${f(PLATES.round)}, wall ? vAt.y / ${f(PLATES.ring)} : (r - ${f(radius)}) / ${f(COLLAR.width)} * 0.999);
        vec3 base = plate ? ${glsl(STEEL.plate)} : wall ? ${glsl(STEEL.wall)} : ${glsl(STEEL.collar)};
        // The turn jumps by one where it comes round: its slope is taken where it does not.
        vec2 wide = vec2(min(fwidth(at.x), fwidth(fract(at.x + 0.5))), fwidth(at.y)), edge = 0.5 - abs(fract(at) - 0.5);
        vec2 line = 1.0 - smoothstep(vec2(${f(PLATES.seam)}), ${f(PLATES.seam)} + 1.5 * wide, edge);
        // Seams leave before they are finer than a pixel.
        float seam = max(line.x, line.y) * (1.0 - smoothstep(0.15, 0.5, max(wide.x, wide.y)));
        base *= (1.0 - ${f(PLATES.tones)} * (cell(floor(at)) - 0.5)) * (1.0 - ${f(PLATES.groove)} * seam);
        float lit = max(dot(n, sunLocal), 0.0) * ${f(LAMBERT)} * open, glow = earthLight * max(dot(n, earthLocal), 0.0), sky = 1.0;
        if (plate || wall) {
          float under = ${f(lip)} - vAt.y;
          lit *= through(sunLocal, under);
          glow *= through(earthLocal, under);
          sky = exp(-under / ${f(SKY_REACH)});
        }
        vec3 colour = base * (lit + ambient * sky + glow * vec3(0.8, 0.92, 1.15)) * exposure;
        // The craft's lamps, as on the ground: in metres, set for the picture and not for the sun's exposure.
        if (craftSize > 0.0) colour += base * lightLocal(craftFrame * normalize(vFacing) * side, craftFrame * (vGround - craft) * 1000.0, 0.15) * 0.3183;
        // The picture is stored in 32 bits: the ground's own noise hides its steps.
        gl_FragColor = vec4(colour * (1.0 + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) * 0.03), 1.0);
      }`,
  });
  const steel = new Mesh(new LatheGeometry(outline, SIDES), material);
  // Over the mouth, drawn before the ground and after the steel: no ground shows inside the opening from above.
  const cap = new Mesh(new CircleGeometry(radius, SIDES).rotateX(-Math.PI / 2).translate(0, lip, 0), new MeshBasicMaterial({colorWrite: false}));
  steel.renderOrder = -2;
  cap.renderOrder = -1;
  steel.frustumCulled = cap.frustumCulled = false;
  const group = new Group();
  group.add(steel, cap);
  group.quaternion.copy(toLocal).invert();
  uniforms.holeAxis.value.copy(axis);
  // Where the ground's shader puts what lies inside the rim: the rim's radius, its height, how far under it the rest goes,
  // and the km next to the rim that stay level, for a tile whose half width is 1 of a cube face.
  uniforms.holeRim.value.set(RIM, floor - drop(RIM), UNDER - deep, KEPT_CELLS * 2 * MOON.radius / CELLS);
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
      own.ambient.value = uniforms.shadowLight.value * fillShare(sun.y);
    },
    dispose() {
      steel.geometry.dispose();
      material.dispose();
      cap.geometry.dispose();
      cap.material.dispose();
      uniforms.holeRim.value.setScalar(0);
    },
  };
}

// km of a place from the hole's axis, along the ground. up: unit vector from the Moon's centre.
const fromAxis = up => (up.dot(HOLE.axis) > 0 ? MOON.radius * Math.sqrt(Math.max(0, 1 - up.dot(HOLE.axis) ** 2)) : Infinity);
// No soil in the opening or on its collar: nothing there for a craft to stir.
export const onSteel = up => fromAxis(up) < HOLE.radius + COLLAR.width;
// The ground as a surface pilot reads it, km from the mean sphere. In the opening it is a floor HOLE.switch under the real
// one, which rises back to it at the wall: a pilot that follows the ground sinks into the mouth and takes the wall for a
// slope. Over the collar it is the collar. real(up): the ground of the relief.
export function pilotGround(up, real) {
  const r = fromAxis(up);
  if (r >= HOLE.radius + COLLAR.width) return real(up);
  if (r >= HOLE.radius) return Math.max(real(up), HOLE.floor + COLLAR.lip);
  const back = Math.min(1, Math.max(0, (r - (HOLE.radius - HOLE.ramp)) / HOLE.ramp));
  return HOLE.floor - HOLE.switch * (1 - back * back * (3 - 2 * back));
}
