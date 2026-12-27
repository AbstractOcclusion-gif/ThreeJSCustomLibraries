// The skin of the metal, as a height over a unit ball in the direction d. Vertices are moved by it and pixels take their
// normal from it, so the outline and the reflections agree.
// The swell, the room and the tint are the Liquid Mercury scene of Bert's ParallaxWallpaper, the spikes its Ferrofluid
// scene, both wrapped from a flat pane onto a ball.
import {NOISE_GLSL} from '../core/lighting.js';

export const MAX_RIPPLES = 8, MAX_MAGNETS = 4, MAX_TOUCHES = 12;

export const SURFACE_GLSL = /* glsl */`
uniform float uTime, uSwell, uSpin, uRippleHeight, uRippleSpeed, uRippleFade, uSpikeHeight, uSpikeCell, uSpikeReach;
uniform vec4 uRipples[${MAX_RIPPLES}];   // where it was struck, and how long ago (s)
uniform float uRippleStrength[${MAX_RIPPLES}];
uniform vec4 uMagnets[${MAX_MAGNETS}];   // direction, and strength 0 to 1
const float RING_WIDTH = 0.16, RING_WAVES = 26.0;                // rad: length of the wave train; waves per rad
const float SPIKE_LEAN = 0.14, SPIKE_LEAN_WAVES = 1.7, SPIKE_SHARPNESS = 2.5;
const vec2 SPIKE_ONSET = vec2(0.08, 0.65);                        // field strength between which the skin breaks into spikes

float metalSwell(vec3 d) {
  float turn = uSpin * uTime, c = cos(turn), s = sin(turn), t = uTime * 0.32;
  vec3 p = vec3(c * d.x - s * d.z, d.y, s * d.x + c * d.z);
  return sin(p.x * 4.0 + p.y * 2.5 + p.z * 1.7 + t) * 0.45 + sin(p.y * 5.5 - p.x * 1.5 + p.z * 3.1 - t * 0.7) * 0.3;
}
// Rings run over the ball along great circles, so they close up again on the far side.
float metalRipples(vec3 d) {
  float sum = 0.0;
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    if (uRippleStrength[i] <= 0.0) continue;
    float behind = acos(clamp(dot(d, uRipples[i].xyz), -1.0, 1.0)) - uRipples[i].w * uRippleSpeed;
    float train = behind / RING_WIDTH;
    sum += uRippleStrength[i] * exp(-train * train - uRipples[i].w * uRippleFade) * cos(behind * RING_WAVES);
  }
  return sum;
}
// Smooth hexagonal instability modes around the point under each magnet, spaced evenly along the ball.
float metalSpikes(vec3 d) {
  float highest = 0.0;
  for (int i = 0; i < ${MAX_MAGNETS}; i++) {
    vec3 towards = uMagnets[i].xyz;
    float facing = dot(d, towards), near = cos(uSpikeReach);
    if (uMagnets[i].w <= 0.0 || facing <= near) continue;
    float drive = uMagnets[i].w * (facing - near) / (1.0 - near), away = acos(min(facing, 1.0));
    vec3 across = normalize(cross(towards, abs(towards.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec2 uv = vec2(dot(d, across), dot(d, cross(across, towards))) * (away > 0.001 ? away / sin(away) : 1.0) / uSpikeCell;
    uv += SPIKE_LEAN * sin(uv.yx * SPIKE_LEAN_WAVES);
    float modes = (cos(6.2831853 * uv.x) + cos(6.2831853 * dot(uv, vec2(0.5, 0.8660254))) + cos(6.2831853 * dot(uv, vec2(-0.5, 0.8660254)))) / 3.0;
    highest = max(highest, smoothstep(SPIKE_ONSET.x, SPIKE_ONSET.y, drive) * drive * pow(clamp((modes + 0.5) / 1.5, 0.0, 1.0), SPIKE_SHARPNESS));
  }
  return highest;
}
float metalHeight(vec3 d) { return uSwell * metalSwell(d) + uRippleHeight * metalRipples(d) + uSpikeHeight * metalSpikes(d); }
`;

