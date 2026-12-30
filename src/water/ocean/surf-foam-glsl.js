// The surf's foam layer, shared by the whitewash and the swash: one lit, eroding, wave-carried layer per coverage.
// Port of WaterSurfaceFragStages.hlsl SurfWhitewashLayer and WaterFoamCommon.hlsl. Needs SURF_GLSL and FOAM_GLSL before it.
// Pattern channels of the foam tile (foam-texture.js): b = surf lace, a = billow height. An opaque grey tile works too.
export const SURF_FOAM_GLSL = /* glsl */ `
#define SURF_TRAIL_ERODE_MAX 0.6
#define FOAM_LIGHT_WRAP 0.4
#define FOAM_AMBIENT 0.35
#define FOAM_RELIEF_DELTA 0.0078125   // finite-difference step, fraction of a tile (2 texels of a 256 tile)
#define FOAM_RELIEF_GAIN 3.0
#define SWASH_EDGE_LENGTH 34.0         // m per tile of the ragged edge: lobes of about 1.5 to 4 m
#define SWASH_EDGE_DEPTH 0.4           // largest share of the level the edge falls back by
#define SWASH_BED_MISMATCH 0.25       // m the terrain may stand above the film before it hides it
#define SWASH_BED_MIN_VIEW 0.1        // view steepness floor when that height becomes a view distance
#define SWASH_CARRY_SHARE 0.35         // the floating foam follows this much of the film's run
#define SWASH_CARRY_MIN_SLOPE 0.03    // beach slope floor when the film's rise is turned into metres along the sand
uniform float uSurfFoamTrailDissolve, uSurfFoamRelief;
// Share of the swash level reached here: lobes along the beach, so the water's edge does not follow the bed grid's straight cells.
float surfRaggedEdge(vec2 xz){ return 1.0 - SWASH_EDGE_DEPTH * smoothstep(0.2, 0.8, texture2D(tWhitecap, xz / SWASH_EDGE_LENGTH).b); }
struct SurfFoamLayer { float alpha; vec3 albedo; };
// Foam height: the threads, with billows added as the foam gets dense.
float surfFoamHeight(vec2 uv, float coverage){ vec4 tile = texture2D(tWhitecap, uv); return tile.b + tile.a * coverage; }
vec2 surfFoamTilt(vec2 xz, float tileSize, float coverage){ vec2 uv = xz / tileSize; float h = surfFoamHeight(uv, coverage);
  return -FOAM_RELIEF_GAIN * vec2(surfFoamHeight(uv + vec2(FOAM_RELIEF_DELTA, 0.0), coverage) - h, surfFoamHeight(uv + vec2(0.0, FOAM_RELIEF_DELTA), coverage) - h); }
float foamWrappedDiffuse(float ndotl){ return clamp(ndotl * (1.0 - FOAM_LIGHT_WRAP) + FOAM_LIGHT_WRAP, 0.0, 1.0); }
// Light on the tilted foam relative to flat foam, so relief 0 keeps the plain foam light.
float surfFoamShade(vec3 n, vec3 sunDir){ vec3 up = vec3(0.0, 1.0, 0.0);
  return (FOAM_AMBIENT + foamWrappedDiffuse(dot(n, sunDir))) / (FOAM_AMBIENT + foamWrappedDiffuse(dot(up, sunDir))); }
// Old foam dies by holes opening: age in seconds raises the dissolve threshold.
float surfTrailErosion(float ageSeconds){ return uSurfFoamTrailDissolve > 0.0 ? clamp(ageSeconds / uSurfFoamTrailDissolve, 0.0, 1.0) * SURF_TRAIL_ERODE_MAX : 0.0; }
SurfFoamLayer surfFoamLayer(vec2 xz, float coverage, float erosion, vec3 normal, vec3 sunDir){ SurfFoamLayer o; o.alpha = 0.0; o.albedo = vec3(0.0);
  if (coverage <= FOAM_MASK_EPSILON) return o;
  float tileSize = max(uSurfFoamTileSize, 1e-3);
  float pattern = sampleFoamTiled(tWhitecap, xz, tileSize).b;
  float foam = foamDissolveEroded(pattern, coverage, uSurfFoamFeather, erosion);
  if (foam <= FOAM_MASK_EPSILON) return o;
  float shade = 1.0;
  if (uSurfFoamRelief > 0.0) { vec2 tilt = surfFoamTilt(xz, tileSize, coverage) * uSurfFoamRelief;
    shade = surfFoamShade(normalize(normal + vec3(tilt.x, 0.0, tilt.y)), sunDir); }
  o.alpha = foam * uSurfFoamOpacity;
  o.albedo = uSurfFoamColor * mix(pattern, 1.0, foam) * shade;
  return o; }`;
