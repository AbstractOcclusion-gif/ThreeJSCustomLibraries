// Painted steel that has stood outside: uneven paint, bright worn edges, rust at the joints and rivets that runs down
// with the rain. For the geometry of createTrussGeometry (its uv, edge, rest and color attributes).
import * as T from 'three';
import {addSurfaceFinish} from '../../core/surface-finish.js';
import {checkFields} from '../../core/fields.js';

export const STEEL_FINISH_FIELDS = Object.freeze({
  rust: Object.freeze({label: 'Rust', min: 0, max: 1, step: 0.01, value: 0.35}),
  wear: Object.freeze({label: 'Worn edges', min: 0, max: 1, step: 0.01, value: 0.5}),
  dirt: Object.freeze({label: 'Dirt', min: 0, max: 1, step: 0.01, value: 0.45}),
});
const PAINT = 0x66706c, RUST = [0x3a1d10, 0x7a4022], BARE = 0xb9bdc2;     // rust: old and dark, fresh and orange

// material: a standard material; its colour is replaced by the paint. Returns the settings: {rust, wear, dirt, paint}, each {value}.
// metre: how long a metre of the truss is in the scene.
export function applySteelFinish(material, {metre, ...options} = {}) {
  const finish = steelFinish(options);
  addSurfaceFinish(material, {...finish, metre});
  return finish.look;
}
// The finish itself, for addSurfaceFinish or a shader of its own; `look` holds the settings.
export function steelFinish({paint = PAINT, ...levels} = {}) {
  const values = Object.fromEntries(Object.entries(STEEL_FINISH_FIELDS).map(([name, {value}]) => [name, value]));
  checkFields(STEEL_FINISH_FIELDS, Object.assign(values, levels), 'Steel finish');
  const look = {...Object.fromEntries(Object.entries(values).map(([name, value]) => [name, {value}])), paint: {value: new T.Color(paint)}};
  return {
    look, key: 'steel',
    uniforms: {
      uSteelRust: look.rust, uSteelWear: look.wear, uSteelDirt: look.dirt, uSteelPaint: look.paint, uSteelBare: {value: new T.Color(BARE)},
      uSteelOld: {value: new T.Color(RUST[0])}, uSteelFresh: {value: new T.Color(RUST[1])},
    },
    vertexDeclarations: '#ifndef USE_COLOR\nattribute vec3 color;\n#endif\nattribute vec3 rest; attribute vec2 edge; varying vec3 vSteelAt; varying vec2 vSteelEdge, vSteelUv; varying float vSteelTone;',
    vertex: 'vSteelAt = rest; vSteelEdge = edge; vSteelUv = uv; vSteelTone = color.r;',
    declarations: /* glsl */`
varying vec3 vSteelAt;
varying vec2 vSteelEdge, vSteelUv;
varying float vSteelTone;
uniform float uSteelRust, uSteelWear, uSteelDirt;
uniform vec3 uSteelPaint, uSteelBare, uSteelOld, uSteelFresh;`,
    code: /* glsl */`
  vec3 at = vSteelAt;
  // Noise finer than two pixels is left out.
  float pixel = length(fwidth(at)), fine = 1.0 - smoothstep(0.012, 0.05, pixel), middle = 1.0 - smoothstep(0.1, 0.4, pixel);
  float broad = valueNoise(at * 0.55), patchy = mix(0.5, valueNoise(at * 3.1 + 7.0), middle), grain = mix(0.5, valueNoise(at * 38.0), fine);
  // Rolled edges: turned a little outward, so that they catch the light.
  float toEdge = vSteelEdge.y - abs(vSteelEdge.x), bevel = max(0.012, pixel * 0.9), corner = 1.0 - smoothstep(0.0, bevel, toEdge);
  if (corner > 0.0) normal = normalize(normal + finishAlong(finishSlope(vSteelEdge.x, normal)) * sign(vSteelEdge.x) * corner * 0.75);
  // Plates and rivets hold water, so they rust first; streaks run down from there.
  float joint = step(0.99, vSteelTone) * step(1.05, vSteelTone), rivet = 1.0 - smoothstep(0.7, 0.72, vSteelTone);
  float streak = mix(0.5, valueNoise(vec3(at.x * 7.0, at.y * 0.55, at.z * 7.0)), middle);
  float damp = broad * 0.45 + patchy * 0.35 + grain * 0.2 + 0.10 * joint + 0.16 * rivet + 0.22 * (streak - 0.5) + 0.10 * corner;
  float limit = mix(1.05, 0.42, uSteelRust), rust = smoothstep(limit, limit + 0.13, damp), stain = smoothstep(limit - 0.16, limit + 0.08, damp) * (1.0 - rust);
  float worn = corner * smoothstep(0.75 - 0.6 * uSteelWear, 1.0, 0.5 * patchy + 0.5 * grain + 0.45 * uSteelWear) * uSteelWear * (1.0 - rust);
  vec3 paint = uSteelPaint * (0.82 + 0.26 * broad + 0.10 * (patchy - 0.5) + 0.08 * (grain - 0.5));
  float soot = uSteelDirt * smoothstep(0.35, 0.9, 0.6 * streak + 0.4 * patchy);
  vec3 steel = mix(paint, paint * vec3(0.46, 0.43, 0.39), soot);
  steel = mix(steel, steel * 0.55 + uSteelFresh * 0.3, 0.75 * stain);
  steel = mix(steel, mix(uSteelOld, uSteelFresh, grain * 0.65 + patchy * 0.2), rust);
  steel = mix(steel, uSteelBare, worn);
  diffuseColor.rgb = steel * mix(1.0, vSteelTone, 0.35);
  roughnessFactor = mix(mix(0.42 + 0.16 * patchy, 0.72, soot), 0.95, rust);
  roughnessFactor = mix(roughnessFactor, 0.32, worn);
  metalnessFactor = mix(0.05, 0.9, worn);
  // Rust is pitted, paint is not quite flat.
  vec3 relief = finishSlope(grain, normal) * (0.0016 + 0.007 * rust) * fine + finishSlope(patchy, normal) * 0.006 * middle;
  normal = normalize(normal - relief);`,
  };
}
