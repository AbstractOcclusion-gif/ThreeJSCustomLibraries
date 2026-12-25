import {daylightShare, flightEye} from './weather/daylight.js';
import {periphery} from './aviation/periphery.js';
import {DepthTexture, FloatType, HalfFloatType, MathUtils, WebGLRenderTarget} from 'three';
import {LOOKS, ORIGINAL, TONE_MAPS} from '../demo-flyby/looks.js';
import {RADIUS} from './navigation.js';
import {AIR_TWEAKS} from './weather/sun-columns.js';
import {GRID_SUN} from './weather/transmission.js';

const {lerp, smoothstep} = MathUtils;
// The colours of the planet before it had a post pass, with Flyby's bloom and rays.
export const EARTH = Object.freeze({
  ...ORIGINAL,
  toneMap: 'None',
  exposure: 1,
  contrast: 1.03,
  saturation: 1.055,
});
export const EARTH_LOOKS = {...LOOKS, 'Earth E29': EARTH};
const NEUTRAL = {uMode: 0, uExposure: 1, uContrast: 1, uSaturation: 1, uVignette: 0};
// Lamps glow at night. From higher up the daylit half of the globe is in view too.
const LAMPS_KM = [8, 30];
// Earth's sky already glows around the sun, where Flyby's painted dome does not.
const RAY_BALANCE = 0.3;
// The shafts in the air fade as the sun sinks below what their light grid can hold.
// The rays gathered on screen carry the low sun instead.
export const rayBalance = (mu, lowSun) =>
  lerp(lowSun, RAY_BALANCE, smoothstep(mu, GRID_SUN.gone, GRID_SUN.full));

// Flyby 17's post pass over the planet: linear HDR in, bloom, sun rays and grade out.
// Collioure and the planet share the pass, its settings and its small buffer.
export function createEarthPost(renderer, u, pass, light = AIR_TWEAKS) {
  const eye = flightEye(renderer);
  const target = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    depthTexture: new DepthTexture(1, 1, FloatType),
  });
  const grade = (values) => {
    for (const key in values) u[key].value = values[key];
  };
  // Context loss and final teardown share this order. The wrapper and
  // depth attachment stay addressable for a later context restoration.
  function release() {
    eye.dispose();
    target.dispose();
  }
  return {
    target,
    settings: pass.settings,
    daylight: eye.settings,
    gain: 1,
    fill: 0,
    // Only one renderer meters the light, including the handoff over Collioure.
    meter(color, mu, km, gloom, dt, clouds) {
      this.fill = this.enabled && eye.settings.enabled ? daylightShare(mu, km, gloom) : 0;
      this.gain = eye.update(color, this.fill, dt, clouds);
      return this.gain;
    },
    get antialias() { return pass.antialias; },
    set antialias(enabled) { pass.antialias = enabled; },
    enabled: true,
    active: false,
    // Every material carries the grade, so without the pass it still applies.
    begin(width, height, allowed, coastalOverlay = false) {
      const look = pass.settings;
      // The joining band with Collioure draws into its own target and stays direct.
      this.active = allowed && this.enabled && renderer.getRenderTarget() === null;
      if (!this.active) {
        // The coastal overlay shares the preceding exposure until the bay
        // samples the new frame. A manual bypass always restores the grade.
        if (!coastalOverlay || !allowed || !this.enabled || !eye.settings.enabled) {
          this.fill = 0;
          this.gain = 1;
          eye.reset();
        }
        grade({
          uMode: TONE_MAPS[look.toneMap],
          uExposure: look.exposure * this.gain,
          uContrast: look.contrast,
          uSaturation: look.saturation,
          uVignette: look.vignette,
        });
        return;
      }
      grade(NEUTRAL);
      target.setSize(width, height);
      renderer.setRenderTarget(target);
    },
    end(camera, state, share, color = target.texture, dt = 0) {
      if (!this.active) return;
      const mu = state.up.dot(u.sun.value),
        night = (1 - smoothstep(mu, -0.19, 0.03)) * (1 - smoothstep(state.km, ...LAMPS_KM)),
        r = RADIUS / (RADIUS + state.km),
        dip = Math.sqrt(1 - r * r);
      // Eyes adapt to the dark as they do at Collioure.
      this.meter(color, mu, state.km, u.skyGloom?.value ?? 0, dt);
      renderer.toneMappingExposure = (1 + 0.43 * night) * this.gain;
      periphery.uniforms.uEdgeMotion.value = state.plane?.orbit ? 0 : (state.plane?.chase?.blur ?? 0);
      pass.draw(
        {color, depth: target.depthTexture},
        camera,
        u.sun.value,
        0,
        share,
        rayBalance(mu, light.lowSunRays) * smoothstep(mu + dip, 0, 0.1),
        night,
      );
      renderer.toneMappingExposure = 1;
    },
    release,
    dispose() {
      release();
      target.depthTexture.dispose();
    },
  };
}
