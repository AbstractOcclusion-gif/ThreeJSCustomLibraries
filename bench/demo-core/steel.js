// The metal of the Moon: thousands of beams in one draw, and the inner face of the hull with its crater holes.
import {BackSide, Color, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Float32BufferAttribute, Mesh, ShaderMaterial, SphereGeometry, Vector3, Vector4} from 'three';
import {FINISH_GLSL} from '../../src/core/surface-finish.js';
import {CRATERS, HULL} from './layout.js';

const BEAM_SIDES = 4;
const LEAST_PIXELS = .75;   // half width of the thinnest line drawn: a thinner beam stays that wide and grows fainter
export const LIGHT_GLSL = /* glsl */`
uniform vec3 uCoreLight, uSunLight, uHaze, uFaint, uTycho;
uniform float uTime;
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
// Light from the core at the origin, a little of Tycho's beam on what is near it, and the thin glow of the void.
vec3 lit(vec3 p, vec3 n, vec3 base) {
  float r = length(p), facing = dot(n, -p / r);
  vec3 light = uFaint * (0.65 + 0.35 * n.y) + uCoreLight * (max(facing, 0.0) * 0.85 + 0.15) * 9.0 / (4.0 + r * r);
  float along = max(dot(p, uTycho), 0.0);
  light += uSunLight * exp(-length(p - uTycho * along) * 1.6) * 0.5;
  return base * light;
}
// What a glossy face mirrors of the only bright things here: the core, a ball at the origin with its glow round it, and
// Tycho's shaft. rough: 0 to 1. n and the way to the eye in the axes of the Moon.
vec3 mirrored(vec3 p, vec3 n, float rough) {
  vec3 ray = reflect(normalize(p - cameraPosition), n);
  float ahead = dot(-p, ray), off = length(p + ray * max(ahead, 0.0)), wide = 0.35 + 5.0 * rough * rough;
  float ball = (1.0 - smoothstep(1.15 - 0.3 * rough, 1.15 + wide, off)) * step(0.0, ahead) / (1.0 + 3.0 * rough * rough);
  vec3 side = cross(ray, uTycho);
  float shaft = exp(-abs(dot(p, side)) / max(length(side), 0.05) / (0.15 + rough)) * step(0.0, dot(p + ray, uTycho));
  return uCoreLight * ball * 1.6 + uSunLight * shaft * 0.2 / (1.0 + 4.0 * rough) + uFaint * 0.35;
}
vec3 hazed(vec3 color, vec3 p) { return mix(uHaze, color, exp(-distance(p, cameraPosition) * 0.11)); }`;

