// The metal of the Moon: thousands of beams in one draw, and the inner face of the hull with its crater holes.
import {BackSide, Color, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Float32BufferAttribute, Mesh, ShaderMaterial, SphereGeometry, Vector3, Vector4} from 'three';
import {createLightingUniforms, lightingGLSL} from '../../src/core/lighting.js';
import {FINISH_GLSL} from '../../src/core/surface-finish.js';
import {lightShadowGLSL} from '../../src/lighting/light-shadows.js';
import {lightRigGLSL} from '../../src/lighting/rig.js';
import {CRADLE, CRATERS, HULL} from './layout.js';
import {KIND} from './skeleton.js';

const BEAM_SIDES = 4;
const LEAST_PIXELS = .75;   // half width of the thinnest line drawn: a thinner beam stays that wide and grows fainter
export const LAMPS = 9;     // lights of the rig that the steel reads at once: the core, and the arcs and pools that count most at the eye
export const SHADOWS = 1;   // of those, the ones whose shadow it reads: the core
export const SMOOTH_SHADOW = true;   // read with the kit's smooth light shadows: wide and soft, on a wall seen from close
export const RINGS = 3;     // turning rings of the core, whose shadow sweeps over everything outside them
// What a turning ring takes from the light behind it, and the half width of that shadow as a share of the distance to
// the centre: the core is a wide lamp, so it is soft. from: units from the centre where it sets in, past the rings.
const RING_SHADOW = {shade: .5, half: .085, from: [CRADLE.radius - .3, CRADLE.radius]};
export const PAINT = {chord: 0x9b9894, lace: 0x7d7268, cradle: 0x9a8d80};   // of the truss, near and far
const ROOM_MIPS = 6;        // of the far picture: the mip a wholly rough face mirrors
const glsl = values => `vec${values.length}(${values.map(v => v.toFixed(4)).join(', ')})`;
const linear = hex => glsl(new Color(hex).toArray());
// One light for every steel shader of the Moon: the library's lighting hook, fed by the light rig (the core is its lamp)
// and by what the hull sends back. Standard materials under the same Three lights match it.
export const LIGHT_GLSL = /* glsl */`
${lightingGLSL(undefined, lightRigGLSL(LAMPS, lightShadowGLSL(SHADOWS, false, SMOOTH_SHADOW)))}
uniform vec3 uCoreLight, uSunLight, uHaze, uTycho, uRings[${RINGS}];
uniform samplerCube uRoom;
uniform float uTime;
const float DIELECTRIC = 0.04;   // what paint, glaze and rust mirror when looked at head-on
float cell(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
// Seams between plates, one size inside another. Each size leaves before it is finer than a pixel.
float seams(vec2 at) {
  float dark = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 wide = fwidth(at), line = smoothstep(wide * 0.5 + 0.03, wide * 1.5 + 0.05, 0.5 - abs(fract(at) - 0.5));
    dark = max(dark, (1.0 - line.x * line.y) * (1.0 - smoothstep(0.08, 0.35, max(wide.x, wide.y))));
    at = at * 9.0 + 0.37;
  }
  return dark;
}
// The rings turn between the lamp and all that stands outside them: the share of the light they let through.
float ringReach(vec3 p) {
  float far_ = length(p), reached = 1.0, outside = smoothstep(${RING_SHADOW.from[0].toFixed(3)}, ${RING_SHADOW.from[1].toFixed(3)}, far_);
  for (int i = 0; i < ${RINGS}; i++) { float off = dot(p, uRings[i]) / (far_ * ${RING_SHADOW.half.toFixed(3)}); reached *= 1.0 - ${RING_SHADOW.shade.toFixed(2)} * outside * exp(-off * off); }
  return reached;
}
// The light a matte face takes: the lamps of the rig and what the hull sends back, and a little of Tycho's beam on what is near it.
vec3 matte(vec3 p, vec3 n, vec3 base) {
  float along = max(dot(p, uTycho), 0.0);
  return shadeAt(base, n, 0.0, 1.0, 0.0, p) + base * uSunLight * exp(-length(p - uTycho * along) * 1.6) * 0.5;
}
vec3 lit(vec3 p, vec3 n, vec3 base) { return matte(p, n, base) * ringReach(p); }
// What a glossy face mirrors: the core, a ball at the origin with its glow round it, and behind it the rest of the Moon
// from the still picture taken at its centre. rough: 0 to 1. n and the way to the eye in the axes of the Moon.
// shaded: whether the lamp's shadow can fall here.
vec3 mirrored(vec3 p, vec3 n, float rough, bool shaded) {
  vec3 ray = reflect(normalize(p - cameraPosition), n);
  float ahead = dot(-p, ray), off = length(p + ray * max(ahead, 0.0)), wide = 0.35 + 5.0 * rough * rough;
  float ball = (1.0 - smoothstep(1.15 - 0.3 * rough, 1.15 + wide, off)) * step(0.0, ahead);
  // The lamp's shadow hides its mirror image too. Block 0 of the atlas is the lamp's, the only one; one tap, as the
  // matte light has taken its own.
  if (shaded && ball > 0.0) ball *= lightShadowRead(0, p, n, 0).r;
  // The picture was taken from the centre: aim at the place on the hull that the ray meets.
  float b = dot(p, ray), reach = sqrt(max(b * b - dot(p, p) + ${(HULL * HULL).toFixed(4)}, 0.0)) - b;
  vec3 room = textureLod(uRoom, p + ray * reach, rough * ${ROOM_MIPS.toFixed(1)}).rgb;
  return uCoreLight * ball / (1.0 + 3.0 * rough * rough) + room * (1.0 - ball);
}
// A finished face. Paint, glaze and rust take the light and mirror a little; bare metal only mirrors, in its own colour.
// base: its colour; metal, rough: 0 to 1. shaded: as for mirrored().
vec3 finished(vec3 p, vec3 n, vec3 base, float metal, float rough, bool shaded) {
  vec3 gloss = mix(vec3(DIELECTRIC), base, metal);
  gloss += (max(vec3(1.0 - rough), gloss) - gloss) * pow(1.0 - max(dot(n, normalize(cameraPosition - p)), 0.0), 5.0);
  return (matte(p, n, base * (1.0 - metal)) + mirrored(p, n, rough, shaded) * gloss) * ringReach(p);
}
vec3 finished(vec3 p, vec3 n, vec3 base, float metal, float rough) { return finished(p, n, base, metal, rough, true); }
vec3 hazed(vec3 color, vec3 p) { return mix(uHaze, color, exp(-distance(p, cameraPosition) * 0.11)); }`;

