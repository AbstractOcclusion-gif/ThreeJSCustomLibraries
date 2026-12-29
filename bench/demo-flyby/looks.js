// The original Flyby 13.1 grade remains the baseline for reset and comparison.
export const ORIGINAL = Object.freeze({
  film: true,
  toneMap: 'ACES',
  exposure: 0.94,
  contrast: 1.075,
  saturation: 1.105,
  vignette: 0.24,
  bloom: 0.24,
  threshold: 0.85,
  radius: 1,
  nightGlow: 1,
  shafts: true,
  rayGain: 1,
  flare: 1, // not in 13.1: Compare leaves it out
});
export const LOOKS = {
  Original: ORIGINAL,
  Cinema: {
    ...ORIGINAL,
    toneMap: 'AgX',
    exposure: 1.16,
    contrast: 1.16,
    saturation: 0.91,
    vignette: 0.38,
    bloom: 0.32,
    radius: 1.35,
    rayGain: 1.25,
  },
  Vivid: {
    ...ORIGINAL,
    toneMap: 'Neutral',
    exposure: 1.08,
    contrast: 1.09,
    saturation: 1.28,
    vignette: 0.12,
    bloom: 0.18,
    threshold: 1.1,
  },
  Night: {
    ...ORIGINAL,
    exposure: 1.18,
    contrast: 0.99,
    saturation: 1.13,
    vignette: 0.18,
    bloom: 0.34,
    nightGlow: 1.35,
    radius: 1.2,
  },
};
export const TONE_MAPS = {None: 0, AgX: 1, Neutral: 2, ACES: 3, Reinhard: 4};
