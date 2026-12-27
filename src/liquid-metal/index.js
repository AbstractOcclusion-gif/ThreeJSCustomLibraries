// A ball of liquid metal: a smooth mirror that swells slowly, carries rings where it is struck and raises spikes under
// a magnet. It mirrors a soft room of its own, and a cube picture of the scene when the host has one.
import {Color, Mesh, ShaderMaterial, SphereGeometry, Vector3, Vector4} from 'three';
import {assertFrameTime} from '../core/validate.js';
import {checkFields} from '../core/fields.js';
import {FRAGMENT, MAX_MAGNETS, MAX_RIPPLES, MAX_TOUCHES, VERTEX} from './surface-glsl.js';

// Heights are shares of the radius, angles are radians on the ball.
export const LIQUID_METAL_FIELDS = Object.freeze({
  swell: {label: 'Swell', min: 0, max: .06, step: .001},
  spin: {label: 'Spin (rad/s)', min: -2, max: 2, step: .01},
  rippleHeight: {label: 'Ring height', min: 0, max: .06, step: .001},
  rippleSpeed: {label: 'Ring speed (rad/s)', min: .1, max: 4, step: .05},
  rippleFade: {label: 'Rings fade (1/s)', min: .1, max: 4, step: .05},
  spikeHeight: {label: 'Spike height', min: 0, max: .3, step: .005},
  spikeCell: {label: 'Spike spacing (rad)', min: .06, max: .4, step: .005},
  spikeReach: {label: 'Magnet reach (rad)', min: .1, max: 1.5, step: .01},
  room: {label: 'Soft room light', min: 0, max: 3, step: .01},
  tint: {label: 'Oil film tint', min: 0, max: 1, step: .01},
  drift: {label: 'Drifting lights', min: 0, max: 3, step: .01},
  mirrorGain: {label: 'Scene reflections', min: 0, max: 3, step: .01},
  mirrorBlur: {label: 'Reflection blur', min: 0, max: 5, step: .1},
  touchGlow: {label: 'Glow where arcs enter', min: 0, max: 4, step: .05},
  touchSize: {label: 'Size of that glow (rad)', min: .05, max: 1, step: .01},
});
export const LIQUID_METAL_DEFAULTS = Object.freeze({
  swell: .016, spin: .12, rippleHeight: .014, rippleSpeed: 1.1, rippleFade: .7, spikeHeight: .11, spikeCell: .15, spikeReach: .75,
  room: 1, tint: 1, drift: .25, mirrorGain: 1, mirrorBlur: .5, touchGlow: .5, touchSize: .24,
});
const DETAIL = [192, 128];        // facets round and from pole to pole: about eight to a spike at the default spacing
const LEAST_FACETS = 8;           // fewer no longer make a ball
const MAGNET_EASE = 4;            // 1/s: the spikes rise and sink this fast after the magnet
const TOUCH_COOLS = 7, TOUCH_COLD = .004;   // 1/s, and the strength below which it is forgotten
const TOUCH_COLOR = 0xd428c8;
const RIPPLE_LIFE = 5;            // fades: a ring this many fades old is forgotten
const DRIFT_COLORS = [0x2f6bff, 0xff7a3c];
const uniformName = key => 'u' + key[0].toUpperCase() + key.slice(1);

