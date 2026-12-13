import {POND_REFLECTION_DEFAULTS, CHANNEL_RENDER_DEFAULTS} from './surface.js';
// The channel surface's own render defaults for the optics settings both render modes use (one source: surface.js).
export function inlandOpticsDefaults() {
  const {f0, fresnelPower, sunGlint, causticDepth, causticFocus, causticFalloff, causticNormalScale, shaftLength, godColor, godFalloff, godSteps} = CHANNEL_RENDER_DEFAULTS;
  return {f0, fresnelPower, sunGlint, causticDepth, causticFocus, causticFalloff, causticNormalScale, shaftLength, godColor, godFalloff, godSteps};
}

export function createBenchPondSettings() {
  return {
    ...inlandOpticsDefaults(),
    // WebAquarium's Fishing pond waves and absorption, scaled to the bench basin.
    windWaves: {waveLengthMeters: .4875, waveHeightMeters: .001625, animationSpeed: .2,
      directionSpread: 1, grouping: .36, crestSharpness: .21, waveCount: 16, windFromDegrees: 0},
    foam: .65, rippleStrength: 1, microRipples: 0, refraction: .8, reflection: 1,
    speed: 1, foamFeather: .7, bankFoam: 1,
    clarity: 1.86, pondColor: '#377e68', haze: .125, depthDark: .6, sunGlint: 1,
    planarReflection: {...POND_REFLECTION_DEFAULTS},
    caustics: 1.7, causticFalloff: .1, causticNormalScale: 3,
    godRays: .35, godHalf: true,
    shadowStrength: .7, shaftSoftness: 4, shadowEvery: 2,
  };
}