export const VERTEX = /* glsl */`
${SURFACE_GLSL}
varying vec3 vUnit, vWorld;
void main() {
  vUnit = normalize(position);
  vec4 world = modelMatrix * vec4(vUnit * (1.0 + metalHeight(vUnit)), 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

export const FRAGMENT = /* glsl */`
${SURFACE_GLSL}
${NOISE_GLSL}
uniform vec4 uTouches[${MAX_TOUCHES}];    // where an arc enters, and how strongly 0 to 1
uniform vec3 uTouchColor;
uniform float uTouchGlow, uTouchSize;
uniform mat4 modelMatrix;
uniform vec3 uCentre, uDriftA, uDriftB;
uniform float uRoom, uTint, uDrift, uMirrorGain, uMirrorRadius, uMirrorBlur, uMirrorOn;
uniform samplerCube uMirror;
varying vec3 vUnit, vWorld;
const float SLOPE_STEP = 0.004;   // rad between the points the slope is measured at
// The room the metal mirrors when nothing else is there: one soft cool light, one warm, both without an edge.
vec3 studio(vec3 r) {
  float strip = exp(-((r.x + 0.38) * 5.0) * ((r.x + 0.38) * 5.0)) * smoothstep(-0.7, 0.2, r.y);
  float soft = exp(-((r.y - 0.55) * 3.0) * ((r.y - 0.55) * 3.0));
  return vec3(0.025, 0.038, 0.055) + vec3(0.75, 0.9, 1.0) * strip + vec3(0.95, 0.65, 0.36) * soft * 0.65;
}
// Two coloured lights drift slowly round it.
vec3 drifts(vec3 r) {
  float a = uTime * 0.13, b = a * 0.63 + 2.4;
  vec3 one = r - vec3(cos(a), 0.35 * sin(a * 1.7), sin(a)), two = r - vec3(cos(b), 0.35 * cos(b * 1.3), sin(b));
  return uDriftA * exp(-dot(one, one) * 3.0) + uDriftB * exp(-dot(two, two) * 3.0);
}
// Where arcs enter: a white-hot foot in a pool of coloured light, uneven as in a plasma ball, with fine veins that jump.
// The rim of the ball lights up beside a pool.
const float HOT = 0.16, RIM_REACH = 1.7, VEIN_CELLS = 19.0, VEIN_RATE = 14.0;   // sizes in pools; cells per radius; jumps a second
vec3 touched(vec3 d, float edge) {
  float pool = 0.0, hot = 0.0, rim = 0.0, size = uTouchSize * uTouchSize;
  for (int i = 0; i < ${MAX_TOUCHES}; i++) {
    if (uTouches[i].w <= 0.0) continue;
    float away = 2.0 * (1.0 - dot(d, uTouches[i].xyz)) / size;
    pool += uTouches[i].w * exp(-away);
    hot += uTouches[i].w * exp(-away / (HOT * HOT));
    rim += uTouches[i].w * exp(-away / (RIM_REACH * RIM_REACH));
  }
  if (rim < 0.004) return vec3(0.0);
  float churn = valueNoise(d * 6.0 + vec3(0.0, uTime * 0.5, uTime * 0.3));
  vec3 bent = d * VEIN_CELLS + 1.6 * vec3(valueNoise(d * 9.0 + 4.0), valueNoise(d * 9.0 + 17.0), valueNoise(d * 9.0 + 31.0)) + floor(uTime * VEIN_RATE) * 0.37;
  float vein = pow(1.0 - abs(2.0 * valueNoise(bent) - 1.0), 30.0) * smoothstep(0.03, 0.9, pool);
  return uTouchGlow * (uTouchColor * (min(pool, 1.6) * smoothstep(0.25, 0.85, churn + 0.3 * pool) + 0.9 * min(rim, 1.0) * edge) + mix(uTouchColor, vec3(1.0), 0.6) * (vein * 2.6 + 5.0 * hot));
}
void main() {
  vec3 d = normalize(vUnit);
  vec3 across = normalize(cross(d, abs(d.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), along = cross(d, across);
  float h = metalHeight(d);
  float slopeX = (metalHeight(normalize(d + across * SLOPE_STEP)) - h) / SLOPE_STEP, slopeY = (metalHeight(normalize(d + along * SLOPE_STEP)) - h) / SLOPE_STEP;
  vec3 n = normalize(mat3(modelMatrix) * (d * (1.0 + h) - across * slopeX - along * slopeY));
  vec3 view = normalize(cameraPosition - vWorld), r = reflect(-view, n);
  float edge = pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 5.0);
  vec3 tint = mix(vec3(1.0), 0.78 + 0.22 * cos(vec3(0.0, 2.1, 4.2) + h * 24.0 + edge * 5.0), uTint);
  // The wallpaper mixes its colours as they are shown; here light adds up in linear.
  vec3 light = pow(studio(r) + vec3(0.08, 0.12, 0.16) * edge, vec3(2.2)) * uRoom + drifts(r) * uDrift;
  if (uMirrorOn > 0.0) {
    // The picture was taken from the centre. Aim at what the ray meets at the distance of the things around the ball.
    vec3 from = vWorld - uCentre;
    float b = dot(from, r), reach = sqrt(max(b * b - dot(from, from) + uMirrorRadius * uMirrorRadius, 0.0)) - b;
    light += textureLod(uMirror, from + r * reach, uMirrorBlur).rgb * uMirrorGain;
  }
  gl_FragColor = vec4(light * tint + touched(d, pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 2.5)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
