// Bench-only: the cumulus flight volume's sky as the Cumulus page tuned it, shared with the pages that put something
// else in those clouds (the race demo's cloud circuit), so the two cannot drift apart.

// The tablet benchmark's cloudy 2 profile and 2304 m volume height.
export const CLOUD_PROFILE = Object.freeze([0.53, 0.72, 1.35, 1.1, 0.3]);
export const WIND_HEADING = 20; // degrees
export const CLOUD_BASE = 520; // m
export const CUMULUS_SKY = Object.freeze({
  quality: 'mobile',
  flyThrough: true,
  insideVisibility: 105,
  insideSunlight: 0.21,
  flySmoothing: 0.78,
  density: 0.016,
  detail: 0.29,
  bottom: CLOUD_BASE,
  thickness: 2304 / CLOUD_PROFILE[2],
  brightness: 5,
  ambient: 1,
  cloudDrift: 0.55,
  captureInterval: 15,
  lightingInterval: 30,
  skySaturation: 2.5,
});
export const CUMULUS_APPEARANCE = Object.freeze({sunShafts: false, heightFog: false, cloudShadowStrength: 0});
