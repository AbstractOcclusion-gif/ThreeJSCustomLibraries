// Triplanar texturing and anti-tiling as reusable GLSL, first written for the terrain material (terrain-shader.js
// builds its own functions from here, unchanged). GLSL has no function pointers, so each chunk is written around
// the names the host gives: its sample function `vec4 sample(int layer, vec2 uv, vec2 dx, vec2 dy)`, its anti-tiling
// amount (a uniform or a constant expression) and, for normal detail, its texel decoder
// `vec4 decode(int layer, vec4 texel)` returning a tangent normal (xyz) and roughness (w).
// The texture chunk needs `valueNoise(vec3)` declared before it (NOISE_GLSL in core/lighting.js).

/**
 * `<prefix>Texture` (one planar sample, mixed with a rotated, rescaled second sample to break the tiling when the
 * anti-tiling amount is above zero), `<prefix>Projection` and `<prefix>Triplanar`. A triplanar call takes the
 * projected point p, its screen derivatives, the sign of the projection normal and the axis weights of
 * triplanarAxesGLSL.
 */
export function triplanarGLSL({prefix, sample, antiTiling}) {
  return `vec4 ${prefix}Texture(int layer, vec2 uv, vec2 dx, vec2 dy) {
 vec4 primary = ${sample}(layer, uv, dx, dy);
 if (${antiTiling} <= 0.0) return primary;
 vec4 secondary = ${sample}(layer, uv * .731 + vec2(17.13, 23.71), dx * .731, dy * .731);
 float blend = (.25 + .5 * valueNoise(vec3(uv * .19, 5.7))) * ${antiTiling};
 return mix(primary, secondary, blend);
}

vec4 ${prefix}Projection(int layer, vec2 uv, vec2 dx, vec2 dy, float handedness) {
 vec2 orientation = vec2(handedness, 1.0);
 return ${prefix}Texture(layer, uv * orientation, dx * orientation, dy * orientation);
}

vec4 ${prefix}Triplanar(int layer, vec3 p, vec3 dx, vec3 dy, vec3 signN, vec3 axes) {
 vec4 color = vec4(0.0);
 if (axes.x > 0.0) color += ${prefix}Projection(layer, p.zy, dx.zy, dy.zy, -signN.x) * axes.x;
 if (axes.y > 0.0) color += ${prefix}Texture(layer, p.xz * vec2(1.0, -signN.y), dx.xz * vec2(1.0, -signN.y), dy.xz * vec2(1.0, -signN.y)) * axes.y;
 if (axes.z > 0.0) color += ${prefix}Projection(layer, p.xy, dx.xy, dy.xy, signN.z) * axes.z;
 return color;
}`;
}

/**
 * `<prefix>NormalDetail`: triplanar tangent-space normal map, returned as xyz = offset to add to the normal of the
 * projection space (world for the terrain), w = roughness. Needs the triplanarGLSL chunk of the same prefix and the
 * decoder declared before it.
 */
export function triplanarNormalGLSL({prefix, decode}) {
  return `vec4 ${prefix}NormalDetail(int layer, vec3 p, vec3 dx, vec3 dy, vec3 signN, vec3 axes) {
 vec4 detail = vec4(0.0);
 if (axes.x > 0.0) {
  vec4 n = ${decode}(layer, ${prefix}Projection(layer, p.zy, dx.zy, dy.zy, -signN.x));
  detail += vec4((n.z - 1.0) * signN.x, n.y, -n.x * signN.x, n.w) * axes.x;
 }
 if (axes.y > 0.0) {
  vec2 orientation = vec2(1.0, -signN.y);
  vec4 n = ${decode}(layer, ${prefix}Texture(layer, p.xz * orientation, dx.xz * orientation, dy.xz * orientation));
  detail += vec4(n.x, (n.z - 1.0) * signN.y, -n.y * signN.y, n.w) * axes.y;
 }
 if (axes.z > 0.0) {
  vec4 n = ${decode}(layer, ${prefix}Projection(layer, p.xy, dx.xy, dy.xy, signN.z));
  detail += vec4(n.x * signN.z, n.y, (n.z - 1.0) * signN.z, n.w) * axes.z;
 }
 return detail;
}`;
}

/**
 * Statements (for a function body) that declare `vec3 <axes>` and `vec3 <sign>` from a unit normal `<normal>` of the
 * projection space: blend weights sharpened by the power `<sharpness>`, summing to one, a projection that would add
 * only a few percent dropped.
 */
export function triplanarAxesGLSL({normal, sharpness, axes, sign}) {
  return ` vec3 ${axes} = pow(abs(${normal}), vec3(${sharpness}));
 ${axes} /= max(dot(${axes}, vec3(1.0)), .0001);
 // A projection that would add only a few percent is not sampled: most ground then reads its textures once, not thrice.
 const vec2 axisCut = vec2(.03, .08);
 ${axes} *= smoothstep(vec3(axisCut.x), vec3(axisCut.y), ${axes});
 ${axes} /= dot(${axes}, vec3(1.0));
 vec3 ${sign} = sign(${normal} + vec3(.00001));`;
}
