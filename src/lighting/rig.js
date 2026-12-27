// Light rig: gives the lighting hook the point and spot lights of a scene. A light stays a Three light (PointLight,
// SpotLight): Three lights its own materials with it, the rig gives the same light, in the same units and with the
// same falloff, to the materials on the hook (core createLighting({lights: rig.lights})), so both paths match.
// The hook holds a fixed number of lights; with more in the rig, the ones that count most at the focus are kept.
// With `shadows`, the lights added with {shadow: true} cast the kit's own shadows (light-shadows.js) on both paths.
// That is the rig's own flag: Three's castShadow is left alone, and such a light should not cast Three's shadow too.
// With {air}, a light lights only a share of the lit air (volumetric.js): 0 (or false) for a fill or bounce light that
// should brighten surfaces without a glow of its own in the air. Every light lights all of it by default.
// With {keep}, a light is never the one left out: the lamp of a room among many small lights. update(focus, most)
// gives the hook fewer lights than it can hold, for a host that sets their number by what the machine can draw.
import * as THREE from 'three';
import {addLightSlot} from '../core/light-slots.js';
import {createLightShadows} from './light-shadows.js';

export const LIGHT_RIG_DEFAULTS = Object.freeze({
  capacity: 8,   // lights the hook reads at once
});
export const LIGHT_RIG_LIMITS = Object.freeze({capacity: [1, 32]});
const NO_CONE = Object.freeze([-2, -1.5]);   // cosines no direction falls outside of: a point light
const MIN_SQUARED_DISTANCE = 1;              // m2: nearer than 1 m, a light counts no more for the choice
const LUMINANCE = Object.freeze([.2126, .7152, .0722]);   // Rec. 709

const SLOT = 'light-shadows';
// `vec3 lightLocal(vec3 n, vec3 worldPosition, float wrap)` for the lighting hook. Falloff and cone are Three's
// (getDistanceAttenuation, getSpotLightInfo). shadowGLSL: the read of the light shadows, when the rig has them.
export const lightRigGLSL = (capacity, shadowGLSL = '') => /* glsl */`
${shadowGLSL}
#define LIGHT_RIG_CAPACITY ${capacity}
uniform int uRigCount;
${shadowGLSL ? 'uniform int uRigCaster[LIGHT_RIG_CAPACITY];       // block of the light in the shadow atlas, or -1' : ''}
uniform vec3 uRigPosition[LIGHT_RIG_CAPACITY];    // world position
uniform vec3 uRigColor[LIGHT_RIG_CAPACITY];       // colour x intensity
uniform vec3 uRigDirection[LIGHT_RIG_CAPACITY];   // from the target of a spot light toward the light
uniform vec4 uRigShape[LIGHT_RIG_CAPACITY];       // cutoff distance (0 = none), decay, cos(cone), cos(inner cone)
uniform float uRigAir[LIGHT_RIG_CAPACITY];        // share of the light in the lit air (volumetric.js): 0 = none, 1 = all
// The light of rig light i at a place, before any shadow: colour x distance falloff x cone. direction: toward the light.
vec3 lightRigAt(int i, vec3 worldPosition, out vec3 direction) {
  vec3 toLight = uRigPosition[i] - worldPosition;
  float lightDistance = length(toLight);
  direction = toLight / max(lightDistance, 0.0001);
  vec4 shape = uRigShape[i];
  float falloff = 1.0 / max(pow(lightDistance, shape.y), 0.01);
  if (shape.x > 0.0) {
    float edge = lightDistance / shape.x;
    float inside = clamp(1.0 - edge * edge * edge * edge, 0.0, 1.0);
    falloff *= inside * inside;
  }
  return uRigColor[i] * (falloff * smoothstep(shape.z, shape.w, dot(direction, uRigDirection[i])));
}
vec3 lightLocal(vec3 n, vec3 worldPosition, float wrap) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < LIGHT_RIG_CAPACITY; i++) {
    if (i >= uRigCount) break;
    vec3 direction;
    vec3 reach = lightRigAt(i, worldPosition, direction) * max((dot(n, direction) + wrap) / (1.0 + wrap), 0.0);
    ${shadowGLSL ? 'if (reach != vec3(0.0) && uRigCaster[i] >= 0) reach *= lightShadowOf(uRigCaster[i], worldPosition, n);' : ''}
    sum += reach;
  }
  return sum;
}`;

