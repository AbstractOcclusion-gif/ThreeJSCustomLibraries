// Radial sunlight gather shared with hosts that run it at lower resolution.
export function sunRayShader({steps = 36, falloff = .955, sample = 'underClouds(texture2D(sceneColor, uv).rgb, uv)'} = {}) {
  return `
   vec3 sunRays() {
    const int RAY_STEPS = ${steps};
    const float reach = .85;          // share of the way to the sun each pixel gathers light from
    const float falloff = ${falloff};       // weight kept per step away from the pixel
    const float glareLimit = 10.0;    // brightest glare counted, so the bare disc does not swamp the rays
    vec2 stride = (sunScreen.xy - viewUV) * (reach / float(RAY_STEPS));
    float jitter = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715))));
    vec2 uv = viewUV + stride * jitter;
    vec3 light = vec3(0.0);
    float weight = 1.0, total = 0.0;
    for (int i = 0; i < RAY_STEPS; i++) {
     uv += stride;
     // Beyond the screen edge there is nothing to read: no light comes from there.
     if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) break;
     vec3 seen = ${sample};   // cloud in front dims the glare
     float sky = step(1.0, texture2D(sceneDepth, uv).r);
     float glare = clamp(max(seen.r, max(seen.g, seen.b)) - rayGlare, 0.0, glareLimit) * sky;
     light += seen / max(max(seen.r, max(seen.g, seen.b)), .001) * glare * weight;
     total += weight;
     weight *= falloff;
    }
    return light / max(total, 1.0);
   }
`;
}
