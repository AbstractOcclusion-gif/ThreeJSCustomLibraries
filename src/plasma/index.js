// Plasma held by the magnetic field of a ball: glowing threads that follow the field lines from pole to pole, an aurora
// round each pole and a halo. The threads are those of the plasma sphere in Bert's ParallaxWallpaper: thin and bright
// where a noise crosses its middle. Here the noise is read by field line, which stretches them into loops.
import {AdditiveBlending, BackSide, Color, FrontSide, Mesh, ShaderMaterial, SphereGeometry, Vector3} from 'three';
import {assertFrameTime} from '../core/validate.js';
import {checkFields} from '../core/fields.js';
import {createNoiseVolume} from '../core/volume-noise.js';
export {createPlasmaArcs, PLASMA_ARC_FIELDS, PLASMA_ARC_DEFAULTS} from './arcs.js';
export {createPlasmaSparks, PLASMA_SPARK_FIELDS, PLASMA_SPARK_DEFAULTS} from './sparks.js';
export {createPlasmaCurrent, PLASMA_CURRENT_FIELDS, PLASMA_CURRENT_DEFAULTS, PLASMA_CURRENT_LINE} from './current.js';

// Lengths are shares of the radius of the ball.
export const PLASMA_FIELDS = Object.freeze({
  brightness: {label: 'Brightness', min: 0, max: 4, step: .01},
  veil: {label: 'Share of it seen over the ball', min: 0, max: 1, step: .01},
  height: {label: 'Height above the ball', min: .02, max: .6, step: .01},
  threads: {label: 'Threads across', min: .3, max: 5, step: .05},
  sharpness: {label: 'Thread sharpness', min: 2, max: 40, step: .5},
  crawl: {label: 'Crawl', min: 0, max: 1, step: .01},
  spin: {label: 'Spin (rad/s)', min: -2, max: 2, step: .01},
  shear: {label: 'Trailing with height', min: -4, max: 4, step: .05},
  glow: {label: 'Haze', min: 0, max: 3, step: .01},
  aurora: {label: 'Aurora', min: 0, max: 4, step: .01},
  oval: {label: 'Aurora distance from the pole', min: .1, max: .8, step: .01},
});
export const PLASMA_DEFAULTS = Object.freeze({
  brightness: .8, veil: .3, height: .11, threads: 2.4, sharpness: 22, crawl: .05, spin: .35, shear: -1.2, glow: .55, aurora: .8, oval: .36,
});
const OUTER = 1.6;                // the glow ends here, in radii
const STEPS = Object.freeze({min: 4, max: 32, start: 14});
const COLORS = {body: 0x7a3cff, threads: 0x45c8ff};
const CHARGE_DECAY = 2.5;         // 1/s: how fast a flash dies down
const uniformName = key => 'u' + key[0].toUpperCase() + key.slice(1);

