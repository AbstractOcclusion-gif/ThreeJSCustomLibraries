import {MathUtils} from 'three';

// Flight-specific sea response. The two values are independent significant
// heights (4 RMS, metres), not two amplitudes to be summed.
export const HEIGHT_LIMITS = {significantWaveHeight: 8, swellHeight: 11};
export const CLEAR_WIND = 1.5;
const REFERENCE_SPEED = 9;
const WIND_SEA_AT_REFERENCE = 1.23;
const SWELL_AT_REFERENCE = 1.9;
const LIGHT_WIND_RIPPLES = 0.22;
const LIGHT_WIND_SWELL = 0.64;
const FIXED_SEAS = {
  calm: [0, 0],
  rolling: [1.5, 2.4],
  rough: [5.1, 6.7],
};

export function seaTargets(mode, speed, waves) {
  if (mode === 'manual') return;
  if (mode !== 'auto') {
    [waves.significantWaveHeight, waves.swellHeight] = FIXED_SEAS[mode];
    return;
  }
  const energy = (speed / REFERENCE_SPEED) ** 2;
  // A light breeze can coexist with swell from distant winds. Ease in
  // from glass and taper the extra height to zero at the Cumulus breeze.
  const residual = MathUtils.smoothstep(speed, 0, CLEAR_WIND) * Math.max(0, 1 - energy) ** 2;
  waves.significantWaveHeight = Math.min(
    HEIGHT_LIMITS.significantWaveHeight,
    WIND_SEA_AT_REFERENCE * energy + LIGHT_WIND_RIPPLES * residual,
  );
  waves.swellHeight = Math.min(HEIGHT_LIMITS.swellHeight, SWELL_AT_REFERENCE * energy + LIGHT_WIND_SWELL * residual);
}

export function advanceSea(heights, waves, dt, instant) {
  // Fast response for capillary waves, slower settling for the long swell.
  heights.wind = instant
    ? waves.significantWaveHeight
    : MathUtils.damp(heights.wind, waves.significantWaveHeight, 3.2, dt);
  heights.swell = instant ? waves.swellHeight : MathUtils.damp(heights.swell, waves.swellHeight, 1.55, dt);
  heights.combined = Math.hypot(heights.wind, heights.swell);
  heights.breakers = MathUtils.smoothstep(heights.wind, 1.45, 6.1);
  heights.longSea = MathUtils.smoothstep(heights.wind, 1.4, 5.3);
  heights.longSwell = MathUtils.smoothstep(heights.swell, 2.1, 8.6);
}
