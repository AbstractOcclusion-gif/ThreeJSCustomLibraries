// What sea water does to the ground it touches (port of WaterWetness.hlsl): how wet looks, for the coast's sand and for the
// rocks standing in it. `water` below is an ocean's shoreBinding, after setShore.
import {injectWorldPosition} from '../core/shader-world-position.js';

// WaterTerrain.shader wetness defaults: _WetStrength 1, _WetBandHeight .25, _WetSwashStrength 1, _BeachWetDarken .85, _BeachWetSmoothness .85.
export const WET_DEFAULTS = Object.freeze({
  strength: 1,
  bandHeight: 0.25,
  swashStrength: 1,
  darken: 0.85,
  smoothness: 0.85,
});
export const WETNESS_GLSL = /* glsl */ `
      #define WET_POROUS_SQUARE_GAIN 1.0
      #define WET_SMOOTHNESS_CEILING 0.92
      #define WET_BAND_MIN_HEIGHT 1e-3
      #define WET_SWASH_EDGE_FRACTION 0.25
      float waterWetBand(float worldY, float surfaceY, float wetFloorY, float bandHeight){ float wetLine = max(surfaceY, wetFloorY);
        if (bandHeight <= WET_BAND_MIN_HEIGHT) return worldY <= wetLine ? 1.0 : 0.0; return 1.0 - smoothstep(wetLine, wetLine + bandHeight, worldY); }
      float waterWetSwash(float riseAboveStill, float wetLevel){ if (wetLevel <= 0.0) return 0.0; return 1.0 - smoothstep(wetLevel * (1.0 - WET_SWASH_EDGE_FRACTION), wetLevel, riseAboveStill); }
      vec3 waterWetAlbedo(vec3 albedo, float wet, float darken){ vec3 porous = albedo * mix(vec3(1.0), albedo, WET_POROUS_SQUARE_GAIN); return mix(albedo, porous, clamp(wet * darken, 0.0, 1.0)); }   // multiplicative: wet sand stays coloured
      float waterSpecularExponent(float smoothness){ return exp2(smoothness * 10.0 + 1.0); }`;

export const WET_ROCK_DEFAULTS = Object.freeze({
  strength: 1, bandHeight: .3, darken: .5, smoothness: .7,
  splash: 1.7,       // height the rock is wetted to by a wave, in heights of its crest
  dryingSeconds: 9,  // s for that to run back down to the water
  bounds: null,      // as ocean.setBounds: only what stands inside that block of sea is wetted and lit by it
  scatter: .8,       // share of the sky's light the water sends to every side of a rock 1 m down
});
const SPLASH_RISE_SECONDS = .35, OPEN_SEA_REACH = 1;   // m the swell adds to the shore waves