const VERTEX = /* glsl */`
varying vec3 vLocal;
void main() { vLocal = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// In radii, with the ball at the origin and its magnetic axis along y.
const FRAGMENT = /* glsl */`
precision highp sampler3D;
uniform sampler3D uNoise;
uniform vec3 uEye, uBody, uLines;
uniform float uTime, uCharge, uPower, uBrightness, uVeil, uHeight, uThreads, uSharpness, uCrawl, uSpin, uShear, uGlow, uAurora, uOval;
varying vec3 vLocal;
const float OUTER = ${OUTER.toFixed(2)}, AURORA_WIDTH = 0.07, AURORA_HEIGHT = 1.6;
const float LEAN = 0.05;   // how much a thread changes along its line, so the two hemispheres differ
void main() {
  vec3 dir = normalize(vLocal - uEye);
  float b = dot(uEye, dir), c = dot(uEye, uEye), wide = b * b - c + OUTER * OUTER, ball = b * b - c + 1.0;
  if (wide <= 0.0) discard;
  float from = max(-b - sqrt(wide), 0.0), to = -b + sqrt(wide);
  bool over = ball > 0.0 && -b - sqrt(ball) > 0.0;
  if (over) to = -b - sqrt(ball);
  float stride = (to - from) / float(STEPS), brightest = 0.0, haze = 0.0;
  // Interleaved gradient noise hides the steps. Half a step of it: a whole one shows as grain close by.
  float at = from + stride * (0.25 + 0.5 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))));
  for (int i = 0; i < STEPS; i++, at += stride) {
    vec3 p = uEye + dir * at;
    float r = length(p), flat_ = length(p.xz);
    // A dipole's line keeps sin^2(colatitude) / r: this is where it leaves the ball, as a distance from the axis.
    float foot = flat_ / (r * sqrt(r)), turn = uSpin * uTime + uShear * (r - 1.0);
    vec2 line = p.xz / max(flat_, 0.0001) * foot;
    line = vec2(cos(turn) * line.x - sin(turn) * line.y, sin(turn) * line.x + cos(turn) * line.y);
    float n = texture(uNoise, vec3(line * uThreads, uTime * uCrawl + p.y * LEAN)).r;
    float edge = 1.0 - smoothstep(OUTER * 0.8, OUTER, r), up = max(r - 1.0, 0.0) / uHeight, off = (foot - uOval) / AURORA_WIDTH;
    float thread = pow(1.0 - abs(n - 0.5) * 2.0, uSharpness), curtain = uAurora * exp(-off * off - up / AURORA_HEIGHT);
    brightest = max(brightest, edge * thread * (exp(-up) + curtain));
    haze += edge * (exp(-up * 1.5) * uGlow + curtain * n * 1.5) * stride;
  }
  vec3 color = mix(uLines, vec3(1.0), min(brightest * 0.7, 1.0)) * brightest * 1.4 + mix(uBody, uLines, 0.25) * haze;
  gl_FragColor = vec4(color * uBrightness * uPower * (over ? uVeil : 1.0) * (1.0 + 1.2 * uCharge), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// radius: of the solid ball the plasma surrounds. Settings: PLASMA_DEFAULTS. Returns {mesh, look, colors, setSteps(count),
// flash(strength), setPower(share), update(dt, camera), dispose()}. look: one {value} per setting, live. Turn the mesh to tilt the axis.
export function createPlasma({radius = 1, ...overrides} = {}) {
  if (!(radius > 0) || !Number.isFinite(radius)) throw new RangeError('Plasma needs a positive radius');
  checkFields(PLASMA_FIELDS, overrides, 'plasma');
  const look = Object.fromEntries(Object.entries({...PLASMA_DEFAULTS, ...overrides}).map(([key, value]) => [key, {value}]));
  const noise = createNoiseVolume();
  const colors = {body: new Color(COLORS.body), lines: new Color(COLORS.threads)};
  const uniforms = {
    ...Object.fromEntries(Object.entries(look).map(([key, uniform]) => [uniformName(key), uniform])),
    uNoise: {value: noise}, uEye: {value: new Vector3()}, uTime: {value: 0}, uCharge: {value: 0}, uPower: {value: 1},
    uBody: {value: colors.body}, uLines: {value: colors.lines},
  };
  const material = new ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, defines: {STEPS: STEPS.start},
    transparent: true, blending: AdditiveBlending, depthWrite: false,
  });
  const mesh = new Mesh(new SphereGeometry(OUTER, 48, 32), material);
  mesh.scale.setScalar(radius);
  return {
    mesh, look, colors,
    setSteps(count) {
      if (!Number.isInteger(count) || count < STEPS.min || count > STEPS.max) throw new RangeError(`Plasma takes ${STEPS.min} to ${STEPS.max} steps`);
      if (material.defines.STEPS === count) return;
      material.defines.STEPS = count;
      material.needsUpdate = true;
    },
    // How much of its light the plasma gives, for a host that feeds it. The look stays as it was set.
    setPower(share) {
      if (!(share >= 0) || !Number.isFinite(share)) throw new RangeError('Plasma power is 0 or more');
      uniforms.uPower.value = share;
    },
    flash(strength = 1) { uniforms.uCharge.value = Math.max(uniforms.uCharge.value, strength); },
    update(dt, camera) {
      assertFrameTime(dt, 'Plasma');
      uniforms.uTime.value += dt;
      uniforms.uCharge.value *= Math.exp(-CHARGE_DECAY * dt);
      mesh.updateWorldMatrix(true, false);
      const eye = mesh.worldToLocal(uniforms.uEye.value.setFromMatrixPosition(camera.matrixWorld));
      // From inside the glow only its far side is in front of the camera, and the ball no longer decides what hides it.
      const inside = eye.length() < OUTER * 1.02;
      material.side = inside ? BackSide : FrontSide;
      material.depthTest = !inside;
    },
    dispose() {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      material.dispose();
      noise.dispose();
    },
  };
}