// shadows: {renderer, ...LIGHT_SHADOW_DEFAULTS} turns the light shadows on.
// Returns {lights: {glsl, uniforms}, capacity, count, shadows, add(light, {shadow, air, keep}) -> remove, remove(light), has(light), setShadow(light, on), setAir(light, share), airOf(light),
// update(focus?, most?) -> lights given to the hook, renderShadows(scene) -> lights drawn, applyTo(material) -> detach, dispose()}.
export function createLightRig({shadows: shadowOptions, ...overrides} = {}) {
  const settings = {...LIGHT_RIG_DEFAULTS, ...overrides};
  const [min, max] = LIGHT_RIG_LIMITS.capacity, {capacity} = settings;
  if (!Number.isInteger(capacity) || capacity < min || capacity > max) throw new RangeError('Invalid light rig capacity');
  const vectors = () => Array.from({length: capacity}, () => new THREE.Vector3());
  const shadows = shadowOptions ? createLightShadows(shadowOptions) : null;
  const uniforms = {
    uRigCount: {value: 0}, uRigPosition: {value: vectors()}, uRigColor: {value: vectors()}, uRigDirection: {value: vectors()},
    uRigShape: {value: Array.from({length: capacity}, () => new THREE.Vector4())},
    uRigAir: {value: new Array(capacity).fill(1)},
    ...(shadows && {uRigCaster: {value: new Array(capacity).fill(-1)}, ...shadows.uniforms}),
  };
  const shadowed = new Set();   // the lights that cast
  const airs = new Map();       // share of the lit air of the lights that do not light all of it
  const kept = new Set();       // the lights that are never left out
  const casting = [];         // the chosen lights that cast, strongest first
  const lights = [];          // every light of the rig
  const weights = [];         // how much each one counts this frame, by its index in `lights`
  const chosen = [];          // indices of the ones the hook reads this frame, strongest first; at most `capacity`
  const position = new THREE.Vector3(), target = new THREE.Vector3();
  // How much a light counts at the focus: its luminance over the squared distance. Without a focus: its luminance.
  function weight(light, focus) {
    const {r, g, b} = light.color, luminance = (r * LUMINANCE[0] + g * LUMINANCE[1] + b * LUMINANCE[2]) * light.intensity;
    return focus ? luminance / Math.max(light.getWorldPosition(position).distanceToSquared(focus), MIN_SQUARED_DISTANCE) : luminance;
  }
  function write(index, light) {
    light.getWorldPosition(uniforms.uRigPosition.value[index]);
    uniforms.uRigColor.value[index].set(light.color.r, light.color.g, light.color.b).multiplyScalar(light.intensity);
    const spot = light.isSpotLight;
    if (spot) uniforms.uRigDirection.value[index].copy(uniforms.uRigPosition.value[index]).sub(light.target.getWorldPosition(target)).normalize();
    uniforms.uRigShape.value[index].set(light.distance, light.decay,
      spot ? Math.cos(light.angle) : NO_CONE[0], spot ? Math.cos(light.angle * (1 - light.penumbra)) : NO_CONE[1]);
    uniforms.uRigAir.value[index] = airs.get(light) ?? 1;
  }
  const rig = {
    settings, capacity, shadows, lights: {glsl: lightRigGLSL(capacity, shadows?.glsl), uniforms},
    // Lights in the rig (not all may reach the hook: see update).
    get count() { return lights.length; },
    has: light => lights.includes(light),
    // A Three PointLight or SpotLight, wherever it is in the scene. shadow: the light casts (a rig with shadows).
    // air: its share of the lit air, 0 to 1 (false = 0, true = 1). keep: it counts before every other light, whatever
    // the focus. Returns the function that takes it out again.
    add(light, {shadow = false, air = 1, keep = false} = {}) {
      if (!light?.isPointLight && !light?.isSpotLight) throw new TypeError('The light rig takes a Three PointLight or SpotLight');
      if (lights.includes(light)) throw Error('This light is already in the rig');
      lights.push(light);
      if (keep) kept.add(light);
      if (shadow) rig.setShadow(light, true);
      rig.setAir(light, air);
      return () => rig.remove(light);
    },
    remove(light) { const index = lights.indexOf(light); if (index >= 0) lights.splice(index, 1); shadowed.delete(light); airs.delete(light); kept.delete(light); },
    // Makes a light of the rig cast, or not.
    setShadow(light, on) {
      if (!shadows) throw Error('This light rig has no shadows');
      if (!lights.includes(light)) throw Error('This light is not in the rig');
      if (on) shadowed.add(light); else shadowed.delete(light);
      return rig;
    },
    castsShadow: light => shadowed.has(light),
    // Narrows a casting spot light's shadow to a sphere ({center, radius}; null: its whole cone), light-shadows.js focus.
    focusShadow(light, sphere) {
      if (!shadows) throw Error('This light rig has no shadows');
      if (!lights.includes(light)) throw Error('This light is not in the rig');
      shadows.focus(light, sphere);
      return rig;
    },
    // How much of the lit air a light of the rig lights: 0 to 1 (false = 0, true = 1).
    setAir(light, share) {
      if (!lights.includes(light)) throw Error('This light is not in the rig');
      const value = share === true ? 1 : share === false ? 0 : share;
      if (!Number.isFinite(value) || value < 0 || value > 1) throw new RangeError('Light air share must be between 0 and 1');
      if (value === 1) airs.delete(light); else airs.set(light, value);
      return rig;
    },
    airOf: light => (lights.includes(light) ? airs.get(light) ?? 1 : undefined),
    // Once per frame, after the lights moved. focus: a world position (THREE.Vector3, e.g. the camera's) around which
    // the lights are chosen when the rig holds more than the hook reads. Lights that are hidden or dark are left out.
    // most: how many the hook reads this frame, 1 to capacity.
    update(focus, most = capacity) {
      if (focus !== undefined && !focus?.isVector3) throw new TypeError('Light rig focus must be a Vector3');
      if (!Number.isInteger(most) || most < 1 || most > capacity) throw new RangeError(`The light rig gives the hook 1 to ${capacity} lights`);
      chosen.length = 0;
      for (let index = 0; index < lights.length; index++) {
        const light = lights[index];
        if (!light.visible || light.intensity <= 0) continue;
        const counts = weights[index] = kept.has(light) ? Infinity : weight(light, focus);
        // Kept sorted, strongest first; the weakest falls out when the hook is full.
        let at = chosen.length;
        while (at > 0 && weights[chosen[at - 1]] < counts) at--;
        if (at >= most) continue;
        for (let slot = Math.min(chosen.length, most - 1); slot > at; slot--) chosen[slot] = chosen[slot - 1];
        chosen[at] = index;
      }
      for (let slot = 0; slot < chosen.length; slot++) write(slot, lights[chosen[slot]]);
      if (shadows) {
        casting.length = 0;
        for (let slot = 0; slot < chosen.length; slot++) if (shadowed.has(lights[chosen[slot]])) casting.push(lights[chosen[slot]]);
        shadows.assign(casting);
        for (let slot = 0; slot < chosen.length; slot++) uniforms.uRigCaster.value[slot] = shadows.blockOf(lights[chosen[slot]]);
      }
      uniforms.uRigCount.value = chosen.length;
      return chosen.length;
    },
    // Once per frame, after update() and before the scene is drawn: draws the shadows that are due.
    renderShadows(scene) {
      if (!shadows) throw Error('This light rig has no shadows');
      return shadows.render(scene);
    },
    // Gives a lit Three material (standard, physical, lambert, phong...) the shadows of the rig's lights: Three lights
    // the material, the light of each point or spot light that casts is cut by its shadow. Returns the detach function.
    applyTo(material) {
      if (!shadows) throw Error('This light rig has no shadows');
      const cut = light => /* glsl */`
        if (directLight.visible) directLight.color *= lightShadowNear(${light}.position, viewMatrix, vLightWorld, inverseTransformDirection(geometryNormal, viewMatrix));`;
      return addLightSlot(material, {key: SLOT, uniforms: shadows.uniforms, worldPosition: true, declarations: shadows.glsl, point: cut('pointLight'), spot: cut('spotLight')});
    },
    dispose() { lights.length = weights.length = chosen.length = casting.length = 0; shadowed.clear(); airs.clear(); kept.clear(); uniforms.uRigCount.value = 0; shadows?.dispose(); },
  };
  return rig;
}
