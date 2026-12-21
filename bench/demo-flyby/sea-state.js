import {MathUtils} from 'three';

// Flight-specific sea response. The two values are independent significant
// heights (4 RMS, metres), not two amplitudes to be summed.
export const HEIGHT_LIMITS = {significantWaveHeight: 8, swellHeight: 11};
export const CLEAR_WIND = 1.5;
const REFERENCE_SPEED = 9;
const WIND_SEA_AT_REFERENCE = 1.23;
const SWELL_AT_REFERENCE = 1.9;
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
  // An artistic fetch assumption. At the original 9 m/s breeze the tested
  // cumulus scene has the same energy as 05. A dead calm has none.
  const energy = (speed / REFERENCE_SPEED) ** 2;
  waves.significantWaveHeight = Math.min(HEIGHT_LIMITS.significantWaveHeight, WIND_SEA_AT_REFERENCE * energy);
  waves.swellHeight = Math.min(HEIGHT_LIMITS.swellHeight, SWELL_AT_REFERENCE * energy);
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
