// Surface finish: detail drawn into a lit Three material (rope strands, worn paint), after its maps and before its
// lights. The code sees Three's own `diffuseColor`, `roughnessFactor`, `metalnessFactor` and `normal` and changes them,
// so lights, shadows, fog and reflections stay the material's. Add it before light slots (core light-slots.js).
// A shader of its own can take the same finish: FINISH_GLSL and the finish's `declarations` before main(), and its `code`
// inside, where vec4 diffuseColor, float roughnessFactor and metalnessFactor, vec3 normal (view space) and the varying
// vViewPosition (minus the view position, in metres) exist.
import {NOISE_GLSL} from './lighting.js';

const MAIN = 'void main() {', NORMALS = '#include <normal_fragment_maps>', BEGIN = '#include <begin_vertex>';
// finishSlope: the way a value rises across the surface, in view space, per metre. finishAlong: its direction alone,
// zero where a face is seen edge on: one broken pixel would spread over the whole frame in a bloom.
const SLOPE_GLSL = /* glsl */`
#ifndef FINISH_SLOPE
#define FINISH_SLOPE
#ifndef FINISH_METRE
#define FINISH_METRE 1.0
#endif
vec3 finishSlope(float value, vec3 n) {
  vec3 dx = -dFdx(vViewPosition) / FINISH_METRE, dy = -dFdy(vViewPosition) / FINISH_METRE, rx = cross(dy, n), ry = cross(n, dx);
  float det = dot(dx, rx);
  return (dFdx(value) * rx + dFdy(value) * ry) * sign(det) / max(abs(det), 1e-9);
}
vec3 finishAlong(vec3 slope) { return slope / max(length(slope), 1e-6); }
#endif`;

export const FINISH_GLSL = NOISE_GLSL + SLOPE_GLSL;

// key: tells this finish from others in the program cache. uniforms: {name: {value}}. vertexDeclarations, vertex (after
// `transformed` is set), declarations, code: GLSL. metre: how long a metre of the finish is in the scene.
export function addSurfaceFinish(material, {key, uniforms = {}, vertexDeclarations = '', vertex = '', declarations = '', code, metre = 1}) {
  if (!material?.isMeshStandardMaterial) throw new TypeError('A surface finish needs a standard material');
  if (!key || !code) throw new TypeError('A surface finish needs a key and its code');
  if (!(metre > 0)) throw new RangeError('A surface finish needs a metre above 0');
  if (metre !== 1) material.defines = {...material.defines, FINISH_METRE: metre.toFixed(6)};
  const compile = material.onBeforeCompile, before = compile.toString();
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    for (const [source, part] of [[shader.vertexShader, BEGIN], [shader.fragmentShader, NORMALS], [shader.fragmentShader, MAIN]]) {
      if (!source.includes(part)) throw Error(`A surface finish does not know this material: ${part} is missing`);
    }
    Object.assign(shader.uniforms, uniforms);
    const noise = shader.fragmentShader.includes('float valueNoise(') ? '' : NOISE_GLSL;
    shader.vertexShader = `${vertexDeclarations}\n${shader.vertexShader.replace(BEGIN, `${BEGIN}\n${vertex}`)}`;
    shader.fragmentShader = shader.fragmentShader
      .replace(MAIN, `${noise}${SLOPE_GLSL}\n${declarations}\n${MAIN}`)
      .replace(NORMALS, `${NORMALS}\n{\n${code}\n}`);
  };
  material.customProgramCacheKey = () => `${before}|finish:${key}`;
  return material;
}