export function createSteelLight() {
  return {
    uCoreLight: {value: new Color()}, uSunLight: {value: new Color()}, uHaze: {value: new Color()}, uFaint: {value: new Color(0x2c3038)},
    uTycho: {value: CRATERS.tycho.direction}, uTime: {value: 0},
  };
}
// beams: createBeams(). light: createSteelLight(), shared. pixel: {value}, the size of a pixel at a distance of 1.
export function createBeamMesh(beams, light, pixel) {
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
      attribute vec4 from, to;
      uniform float uPixel;
      varying vec3 vAt, vNormal;
      varying vec2 vPlate;
      varying float vCover, vKind, vSeed;
      void main() {
        vec3 axis = normalize(to.xyz - from.xyz), side = normalize(cross(axis, abs(axis.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
        vNormal = side * position.x + cross(axis, side) * position.y;
        vec3 middle = mix(from.xyz, to.xyz, position.z);
        float least = ${LEAST_PIXELS.toFixed(2)} * uPixel * max(-(viewMatrix * vec4(middle, 1.0)).z, 0.0), wide = max(from.w, least);
        vCover = from.w / wide;
        vAt = middle + vNormal * wide;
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
        vec3 base = vKind < 0.5 ? vec3(0.56, 0.55, 0.55) : vKind < 1.5 ? vec3(0.34, 0.36, 0.40) : vKind < 2.5 ? vec3(0.42, 0.38, 0.35) : vec3(0.55, 0.50, 0.46);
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
  return {
    mesh,
    // Only the first so many beams.
    limit(count) { geometry.instanceCount = count; },
    show(first, count, on) {
      for (let i = first; i < first + count; i++) from.setW(i, on ? beams[i].radius : 0);
      from.addUpdateRange(first * from.itemSize, count * from.itemSize);
      from.needsUpdate = true;
    },
  };
}
// The armour from inside: a sphere of steel plates that the core lights, with the four holes. Every plate stands a hair
// out of true, so each one mirrors the core in its own way.
const PLATES = {
  across: [1.6, 3.2], panels: [2, 2],          // large plates over a face of the sphere; panels in a plate
  tilt: [.045, .02], seams: [.012, .007],      // how far a plate and a panel lean; half width of their seams, units
  bevel: .03,                                  // units from a plate's edge that turn away, so that it catches the light
  studs: [{radius: .021, pitch: .1, inset: .05}, {radius: .013, pitch: .075, inset: .032}],   // rivets round a plate and round a panel, units
  steel: [.23, .225, .22], rust: [.15, .085, .05], rough: [.34, .62],
  shade: .5, shadow: .085,                     // the shadow a ring throws, and its half width: the core is a wide lamp, so it is soft
};
const glsl = values => `vec${values.length}(${values.map(v => v.toFixed(4)).join(', ')})`;
// rings: the axes of the turning rings, [Vector3], live. open: {value: vec4} light in Tycho, Linne, Shackleton, Tsiolkovskiy.
export function createHull(light, rings) {
  const holes = ['tycho', 'linne', 'shackleton', 'tsiolkovskiy'].map(name => CRATERS[name]);
  const open = {value: new Vector4()};
  const material = new ShaderMaterial({
    side: BackSide,
    uniforms: {...light, uHoles: {value: holes.map(({direction, radius}) => new Vector4(...direction, radius))}, uOpen: open, uRings: {value: rings}},
    vertexShader: /* glsl */`
      varying vec3 vAt, vViewPosition;
      void main() { vAt = position; vec4 seen = viewMatrix * vec4(position, 1.0); vViewPosition = -seen.xyz; gl_Position = projectionMatrix * seen; }`,
    fragmentShader: /* glsl */`
      ${LIGHT_GLSL}
      uniform vec4 uHoles[4], uOpen;
      uniform vec3 uRings[${rings.length}];
      varying vec3 vAt, vViewPosition;
      ${FINISH_GLSL}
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
      void main() {
        vec3 up = normalize(vAt), size = abs(up);
        // Plates of uneven length in broken rows, laid by the main direction so that they do not pinch at the poles.
        vec2 face = size.x > size.y && size.x > size.z ? up.yz / size.x : size.y > size.z ? up.zx / size.y : up.xy / size.z;
        vec3 sideA = size.x > size.y && size.x > size.z ? vec3(0.0, 1.0, 0.0) : size.y > size.z ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), sideB = sideA.zxy;
        vec2 plate = face * ${glsl(PLATES.across)};
        float row = floor(plate.y), stretch = 0.7 + 0.6 * cell(vec3(row, 3.0, 1.0)), side = dot(sideA, vec3(1.0, 2.0, 3.0)), pixel = 0.7 * length(fwidth(vAt));
        plate.x = plate.x * stretch + 7.0 * cell(vec3(row, 1.0, 5.0));
        vec2 plateSize = ${HULL.toFixed(4)} / (${glsl(PLATES.across)} * vec2(stretch, 1.0)), panel = plate * ${glsl(PLATES.panels)}, panelSize = plateSize / ${glsl(PLATES.panels)};
        panel.x += 0.5 * mod(floor(panel.y), 2.0);
        vec3 plateId = vec3(floor(plate), side), panelId = vec3(floor(panel), side + 4.0);
        vec2 plateEdge = toEdge(plate, plateSize), panelEdge = toEdge(panel, panelSize), away = sign(fract(plate) - 0.5);
        vec2 lean = (vec2(cell(plateId), cell(plateId + 9.0)) - 0.5) * ${(PLATES.tilt[0] * 2).toFixed(3)} + (vec2(cell(panelId), cell(panelId + 9.0)) - 0.5) * ${(PLATES.tilt[1] * 2).toFixed(3)};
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
        vec3 n = normalize(-up + sideA * lean.x + sideB * lean.y);
        // Rust and soot in clouds that pass over many plates, with a grain of their own near by.
        float grain = mix(0.5, valueNoise(vAt * 70.0), 1.0 - smoothstep(0.004, 0.015, length(fwidth(vAt)))), cloud = valueNoise(vAt * 2.3) * 0.55 + valueNoise(vAt * 9.0) * 0.3 + grain * 0.15, rust = smoothstep(0.5, 0.95, cloud);
        vec3 steel = mix(${glsl(PLATES.steel)} * (0.82 + 0.22 * cell(plateId + 5.0) + 0.16 * (cell(panelId + 5.0) - 0.5) + 0.2 * (grain - 0.5)), ${glsl(PLATES.rust)}, 0.8 * rust) * (1.0 + 0.5 * rivet);
        float rough = mix(${PLATES.rough[0].toFixed(2)} + 0.2 * cell(plateId + 7.0), ${PLATES.rough[1].toFixed(2)}, rust);
        // The rings turn between the lamp and the wall.
        float reached = 1.0;
        for (int i = 0; i < ${rings.length}; i++) { float off = dot(up, uRings[i]) / ${PLATES.shadow.toFixed(3)}; reached *= 1.0 - ${PLATES.shade.toFixed(2)} * exp(-off * off); }
        vec3 color = (lit(vAt, n, steel) + mirrored(vAt, n, rough) * mix(steel * 1.6, vec3(0.03), rust)) * (1.0 - 0.7 * dark) * reached;
        vec3 glow = vec3(0.0);
        for (int i = 0; i < 4; i++) {
          float off = distance(vAt, uHoles[i].xyz * ${HULL.toFixed(4)}) / uHoles[i].w, wide = fwidth(off);
          float shaft = 1.0 - smoothstep(1.0 - wide, 1.0 + wide, off), rim = exp(-pow((off - 1.12) / 0.07, 2.0));
          color *= 1.0 - shaft;
          color += rim * vec3(0.10, 0.12, 0.16);
          // Rings going down the shaft, with a light in each.
          float rings = smoothstep(0.75, 1.0, sin(off * 26.0)) * shaft * 0.35;
          vec3 tone = i == 0 ? vec3(1.0, 0.94, 0.82) : i == 3 ? vec3(1.0, 0.35, 0.08) : vec3(0.25, 0.7, 1.0);
          glow += tone * (rings * (i == 0 ? uOpen.x : 0.5) + shaft * uOpen[i] * (i == 0 ? 6.0 : 0.7) * (1.0 - 0.6 * off));
        }
        gl_FragColor = vec4(hazed(color, vAt) + glow, 1.0);
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(HULL, 96, 64), material);
  return {mesh, open: open.value};
}
