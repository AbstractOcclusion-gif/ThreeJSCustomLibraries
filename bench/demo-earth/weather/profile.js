import {BOTTOM, STORM_DEPTH} from '../storm/field.js';

// Shared camera altitude, in km ASL. At equality the near column still owns
// the image. Site distance and distance along a ray have separate fades.
export const ORBIT_HANDOFF_KM = 205;

// Kilometres above sea level. The archive supplies coverage, so these
// rendering bounds are estimates. Keep the Flyby density probe in metres.
// The low band follows the archived cloud base through the uniform cloudLift.
export const bands = {
  lowBand: [0.62, 4.1],
  stormBand: [BOTTOM / 1000, (BOTTOM + STORM_DEPTH) / 1000],
  midBand: [4.5, 5.85],
  iceBand: [8.2, 9.95],
};
export const profileGLSL =
  'uniform float cloudLift;\n' +
  Object.entries(bands)
    .map(([name, limits]) =>
      name === 'lowBand'
        ? `#define lowBand (vec2(${limits.join(',')})+cloudLift)`
        : `const vec2 ${name}=vec2(${limits.join(',')});`,
    )
    .join('\n');

export function descentPhase(km, inside, rain) {
  if (km > 1650) return 'COLLIOURE';
  if (km > 16) return 'GULF OF LION';
  if (km > bands.iceBand[1]) return 'ABOVE CLOUDS';
  if (km >= bands.iceBand[0]) return 'ICE ALTITUDE';
  if (km > bands.stormBand[1] + 1) return 'APPROACH';
  if (km > bands.stormBand[1]) return 'CLOUD TOPS';
  if (inside > 0.1 && km >= bands.stormBand[0]) return 'IN CLOUD';
  if (rain > 0.05) return 'RAIN ' + Math.round(rain * 100) + '%';
  return km < bands.stormBand[0] ? 'BELOW CLOUD' : 'CLOUD GAPS';
}