// Wets a lit Three material (standard or physical) where the sea reaches it: the water now, and the splash of the last crest.
// Under water the sun on it takes the ocean's caustics, when it has them.
export function applyShoreWetness(material, water, settings = {}) {
  if (!water?.uniforms?.tShore?.value) throw Error('Shore wetness needs an ocean with a shore: call setShore first');
  const s = {...WET_ROCK_DEFAULTS, ...settings};
  const uniforms = {uRockWet: {value: [s.strength, s.bandHeight, s.darken, s.smoothness]}, uRockSplash: {value: [s.splash, s.dryingSeconds, s.scatter]},
    uRockBounds: {value: s.bounds ? [s.bounds.centerX, s.bounds.centerZ, s.bounds.halfX, s.bounds.halfZ] : [0, 0, 0, 0]}};
  const before = material.onBeforeCompile, key = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer);
    Object.assign(shader.uniforms, water.uniforms, uniforms);
    shader.vertexShader = injectWorldPosition(shader.vertexShader, 'vWetWorld');
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `varying vec3 vWetWorld; uniform float uRockWet[4], uRockSplash[3], uRockBounds[4];
      ${water.glsl}
      ${WETNESS_GLSL}
      bool inSea(vec3 p){ return uRockBounds[2] <= 0.0 || (abs(p.x - uRockBounds[0]) < uRockBounds[2] && abs(p.z - uRockBounds[1]) < uRockBounds[3]); }
      float shoreWetness(vec3 p){ if (!inSea(p)) return 0.0;
        float reach = surfReachLimit() * max(uRockSplash[0], 1.0) + uRockWet[1] + ${OPEN_SEA_REACH.toFixed(1)};   // past it nothing needs working out
        if (p.y > reach) return 0.0;
        if (p.y < -reach) return uRockWet[0];
        ShoreData shore = shoreSample(p.xz); if (shore.influence <= 0.0) return 0.0;
        SurfCrest crest = surfLastCrestAt(p.xz, shore);
        float splash = crest.height * uRockSplash[0] * smoothstep(0.0, ${SPLASH_RISE_SECONDS}, crest.age) * max(0.0, 1.0 - crest.age / uRockSplash[1]);
        float swash = evaluateSurfSwash(p.xz, shore.toShore, shore.slopeTan, shore.surf, uSurfBeatTime).y;
        return uRockWet[0] * waterWetBand(p.y, surfaceHeightAt(p.xz), max(splash, swash), uRockWet[1]); }
      void main() {`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      { float wet = shoreWetness(vWetWorld);
        diffuseColor.rgb = waterWetAlbedo(diffuseColor.rgb, wet, uRockWet[2]);
        roughnessFactor = mix(roughnessFactor, 1.0 - uRockWet[3], wet); }`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #ifdef COAST_CAUSTICS
      if (inSea(vWetWorld)) reflectedLight.directDiffuse *= causticLight(vWetWorld);
      #endif
      #if NUM_HEMI_LIGHTS > 0   // water scatters the daylight round to the faces turned away from it
      reflectedLight.indirectDiffuse += diffuseColor.rgb * RECIPROCAL_PI * hemisphereLights[0].skyColor * (float(inSea(vWetWorld)) * uRockSplash[2] * smoothstep(0.0, 1.0, -vWetWorld.y));
      #endif`);
  };
  material.customProgramCacheKey = function () { return key.call(this) + '|shore-wetness'; };
  material.needsUpdate = true;
  return material;
}

// Wets a terrain material (createTerrainMaterial) where the sea reaches it, through its own shore wetness: the ground darkens,
// shines and holds its puddles as after rain. Under water its sun takes the ocean's caustics, when it has them. It reads the shore
// and the caustic map only, two of the 16 textures a GPU gives a material that is nearly full.
const GROUND_WET_BAND = .08;   // m the sand draws water up past the film
export function applyShoreGround(material, water) {
  if (!water?.uniforms?.tShore?.value) throw Error('Shore ground needs an ocean with a shore: call setShore first');
  const before = material.onBeforeCompile, key = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer);
    Object.assign(shader.uniforms, water.uniforms);
    const wetness = 'float wet = max(surfaceWeather.x, shoreWet)';
    if (!shader.fragmentShader.includes(wetness)) throw Error('Shore ground needs a terrain material (createTerrainMaterial)');
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `${water.glsl}
      ${WETNESS_GLSL}
      float seaWetness(vec3 p) {
        if (uShoreOn < 0.5 || p.y > surfReachLimit() + ${GROUND_WET_BAND}) return 0.0;
        if (p.y <= 0.0) return shoreFieldInfluence(shoreFieldUv(p.xz));   // under the still sea: wet, whatever the swash
        ShoreData shore = shoreSample(p.xz);
        if (shore.influence <= 0.0) return 0.0;
        return shore.influence * waterWetBand(p.y, 0.0, evaluateSurfSwash(p.xz, shore.toShore, shore.slopeTan, shore.surf, uSurfBeatTime).y, ${GROUND_WET_BAND}); }
      void main() {`)
      .replace(wetness, 'float wet = max(max(surfaceWeather.x, shoreWet), seaWetness(vSurfaceWorld))')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #ifdef COAST_CAUSTICS
      if (vSurfaceWorld.y < 0.0) reflectedLight.directDiffuse *= causticLight(vSurfaceWorld);
      #endif`);
  };
  material.customProgramCacheKey = function () { return key.call(this) + '|shore-ground'; };
  material.needsUpdate = true;
  return material;
}