// rig: a light rig of the lighting library that holds LAMPS lights, SHADOWS of them with a shadow. uCoreLight: what a
// mirror shows of the core. uRoom: the cube picture of the far structure, null while that picture is taken.
// uRings: the axes of the turning rings, [Vector3] x RINGS, live: whoever holds the rings sets them.
export function createSteelLight(rig) {
  if (rig.capacity !== LAMPS) throw new RangeError(`The steel reads ${LAMPS} lamps, the rig holds ${rig.capacity}`);
  if (rig.shadows?.capacity !== SHADOWS || Boolean(rig.shadows.settings.smooth) !== SMOOTH_SHADOW) throw new RangeError(`The steel reads ${SHADOWS} ${SMOOTH_SHADOW ? 'smooth' : 'plain'} shadows, the rig casts ${rig.shadows?.capacity ?? 0}`);
  return {
    ...createLightingUniforms({sunIntensity: 0}), ...rig.lights.uniforms,
    uCoreLight: {value: new Color()}, uSunLight: {value: new Color()}, uHaze: {value: new Color()}, uRoom: {value: null},
    uTycho: {value: CRATERS.tycho.direction}, uTime: {value: 0}, uRings: {value: Array.from({length: RINGS}, () => new Vector3(0, 0, 1))},
  };
}
// Where a corner of a beam stands. A beam thinner than `least` pixels stays that wide; cover: the share of that width
// that is steel.
const BEAM_GLSL = /* glsl */`
attribute vec4 from, to;
uniform float uPixel;
vec3 beamCorner(float least, out vec3 facing, out float cover) {
  vec3 axis = normalize(to.xyz - from.xyz), side = normalize(cross(axis, abs(axis.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  facing = side * position.x + cross(axis, side) * position.y;
  vec3 middle = mix(from.xyz, to.xyz, position.z);
  float wide = max(from.w, least * uPixel * max(-(viewMatrix * vec4(middle, 1.0)).z, 0.0));
  cover = from.w / wide;
  return middle + facing * wide;
}`;
const SHADOW_LEAST = .75;   // half width of the thinnest beam in the lamp's shadow, in its texels: one that the shadow cannot miss
// beams: createBeams(). light: createSteelLight(), shared. pixel: {value}, the size of a pixel at a distance of 1.
// shadowTexel: the same for a texel of the lamp's shadow. The ribs and towers cast it, whole: their lacing is no finer
// there than a chord. The slim girders of the cage are too far from any wall to leave a shadow of that lamp.
export function createBeamMesh(beams, light, pixel, shadowTexel) {
  const geometry = new InstancedBufferGeometry(), corners = [], index = [];
  for (let i = 0; i <= BEAM_SIDES; i++) for (const end of [0, 1]) corners.push(Math.cos(i / BEAM_SIDES * Math.PI * 2), Math.sin(i / BEAM_SIDES * Math.PI * 2), end);
  for (let i = 0; i < BEAM_SIDES; i++) { const v = i * 2; index.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); }
  geometry.setAttribute('position', new Float32BufferAttribute(corners, 3));
  geometry.setIndex(index);
  const column = (size, read) => new InstancedBufferAttribute(new Float32Array(beams.flatMap(read)), size);
  geometry.setAttribute('from', column(4, ({a, radius}) => [a.x, a.y, a.z, radius]));
  geometry.setAttribute('to', column(4, ({b, kind}) => [b.x, b.y, b.z, kind]));
  geometry.instanceCount = beams.length;
  const material = new ShaderMaterial({
    uniforms: {...light, uPixel: pixel}, side: DoubleSide,
    vertexShader: /* glsl */`
      ${BEAM_GLSL}
      varying vec3 vAt, vNormal;
      varying vec2 vPlate;
      varying float vCover, vKind, vSeed;
      void main() {
        vAt = beamCorner(${LEAST_PIXELS.toFixed(2)}, vNormal, vCover);
        // Plates are measured in beam widths, so a thick chord and a thin brace look made by the same hands.
        vPlate = vec2(distance(from.xyz, to.xyz) * position.z / from.w * 0.25, atan(position.y, position.x) * 0.95493);
        vKind = to.w;
        vSeed = from.x * 7.0 + from.y * 13.0 + to.z * 5.0;
        // A beam with no width is hidden: its module is drawn as real steel.
        gl_Position = from.w > 0.0 ? projectionMatrix * viewMatrix * vec4(vAt, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */`
      ${LIGHT_GLSL}
      varying vec3 vAt, vNormal;
      varying vec2 vPlate;
      varying float vCover, vKind, vSeed;
      void main() {
        vec3 base = vKind < 0.5 ? ${linear(PAINT.chord)} : vKind < 2.5 ? ${linear(PAINT.lace)} : ${linear(PAINT.cradle)};
        base *= (1.0 - 0.7 * seams(vPlate)) * (0.85 + 0.3 * cell(vec3(floor(vPlate), vSeed)));
        vec3 color = lit(vAt, normalize(vNormal), base);
        // One small lamp every so many plates of a chord, where nobody can say what it is for.
        vec2 plate = floor(vPlate), at = abs(fract(vPlate) - 0.5);
        float lamp = step(vKind, 0.5) * step(0.86, cell(vec3(plate, vSeed + 3.0))) * (1.0 - smoothstep(0.05, 0.12, max(at.x, at.y)));
        color += lamp * mix(vec3(1.0, 0.55, 0.2), vec3(0.3, 0.8, 1.0), step(0.5, fract(vSeed))) * (0.9 + 0.6 * sin(uTime * 0.7 + vSeed + plate.x));
        gl_FragColor = vec4(mix(uHaze, hazed(color, vAt), vCover), 1.0);
      }`,
  });
  const mesh = new Mesh(geometry, material), from = geometry.getAttribute('from');
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.customDepthMaterial = new ShaderMaterial({
    uniforms: {uPixel: {value: shadowTexel}}, side: DoubleSide,
    vertexShader: /* glsl */`
      ${BEAM_GLSL}
      void main() {
        vec3 facing; float cover;
        vec3 at = beamCorner(${SHADOW_LEAST.toFixed(2)}, facing, cover);
        gl_Position = from.w > 0.0 && to.w < ${(KIND.cradle - .5).toFixed(1)} ? projectionMatrix * viewMatrix * vec4(at, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',   // the atlas has a colour side, which wants an answer
  });
  return {
    mesh,
    show(first, count, on) {
      for (let i = first; i < first + count; i++) from.setW(i, on ? beams[i].radius : 0);
      from.addUpdateRange(first * from.itemSize, count * from.itemSize);
      from.needsUpdate = true;
    },
  };
}
// The armour from inside: a sphere of steel plates that the core lights, with the four holes. Every plate stands a hair
// out of true, so each one mirrors the core in its own way.
export const PLATES = {
  across: [1.6, 3.2], panels: [2, 2],          // large plates over a face of the sphere; panels in a plate
  tilt: [.045, .02], seams: [.012, .007],      // how far a plate and a panel lean; half width of their seams, units
  bevel: .03,                                  // units from a plate's edge that turn away, so that it catches the light
  studs: [{radius: .021, pitch: .1, inset: .05}, {radius: .013, pitch: .075, inset: .032}],   // rivets round a plate and round a panel, units
  // Rolled plate keeps its mill scale: a dark oxide skin, half way between paint and metal. Only the rivet crowns are
  // worn bare: they mirror in their own colour and take no light. Rust is matte.
  scale: [.36, .36, .37], metal: .4, bare: [.56, .57, .58], rust: [.15, .085, .05], rough: [.34, .9],
};
// The plates of the hull, for any wall: riveted, bevelled, rusty. Needs the noise of FINISH_GLSL.
// plate: the place, counted in plates; plateSize: of one, units; plateId: which one; round_: how many go round, where they
// close on themselves, or 0; solid: the place in space, for the rust; pixel: units. lean: how far the face leans along both ways.
export const PLATE_GLSL = /* glsl */`
struct Plated { vec3 steel; vec2 lean; float metal, rough, shade; };
// at: the place on a grid of plates; size: of one plate, units; pixel: units.
vec2 toEdge(vec2 at, vec2 size) { return (0.5 - abs(fract(at) - 0.5)) * size; }
// A seam finer than a pixel grows fainter, never wider.
float seam(vec2 edge, float pixel, float half_) { return (1.0 - smoothstep(half_, half_ + 1.5 * pixel, min(edge.x, edge.y))) * min(1.0, 2.0 * half_ / pixel); }
// The nearest rivet of a row inside the edges: which way it lies in the plate, in rivet radii.
vec2 stud(vec2 at, vec2 size, vec3 row) {
  vec2 in_ = fract(at), many = max(floor(size / row.y), 1.0), along = (fract(in_ * many) - 0.5) * size / many, edge = (0.5 - abs(in_ - 0.5)) * size - row.z, way = sign(0.5 - in_);
  vec2 a = vec2(edge.x * way.x, along.y), b = vec2(along.x, edge.y * way.y);
  return (dot(a, a) < dot(b, b) ? a : b) / row.x;
}
Plated platesAt(vec2 plate, vec2 plateSize, vec3 plateId, float round_, vec3 solid, float pixel) {
  vec2 panel = plate * ${glsl(PLATES.panels)}, panelSize = plateSize / ${glsl(PLATES.panels)};
  panel.x += 0.5 * mod(floor(panel.y), 2.0);
  vec3 panelId = vec3(floor(panel), plateId.z + 4.0);
  if (round_ > 0.0) { plateId.x = mod(plateId.x, round_); panelId.x = mod(panelId.x, round_ * ${PLATES.panels[0].toFixed(1)}); }
  vec2 plateEdge = toEdge(plate, plateSize), panelEdge = toEdge(panel, panelSize), away = sign(fract(plate) - 0.5);
  vec2 lean = (vec2(hash13(plateId), hash13(plateId + 9.0)) - 0.5) * ${(PLATES.tilt[0] * 2).toFixed(3)} + (vec2(hash13(panelId), hash13(panelId + 9.0)) - 0.5) * ${(PLATES.tilt[1] * 2).toFixed(3)};
  lean += away * 0.45 * (1.0 - smoothstep(0.0, max(${PLATES.bevel.toFixed(3)}, pixel), plateEdge)) * (1.0 - smoothstep(0.02, 0.05, pixel));
  float dark = max(seam(plateEdge, pixel, ${PLATES.seams[0].toFixed(4)}), 0.7 * seam(panelEdge, pixel, ${PLATES.seams[1].toFixed(4)})), rivet = 0.0;
  ${PLATES.studs.map(({radius, pitch, inset}, i) => `{
    // Domed heads with a dark ring where they meet the plate, gone once finer than a pixel.
    vec2 at = stud(${i ? 'panel, panelSize' : 'plate, plateSize'}, ${glsl([radius, pitch, inset])});
    float r = length(at), shown = 1.0 - smoothstep(${(radius * .45).toFixed(4)}, ${(radius * 1.1).toFixed(4)}, pixel), soft = pixel / ${radius.toFixed(4)}, head = (1.0 - smoothstep(1.0 - soft, 1.0 + soft, r)) * shown;
    lean += at * head * 0.9;
    rivet = max(rivet, head);
    dark = max(dark, 0.75 * shown * smoothstep(0.8, 1.1, r) * (1.0 - smoothstep(1.1, 1.7, r)));
  }`).join(' ')}
  // Rust and soot in clouds that pass over many plates, with a grain of their own near by.
  float grain = mix(0.5, valueNoise(solid * 70.0), 1.0 - smoothstep(0.004, 0.015, length(fwidth(solid)))), cloud = valueNoise(solid * 2.3) * 0.55 + valueNoise(solid * 9.0) * 0.3 + grain * 0.15, rust = smoothstep(0.5, 0.95, cloud);
  vec3 steel = mix(mix(${glsl(PLATES.scale)} * (0.82 + 0.22 * hash13(plateId + 5.0) + 0.16 * (hash13(panelId + 5.0) - 0.5) + 0.2 * (grain - 0.5)), ${glsl(PLATES.bare)}, rivet), ${glsl(PLATES.rust)}, 0.8 * rust);
  float rough = mix(${PLATES.rough[0].toFixed(2)} + 0.2 * hash13(plateId + 7.0), ${PLATES.rough[1].toFixed(2)}, rust);
  return Plated(steel, lean, mix(${PLATES.metal.toFixed(2)}, 1.0, rivet) * (1.0 - rust), rough, 1.0 - 0.7 * dark);
}`;
// open: {value: vec4} light in Linne, Shackleton, Tsiolkovskiy (y, z, w; Tycho, x, is a real opening now).
// Throws pixels away in that opening: the hull is the farthest thing, so little is drawn behind it in vain.
export function createHull(light) {
  const holes = ['tycho', 'linne', 'shackleton', 'tsiolkovskiy'].map(name => CRATERS[name]);
  const open = {value: new Vector4()};
  const material = new ShaderMaterial({
    side: BackSide,
    uniforms: {...light, uHoles: {value: holes.map(({direction, radius}) => new Vector4(...direction, radius))}, uOpen: open},
    vertexShader: /* glsl */`
      varying vec3 vAt, vViewPosition;
      void main() { vAt = position; vec4 seen = viewMatrix * vec4(position, 1.0); vViewPosition = -seen.xyz; gl_Position = projectionMatrix * seen; }`,
    fragmentShader: /* glsl */`
      ${LIGHT_GLSL}
      uniform vec4 uHoles[4], uOpen;
      varying vec3 vAt, vViewPosition;
      ${FINISH_GLSL}
      ${PLATE_GLSL}
      void main() {
        vec3 up = normalize(vAt), size = abs(up);
        // Plates of uneven length in broken rows, laid by the main direction so that they do not pinch at the poles.
        vec2 face = size.x > size.y && size.x > size.z ? up.yz / size.x : size.y > size.z ? up.zx / size.y : up.xy / size.z;
        vec3 sideA = size.x > size.y && size.x > size.z ? vec3(0.0, 1.0, 0.0) : size.y > size.z ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), sideB = sideA.zxy;
        vec2 plate = face * ${glsl(PLATES.across)};
        float row = floor(plate.y), stretch = 0.7 + 0.6 * cell(vec3(row, 3.0, 1.0)), side = dot(sideA, vec3(1.0, 2.0, 3.0)), pixel = 0.7 * length(fwidth(vAt));
        plate.x = plate.x * stretch + 7.0 * cell(vec3(row, 1.0, 5.0));
        vec2 plateSize = ${HULL.toFixed(4)} / (${glsl(PLATES.across)} * vec2(stretch, 1.0));
        Plated plated = platesAt(plate, plateSize, vec3(floor(plate), side), 0.0, vAt, pixel);
        vec3 n = normalize(-up + sideA * plated.lean.x + sideB * plated.lean.y);
        vec3 color = finished(vAt, n, plated.steel, plated.metal, plated.rough) * plated.shade;
        vec3 glow = vec3(0.0);
        for (int i = 0; i < 4; i++) {
          float off = distance(vAt, uHoles[i].xyz * ${HULL.toFixed(4)}) / uHoles[i].w, wide = fwidth(off);
          float shaft = 1.0 - smoothstep(1.0 - wide, 1.0 + wide, off), rim = exp(-pow((off - 1.12) / 0.07, 2.0));
          // Tycho is a real opening: its shaft stands in it (shaft.js).
          if (i == 0) { if (off < 1.0) discard; color += rim * vec3(0.10, 0.12, 0.16); continue; }
          color *= 1.0 - shaft;
          color += rim * vec3(0.10, 0.12, 0.16);
          // Rings going down the shaft, with a light in each.
          float rings = smoothstep(0.75, 1.0, sin(off * 26.0)) * shaft * 0.35;
          vec3 tone = i == 3 ? vec3(1.0, 0.35, 0.08) : vec3(0.25, 0.7, 1.0);
          glow += tone * (rings * 0.5 + shaft * uOpen[i] * 0.7 * (1.0 - 0.6 * off));
        }
        gl_FragColor = vec4(hazed(color, vAt) + glow, 1.0);
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(HULL, 96, 64), material);
  return {mesh, open: open.value};
}