// radius: in the units of the scene. detail: [facets round, from pole to pole]: fewer do for a ball that no magnet will
// raise spikes on. Settings: LIQUID_METAL_DEFAULTS. Returns {mesh, look, ripple(direction, strength),
// touch(index, direction, strength), setMagnet(index, direction, strength), setMirror(cubeTexture | null, distance), update(dt), dispose()}.
// look: one {value} per setting, live. Directions are from the centre, in the axes of the mesh.
export function createLiquidMetal({radius = 1, detail = DETAIL, ...overrides} = {}) {
  if (!(radius > 0) || !Number.isFinite(radius)) throw new RangeError('Liquid metal needs a positive radius');
  if (!Array.isArray(detail) || detail.length !== 2 || !detail.every(facets => Number.isInteger(facets) && facets >= LEAST_FACETS)) throw new RangeError(`Liquid metal detail is [facets round, from pole to pole], ${LEAST_FACETS} or more each`);
  checkFields(LIQUID_METAL_FIELDS, overrides, 'liquid metal');
  const settings = {...LIQUID_METAL_DEFAULTS, ...overrides};
  const look = Object.fromEntries(Object.entries(settings).map(([key, value]) => [key, {value}]));
  const ripples = Array.from({length: MAX_RIPPLES}, () => new Vector4(0, 1, 0, 0)), strengths = new Array(MAX_RIPPLES).fill(0);
  const magnets = Array.from({length: MAX_MAGNETS}, () => new Vector4(0, 1, 0, 0)), wanted = new Array(MAX_MAGNETS).fill(0);
  const touches = Array.from({length: MAX_TOUCHES}, () => new Vector4(0, 1, 0, 0));
  const time = {value: 0}, unit = new Vector3();
  const uniforms = {
    ...Object.fromEntries(Object.entries(look).map(([key, uniform]) => [uniformName(key), uniform])),
    uTime: time, uRipples: {value: ripples}, uRippleStrength: {value: strengths}, uMagnets: {value: magnets}, uTouches: {value: touches}, uTouchColor: {value: new Color(TOUCH_COLOR)},
    uCentre: {value: new Vector3()}, uDriftA: {value: new Color(DRIFT_COLORS[0])}, uDriftB: {value: new Color(DRIFT_COLORS[1])},
    uMirror: {value: null}, uMirrorOn: {value: 0}, uMirrorRadius: {value: 1},
  };
  const material = new ShaderMaterial({vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms});
  const mesh = new Mesh(new SphereGeometry(1, ...detail), material);
  mesh.scale.setScalar(radius);
  mesh.onBeforeRender = () => uniforms.uCentre.value.setFromMatrixPosition(mesh.matrixWorld);
  let next = 0;
  return {
    mesh, look,
    ripple(direction, strength = 1) {
      if (!(strength >= 0)) throw new RangeError('A ring needs a strength of 0 or more');
      unit.copy(direction).normalize();
      ripples[next].set(unit.x, unit.y, unit.z, 0);
      strengths[next] = strength;
      next = (next + 1) % MAX_RIPPLES;
    },
    // An arc enters there: it lights up at once and cools unless it is touched again, every frame for an arc that stays.
    touch(index, direction, strength = 1) {
      if (!touches[index]) throw new RangeError(`Liquid metal is touched at 0 to ${MAX_TOUCHES - 1}`);
      if (!(strength >= 0)) throw new RangeError('A touch needs a strength of 0 or more');
      unit.copy(direction).normalize();
      touches[index].set(unit.x, unit.y, unit.z, Math.max(strength, touches[index].w));
    },
    setMagnet(index, direction, strength) {
      if (!magnets[index]) throw new RangeError(`Liquid metal has magnets 0 to ${MAX_MAGNETS - 1}`);
      if (!(strength >= 0 && strength <= 1)) throw new RangeError('A magnet has a strength of 0 to 1');
      unit.copy(direction).normalize();
      magnets[index].set(unit.x, unit.y, unit.z, magnets[index].w);
      wanted[index] = strength;
    },
    // distance: how far from the centre the mirrored things are, in the units of the scene.
    setMirror(texture, distance) {
      if (texture && !(distance > radius)) throw new RangeError('Mirrored things are outside the metal');
      uniforms.uMirror.value = texture;
      uniforms.uMirrorOn.value = texture ? 1 : 0;
      if (texture) uniforms.uMirrorRadius.value = distance;
    },
    update(dt) {
      assertFrameTime(dt, 'Liquid metal');
      time.value += dt;
      const ease = 1 - Math.exp(-MAGNET_EASE * dt);
      for (let i = 0; i < MAX_MAGNETS; i++) magnets[i].w += (wanted[i] - magnets[i].w) * ease;
      for (const touch of touches) if ((touch.w *= Math.exp(-TOUCH_COOLS * dt)) < TOUCH_COLD) touch.w = 0;
      for (let i = 0; i < MAX_RIPPLES; i++) {
        ripples[i].w += dt;
        if (ripples[i].w * look.rippleFade.value > RIPPLE_LIFE) strengths[i] = 0;
      }
    },
    dispose() {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
