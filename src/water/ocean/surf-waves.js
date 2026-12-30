// ocean/surf-waves.js -- port of WaterSurfWaves.hlsl: the surf breaker wavefronts ("Layer C-analytic" of the package's coastline
// plan). Periodic fronts whose phase is a function of SHORE DISTANCE (from the substrate SDF, bed.js) + time, so crests run
// parallel to the beach: a set envelope (waves arrive in sets), alongshore crest segmentation, the Iribarren surf-similarity
// number from the beach slope -> spilling / plunging / surging weights, a slope-dependent breaker index, and the lifecycle
// clock overCap = H / (gamma d): cresting -> broken whitewash bore (Dally-Dean-Dalrymple decay). Pure closed-form math of
// (inputs, time): no textures, no sim, no readback -- so vertex, fragment, caustics and probes evaluate the same thing.
// Swash (P4, EvaluateSurfSwash): the thin film running up and back over the beach with each front -- Hunt run-up R = xi H0,
// uprush / backwash timing, a drying wet line; the surface vertex lifts a 3 cm film onto the sand up to that line (SmoothMin/Max).
// Not ported: the FoamParticles compute, the sim-window deposit hold, the artist crest-foam LUT, the CPU buoyancy mirror.
import * as THREE from 'three';

// Unity BedDepthSettings surf defaults. wavelength auto = SurfAutoWavelengthFraction * 1.56 * T^2 (deep-water dispersion), clamped.
export const SURF_DEFAULTS = Object.freeze({
  on: true,
  amplitude: 0.8,
  wavelengthAuto: true,
  wavelength: 26,
  period: 9,
  bandDepth: 6,
  setStrength: 0.55,
  crestLength: 60,
  crestVariation: 0.6,
  crestPersistence: 0,
  directionality: 0.7,
  lean: 0.35,
  crestThrow: 0.8, // how far a breaking crest pitches ahead of its base, x its height; 0 = the package's upright wave
  ambientFade: 0.8,
  waterlineFoam: 0.3,
  lastingFoam: 0.55, // foam a breaking wave leaves on the water, kept in the wake window; 0 = off (also without a wake)
  lastingSeconds: 7, // s for that foam to thin out to a third
  beachFoam: 0.6, // foam the backwash leaves on the sand
  rockFoam: 0.95, // foam around fixed rocks (ocean.setRocks) and in the streaks behind them
  smallWaveFoam: 0,
  foamStrength: 1,
  foamFeather: 0.2,
  foamTileSize: 8,
  foamColor: '#dbe5e8', // below white, so the relief still shows in full sun
  foamOpacity: 1,
  foamCrestCap: 0.5, // bright cap on the breaking crest; 0 leaves the foam on the back of the wave
  foamBoreGain: 1,
  foamTrailGain: 1,
  foamTrailLength: 1,
  foamTrailDissolve: 4, // s for the foam left behind to rot into holes; 0 = plain fade
  foamRelief: 1, // sun shading of the foam's own bumps; 0 = flat
  foamCarry: 1.2, // m a passing wave drags the foam pattern shoreward; 0 = pattern fixed to the ground
  swashAmplitude: 1,
  swashMaxSlopeDeg: 35,
  dryTimeSeconds: 3,
  swashFoam: 0.8,
  swashFoamWidth: 0.25,
  swashFoamDissolve: 0.6,
}); // surfSwash* + Foam.wetnessDryTime
export const SURF_WAVELENGTH_MIN = 4,
  SURF_WAVELENGTH_MAX = 120; // BedDepthSettings.SurfWavelengthMin / Max
const SURF_AUTO_WAVELENGTH_FRACTION = 0.2,
  SURF_DEEPWATER_LENGTH_COEF = 1.56;
const SURF_MIN_PERIOD = 0.5,
  SURF_MIN_WAVELENGTH = 1.0,
  SURF_BEAT_WRAP_FRONTS = 1280; // mirrored in the GLSL below
const SWASH_MAX_SLOPE_TAN_CEILING = 1000; // SurfSwashMaxSlopeTanCeiling (89 deg is a huge tangent)
export const SURF_WARP_REACH_SPACINGS = 2.0; // shore compression reach = this x the front wavelength (ONE curve with ShoreWarpExtra)

// Breaker shape uniforms that have no setting: front compression and the green-water lift of the face.
const SURF_SHAPE = Object.freeze({compression: 0.6, greens: 1.35});
// Starting values from SURF_DEFAULTS; applySurf() sets them from the host's settings.
const D = SURF_DEFAULTS;
export const createSurfUniforms = () => ({
  uSurfActive: {value: 0},
  uSurfBeatTime: {value: 0},
  uSurfAmplitude: {value: D.amplitude},
  uSurfWavelength: {value: D.wavelength},
  uSurfPeriod: {value: D.period},
  uSurfBandDepth: {value: D.bandDepth},
  uSurfSetStrength: {value: D.setStrength},
  uSurfLean: {value: D.lean},
  uSurfCrestThrow: {value: D.crestThrow},
  uSurfCompression: {value: SURF_SHAPE.compression},
  uSurfGreens: {value: SURF_SHAPE.greens},
  uSurfAmbientFade: {value: D.ambientFade},
  uSurfWaterlineFoam: {value: D.waterlineFoam},
  uSurfLastingFoam: {value: D.lastingFoam},
  uSurfLastingSeconds: {value: D.lastingSeconds},
  uSurfBeachFoam: {value: D.beachFoam},
  uSurfRockFoam: {value: D.rockFoam},
  uSurfSmallWaveFoam: {value: D.smallWaveFoam},
  uSurfCrestLength: {value: D.crestLength},
  uSurfCrestVariation: {value: D.crestVariation},
  uSurfCrestPersistence: {value: D.crestPersistence},
  uSurfDirectionality: {value: D.directionality},
  uSurfWindDirXZ: {value: new THREE.Vector2(1, 0)},
  uSurfFoamStrength: {value: D.foamStrength},
  uSurfFoamFeather: {value: D.foamFeather},
  uSurfFoamTileSize: {value: D.foamTileSize},
  uSurfFoamColor: {value: new THREE.Color(1, 1, 1)},
  uSurfFoamOpacity: {value: D.foamOpacity},
  uSurfFoamCrestCap: {value: D.foamCrestCap},
  uSurfFoamBoreGain: {value: D.foamBoreGain},
  uSurfFoamTrailGain: {value: D.foamTrailGain},
  uSurfFoamTrailLength: {value: D.foamTrailLength},
  uSurfFoamTrailDissolve: {value: D.foamTrailDissolve},
  uSurfFoamRelief: {value: D.foamRelief},
  uSurfFoamCarry: {value: D.foamCarry},
  uSurfSwashAmplitude: {value: D.swashAmplitude},
  uSurfSwashMaxSlopeTan: {value: Math.tan((D.swashMaxSlopeDeg * Math.PI) / 180)},
  uWetDryTimeSeconds: {value: D.dryTimeSeconds},
  uSurfSwashFoam: {value: D.swashFoam},
  uSurfSwashFoamWidth: {value: D.swashFoamWidth},
  uSurfSwashFoamDissolve: {value: D.swashFoamDissolve},
});

// Include-guarded like SHORE_GLSL: carried by the FFT sampling chunk, which several stages include together.
export const SURF_GLSL = /* glsl */ `
#ifndef SURF_GLSL_INCLUDED
#define SURF_GLSL_INCLUDED
#define SURF_TWO_PI 6.28318530718
#define SURF_MIN_DEPTH 0.05
#define SURF_MIN_PERIOD ${SURF_MIN_PERIOD.toFixed(1)}
#define SURF_MIN_WAVELENGTH ${SURF_MIN_WAVELENGTH.toFixed(1)}
#define SURF_MIN_GREENS 1.0
#define SURF_BEAT_WRAP_FRONTS ${SURF_BEAT_WRAP_FRONTS.toFixed(1)}
#define SURF_CREST_SEED_DRIFT_A 0.34852044
#define SURF_CREST_SEED_DRIFT_B 0.45160394
#define SURF_CREST_MIN_LENGTH 4.0
#define SURF_CREST_SEED_FRESH_SCALE 37.0
#define SURF_CREST_FRESH_OCTAVE_RATIO 1.3
#define SURF_CREST_DIR_A_Z 0.31
#define SURF_CREST_DIR_B_X -0.42
#define SURF_CREST_FREQ_RATIO 1.7
#define SURF_CREST_OCTAVE_B_WEIGHT 0.5
#define SURF_CREST_NOISE_NORM 1.5
#define SURF_FACE_FRACTION 0.10
#define SURF_BACK_FRACTION 0.24
#define SURF_SET_WAVES 5.0
#define SURF_SETAMP_HASH_PHASE 2.4
#define SURF_SETAMP_FLOOR 0.35
#define SURF_SETAMP_JITTER_MIN 0.9
#define SURF_SETAMP_JITTER_MAX 1.1
#define SURF_WARP_REACH_SPACINGS ${SURF_WARP_REACH_SPACINGS.toFixed(1)}
#define SURF_EDGE_BLEND_START 0.35
#define SURF_NEAR_FADE 0.55
#define SURF_SECH_ARG_MAX 20.0
#define SURF_CELL_JOIN 0.1             // share of the spacing, at each end of a wave's cell, over which it eases into its neighbour
#define SURF_SLOPE_EPSILON 0.5
#define SURF_MIN_INFLUENCE 0.001
#define SURF_MIN_BAND_DEPTH 0.25
#define SURF_WET_FADE_LO -0.05
#define SURF_WET_FADE_HI 0.1
#define SURF_EXPOSURE_FACING_LO -0.25
#define SURF_EXPOSURE_FACING_HI 0.5
#define SURF_TRAIL_BASE_WEIGHT 0.4
#define SURF_AGE_RESET_FACES 2.0   // face lengths ahead of the crest over which old foam becomes fresh
#define SURF_XI_SPILL_END_LO 0.45
#define SURF_XI_SPILL_END_HI 0.60
#define SURF_XI_SURGE_START_LO 2.8
#define SURF_XI_SURGE_START_HI 3.6
#define SURF_DEEPWATER_LENGTH_COEF ${SURF_DEEPWATER_LENGTH_COEF.toFixed(2)}
#define SURF_XI_HEIGHT_EPSILON 1e-3
#define SURF_XI_LENGTH_EPSILON 1e-3
#define SURF_GAMMA_BASE 0.6
#define SURF_GAMMA_SLOPE_GAIN 5.0
#define SURF_GAMMA_MAX 1.1
#define SURF_BORE_STABLE_GAMMA 0.40
#define SURF_GREEN_EXPONENT 0.25
#define SURF_CAP_EPSILON 1e-3
#define SURF_CRESTING_START 0.75
#define SURF_CRESTING_END 1.05
#define SURF_BROKEN_START 1.05
#define SURF_BROKEN_END 1.5
#define SURF_LEAN_REACH_FRACTION 0.25
#define SURF_THROW_MAX_FACES 0.6      // throw cap in face lengths: the surface compresses to a third at most and never folds over
#define SURF_THROW_MIN_STRETCH 0.3    // floor of that compression when the slope is taken on the thrown surface
#define SURF_BORE_CALM 0.6            // share of the break's strength lost once the wave runs as a bore
#define SURF_THROW_SPILLING 0.5       // share of the throw a spilling wave keeps next to a plunging one
#define SURF_BORE_WIDTH_FACTOR 1.4
#define SURF_PLUNGE_FACE_SHARPEN 0.6
#define SURF_PLUNGE_LANDING_AHEAD 1.0
#define SURF_PLUNGE_LANDING_WIDTH 0.5
#define SURF_PLUNGE_LANDING_FOAM 0.8
#define SURF_PLUNGE_TRAIL_NARROW 0.55
#define SURF_PLUNGE_WHITEWASH_GAIN 0.5
#define SURF_PLUNGE_BREAKER_GAIN 0.8
#define SURF_PLUNGE_BREAKER_WIDEN 0.6
#define SURF_SWASH_UPRUSH 0.30
#define SURF_SWASH_SLOPE_FEATHER 0.6
#define SURF_RUNUP_XI_CAP 2.3
#define SURF_SURGE_RUNUP_BOOST 1.35
#define SURF_DRY_TIME_CONSTANTS 3.0
#define SURF_DEFAULT_DRY_SECONDS 3.0
#define SURF_FILM_THICKNESS 0.03
#define SURF_FILM_BLEND 0.05
#define SURF_HOLD_FULL 0.15           // lasting foam that keeps the film on the sand after the water has drained
#define SURF_SWASH_DEPOSIT_PEAK 0.45
#define SURF_SWASH_ERODE_MAX 0.7
#define SURF_HASH_SINE_FREQ 12.9898
#define SURF_HASH_SINE_SCALE 43758.5453
uniform float uSurfActive, uSurfBeatTime, uSurfAmplitude, uSurfWavelength, uSurfPeriod, uSurfBandDepth, uSurfSetStrength, uSurfLean, uSurfCrestThrow, uSurfCompression, uSurfGreens;
uniform float uSurfAmbientFade, uSurfWaterlineFoam, uSurfLastingFoam, uSurfLastingSeconds, uSurfBeachFoam, uSurfRockFoam, uSurfSmallWaveFoam, uSurfCrestLength, uSurfCrestVariation, uSurfCrestPersistence, uSurfDirectionality; uniform vec2 uSurfWindDirXZ;
uniform float uSurfFoamStrength, uSurfFoamFeather, uSurfFoamTileSize, uSurfFoamOpacity, uSurfFoamCrestCap, uSurfFoamBoreGain, uSurfFoamTrailGain, uSurfFoamTrailLength, uSurfFoamCarry; uniform vec3 uSurfFoamColor;
uniform float uSurfSwashAmplitude, uSurfSwashMaxSlopeTan, uWetDryTimeSeconds, uSurfSwashFoam, uSurfSwashFoamWidth, uSurfSwashFoamDissolve;
// WaterShared.hlsl SmoothMin / SmoothMax: C1 joins for the film geometry (a hard min/max prints a crease along the wet line).
float smoothMin(float a, float b, float blend){ if (blend <= 0.0) return min(a, b); float h = clamp(0.5 + 0.5 * (b - a) / blend, 0.0, 1.0); return mix(b, a, h) - blend * h * (1.0 - h); }
float smoothMax(float a, float b, float blend){ if (blend <= 0.0) return max(a, b); float h = clamp(0.5 + 0.5 * (a - b) / blend, 0.0, 1.0); return mix(b, a, h) + blend * h * (1.0 - h); }
float surfHash(float n){ return fract(sin(n * SURF_HASH_SINE_FREQ) * SURF_HASH_SINE_SCALE); }
// Every per-front quantity reads a wrapped index, so the master beat (time mod period * WRAP) wraps seamlessly.
float surfWrapIndex(float frontIndex){ return frontIndex - SURF_BEAT_WRAP_FRONTS * floor(frontIndex / SURF_BEAT_WRAP_FRONTS); }
// Per-front set amplitude: a slow sine over SURF_SET_WAVES fronts (waves arrive in sets) plus a per-front jitter.
float surfSetAmp(float frontIndex){ float wrapped = surfWrapIndex(frontIndex), h = surfHash(wrapped);
  float setWave = 0.5 + 0.5 * sin((wrapped / SURF_SET_WAVES) * SURF_TWO_PI + h * SURF_SETAMP_HASH_PHASE);
  return mix(1.0, mix(SURF_SETAMP_FLOOR, 1.0, setWave), uSurfSetStrength) * mix(SURF_SETAMP_JITTER_MIN, SURF_SETAMP_JITTER_MAX, h); }
// Shore-distance warp: front spacing compresses toward the waterline (the SAME curve as ShoreWarpExtra's reach).
float surfWarpDistance(float s){ float reach = SURF_WARP_REACH_SPACINGS * max(uSurfWavelength, SURF_MIN_WAVELENGTH); return s * (1.0 + uSurfCompression * exp(-max(s, 0.0) / reach)); }
// Alongshore crest modulation: two rotated sine octaves seeded per front (fresh, or drifting with persistence) -> finite crest segments.
float surfCrestFactor(vec2 worldXZ, float frontIndex){ if (uSurfCrestVariation <= 0.0) return 1.0;
  float invLen = 1.0 / max(uSurfCrestLength, SURF_CREST_MIN_LENGTH), wrapped = surfWrapIndex(frontIndex), persistence = clamp(uSurfCrestPersistence, 0.0, 1.0);
  float seedFresh = surfHash(wrapped) * SURF_CREST_SEED_FRESH_SCALE;
  float seedA = mix(seedFresh, wrapped * SURF_CREST_SEED_DRIFT_A, persistence), seedB = mix(seedFresh * SURF_CREST_FRESH_OCTAVE_RATIO, wrapped * SURF_CREST_SEED_DRIFT_B, persistence);
  float n = sin(dot(worldXZ, vec2(1.0, SURF_CREST_DIR_A_Z)) * (SURF_TWO_PI * invLen) + seedA)
          + SURF_CREST_OCTAVE_B_WEIGHT * sin(dot(worldXZ, vec2(SURF_CREST_DIR_B_X, 1.0)) * (SURF_TWO_PI * invLen * SURF_CREST_FREQ_RATIO) + seedB);
  float n01 = clamp(n / SURF_CREST_NOISE_NORM * 0.5 + 0.5, 0.0, 1.0); return 1.0 - uSurfCrestVariation * (1.0 - n01); }
// Shore-exposure gate: surf only pounds coasts that face the swell (soft lower edge keeps slightly oblique coasts alive).
float surfExposure(vec2 toShore){ float facing = smoothstep(SURF_EXPOSURE_FACING_LO, SURF_EXPOSURE_FACING_HI, dot(uSurfWindDirXZ, toShore)); return mix(1.0, facing, clamp(uSurfDirectionality, 0.0, 1.0)); }
// Iribarren / surf-similarity number xi0 = tan(beta) / sqrt(H0 / L0) (Battjes 1974), L0 = 1.56 T^2.
float surfIribarren(float tanBeta, float deepHeight){ float T = max(uSurfPeriod, SURF_MIN_PERIOD), deepLength = SURF_DEEPWATER_LENGTH_COEF * T * T;
  return tanBeta / sqrt(max(deepHeight, SURF_XI_HEIGHT_EPSILON) / max(deepLength, SURF_XI_LENGTH_EPSILON)); }
// Breaker-type partition of unity: x = spilling, y = plunging, z = surging.
vec3 surfBreakerWeights(float xi){ float pastSpill = smoothstep(SURF_XI_SPILL_END_LO, SURF_XI_SPILL_END_HI, xi), surge = smoothstep(SURF_XI_SURGE_START_LO, SURF_XI_SURGE_START_HI, xi);
  return vec3(1.0 - pastSpill, pastSpill * (1.0 - surge), surge); }
// Slope-dependent breaker index gamma = Hb / db (Weggel-simplified).
float surfGamma(float tanBeta){ return clamp(SURF_GAMMA_BASE + SURF_GAMMA_SLOPE_GAIN * tanBeta, SURF_GAMMA_BASE, SURF_GAMMA_MAX); }
struct SurfFrontTerms { float dAcross; float fromCrest; float join; float height; float profile; float boreSech; float boreAmp; float overCap; float cresting; float broken; float setAmp; vec3 breakType; float faceLen; float backLen; };
// Everything the front lifecycle knows at one point (SurfComputeFrontTerms): height-affecting, so mirrored byte-for-byte.
float surfFrontPhase(float sWarp, float time){ return sWarp / max(uSurfWavelength, SURF_MIN_WAVELENGTH) + time / max(uSurfPeriod, SURF_MIN_PERIOD); }   // crest at fract 0.5
float surfFrontAmp(vec2 worldXZ, float frontIndex){ return surfSetAmp(frontIndex) * surfCrestFactor(worldXZ, frontIndex); }
// Set amplitude at a phase, blended with the neighbour's near the cell edge. The dear part of a front: evaluate it once per point.
float surfPhaseAmp(vec2 worldXZ, float phase){ float frontIndex = floor(phase), halfCell = phase - frontIndex - 0.5;
  float ampThis = surfFrontAmp(worldXZ, frontIndex);
  if (abs(halfCell) <= SURF_EDGE_BLEND_START) return ampThis;
  return mix(ampThis, surfFrontAmp(worldXZ, frontIndex + sign(halfCell)), 0.5 * smoothstep(SURF_EDGE_BLEND_START, 0.5, abs(halfCell))); }
SurfFrontTerms surfComputeFrontTerms(float setAmp, float phase, float depth, float tanBeta){ SurfFrontTerms t;
  float L = max(uSurfWavelength, SURF_MIN_WAVELENGTH), f = fract(phase);
  t.setAmp = setAmp;
  float d = max(depth, SURF_MIN_DEPTH), deepHeight = uSurfAmplitude * t.setAmp;
  t.breakType = surfBreakerWeights(surfIribarren(tanBeta, deepHeight));
  float green = min(pow(max(uSurfBandDepth, d) / d, SURF_GREEN_EXPONENT), max(uSurfGreens, SURF_MIN_GREENS));
  float H = uSurfAmplitude * t.setAmp * green, capH = surfGamma(tanBeta) * d;
  t.overCap = H / max(capH, SURF_CAP_EPSILON);
  t.cresting = smoothstep(SURF_CRESTING_START, SURF_CRESTING_END, t.overCap);
  t.broken = smoothstep(SURF_BROKEN_START, SURF_BROKEN_END, t.overCap) * (1.0 - t.breakType.z);
  t.height = min(H, capH);
  // A cell runs from half a spacing ahead of its crest to half a spacing behind. The tail there is not 0 yet, and it is another wave's
  // on the far side: the distance levels off towards the edge (no crease) and what is one-sided fades out (no step). The package
  // lets them meet as they are, which draws a stepped line behind each wave.
  float across = f - 0.5, toEdge = max(0.0, (abs(across) - 0.5 + SURF_CELL_JOIN) / SURF_CELL_JOIN);
  t.join = 1.0 - toEdge * toEdge * (3.0 - 2.0 * toEdge);
  t.fromCrest = across * L;                                             // metres from the crest, + = offshore side
  t.dAcross = t.fromCrest - sign(across) * 0.5 * SURF_CELL_JOIN * toEdge * toEdge * L;
  float lean = uSurfLean * t.height * t.cresting * t.join;
  t.dAcross += lean * exp(-abs(t.dAcross) / (SURF_LEAN_REACH_FRACTION * L));
  t.faceLen = SURF_FACE_FRACTION * L; t.backLen = SURF_BACK_FRACTION * L;
  float faceSharpen = mix(1.0, SURF_PLUNGE_FACE_SHARPEN, t.breakType.y * t.cresting);
  float profLen = (t.dAcross < 0.0) ? t.faceLen * faceSharpen : t.backLen;
  float sechTerm = 1.0 / cosh(min(abs(t.dAcross) / profLen, SURF_SECH_ARG_MAX)); t.profile = sechTerm * sechTerm * t.join;
  t.boreSech = 1.0 / cosh(min(abs(t.dAcross) / (t.backLen * SURF_BORE_WIDTH_FACTOR), SURF_SECH_ARG_MAX));
  t.boreAmp = mix(t.height, SURF_BORE_STABLE_GAMMA * d, t.broken);
  return t; }
// Metres the breaking crest is thrown shoreward of its base: a narrow lobe on the crest while it curls, gone once it is a bore.
float surfFrontThrow(SurfFrontTerms t){ float face = t.faceLen * mix(1.0, SURF_PLUNGE_FACE_SHARPEN, t.breakType.y * t.cresting);
  float reach = uSurfCrestThrow * t.height * t.cresting * (1.0 - t.broken) * mix(SURF_THROW_SPILLING, 1.0, t.breakType.y) * (1.0 - t.breakType.z);
  return min(reach, SURF_THROW_MAX_FACES * face) * t.profile * t.profile; }
float surfFrontHeightFromTerms(SurfFrontTerms t){ return mix(t.height * t.profile, t.boreAmp * t.boreSech, t.broken); }
struct SurfFrontFoam { float whitewash; float breaker; float lipShape; float trailAge; float carry; };
// Foam-side signals of one front (render-only): broken bore + trailing deposit + plunge splash-down, the cresting lip, small-wave foam.
SurfFrontFoam surfFrontFoamFromTerms(SurfFrontTerms t){ SurfFrontFoam foam;
  float trailLen = t.backLen * mix(1.0, SURF_PLUNGE_TRAIL_NARROW, t.breakType.y) * max(uSurfFoamTrailLength, 0.05);
  float trail = (t.dAcross > 0.0) ? exp(-t.dAcross / trailLen) * t.join : 0.0;
  float whitewash = t.broken * max(t.boreSech * uSurfFoamBoreGain, SURF_TRAIL_BASE_WEIGHT * trail * uSurfFoamTrailGain) * clamp(t.setAmp, 0.0, 1.0) * (1.0 + SURF_PLUNGE_WHITEWASH_GAIN * t.breakType.y);
  float landing = t.breakType.y * t.cresting * (1.0 - t.broken) * clamp(t.setAmp, 0.0, 1.0) * exp(-abs(t.dAcross + SURF_PLUNGE_LANDING_AHEAD * t.faceLen) / max(SURF_PLUNGE_LANDING_WIDTH * t.faceLen, 1e-3));
  foam.whitewash = clamp(whitewash + landing * SURF_PLUNGE_LANDING_FOAM, 0.0, 1.0);
  float smallTail = (t.dAcross > 0.0) ? exp(-t.dAcross / max(t.backLen, 1e-3)) * t.join : 0.0;
  float smallWaveFoam = clamp(t.setAmp, 0.0, 1.0) * max(t.profile, smallTail) * (1.0 - t.broken) * uSurfSmallWaveFoam;
  foam.whitewash = clamp(foam.whitewash + smallWaveFoam, 0.0, 1.0);
  float lipProfile = pow(t.profile, mix(1.0, SURF_PLUNGE_BREAKER_WIDEN, t.breakType.y));
  foam.lipShape = lipProfile * (1.0 + SURF_PLUNGE_BREAKER_GAIN * t.breakType.y) * (1.0 - t.breakType.z);
  foam.breaker = t.cresting * (1.0 - t.broken) * foam.lipShape;
  // Seconds since the last crest passed. Ahead of a crest that is the previous one, so the age runs on across the cell edge and
  // resets only on the face, under fresh foam (the package resets it at the cell edge, a hard line once foamTrailDissolve is on).
  float spacing = max(uSurfWavelength, SURF_MIN_WAVELENGTH);
  float behindCrest = (t.dAcross > 0.0) ? t.fromCrest : (t.fromCrest + spacing) * (1.0 - smoothstep(-SURF_AGE_RESET_FACES * t.faceLen, 0.0, t.dAcross));
  foam.trailAge = t.broken * behindCrest * (max(uSurfPeriod, SURF_MIN_PERIOD) / spacing);
  // Shoreward drag of the floating foam: it rises with the face, peaks at the crest and relaxes over the back, back to 0 before the
  // next front, so the pattern rides each wave with no phase reset.
  float dragSpan = t.dAcross / ((t.dAcross < 0.0) ? t.faceLen : t.backLen);
  foam.carry = uSurfFoamCarry * exp(-dragSpan * dragSpan) * t.join * max(t.cresting, t.broken) * clamp(t.setAmp, 0.0, 1.0);
  return foam; }
struct SurfWaveSample { float height; float crestThrow; vec2 slopeXZ; float whitewash; float front; float breaker; float mask; float overCap; float lipShape; float trailAge; float carry; };
SurfWaveSample surfWaveSampleInert(){ SurfWaveSample o; o.height = 0.0; o.crestThrow = 0.0; o.slopeXZ = vec2(0.0); o.whitewash = 0.0; o.front = 0.0; o.breaker = 0.0; o.mask = 0.0; o.overCap = 0.0; o.lipShape = 0.0; o.trailAge = 0.0; o.carry = 0.0; return o; }
// Where the front layer owns the surface: fronts develop over the band depth, inside the field, on exposed coasts; the field
// mask adds the waterline wet fade so fronts run nearly onto the sand.
// The ownership mask has no waterline fade: it tells the open-sea foam where to stand down, right up to the sand.
float surfOwnershipMask(float depth, vec2 toShore, float influence){ float band = max(uSurfBandDepth, SURF_MIN_BAND_DEPTH);
  return uSurfActive * (1.0 - smoothstep(SURF_NEAR_FADE * band, band, max(depth, 0.0))) * influence * surfExposure(toShore); }
float surfFieldMask(float depth, vec2 toShore, float influence){
  return surfOwnershipMask(depth, toShore, influence) * smoothstep(SURF_WET_FADE_LO, SURF_WET_FADE_HI, depth); }
// Evaluate the breaker-front layer at one world xz from the substrate samples (EvaluateSurfWaves).
SurfWaveSample evaluateSurfWaves(vec2 worldXZ, float depth, float sdfDist, vec2 toShore, float tanBeta, float influence, float time){
  SurfWaveSample o = surfWaveSampleInert(); if (uSurfActive < 0.5 || influence <= SURF_MIN_INFLUENCE) return o;
  float exposure = surfExposure(toShore), mask = surfFieldMask(depth, toShore, influence);
  // standing lace hugging the waterline, segmented like the crests, breathing with the fronts
  float lace = (1.0 - smoothstep(0.2, 1.8, max(depth, 0.0))) * smoothstep(-0.35, -0.05, depth) * uSurfWaterlineFoam * influence * exposure;
  if (lace > SURF_MIN_INFLUENCE) { float lacePhase = time / max(uSurfPeriod, SURF_MIN_PERIOD) - 0.5, laceIndex = floor(lacePhase);
    lace *= mix(surfCrestFactor(worldXZ, laceIndex), surfCrestFactor(worldXZ, laceIndex + 1.0), smoothstep(0.0, 1.0, lacePhase - laceIndex)); }
  if (mask <= SURF_MIN_INFLUENCE && lace <= SURF_MIN_INFLUENCE) return o;
  float s = max(sdfDist, 0.0);
  float phase = surfFrontPhase(surfWarpDistance(s), time), setAmp = surfPhaseAmp(worldXZ, phase);
  SurfFrontTerms terms = surfComputeFrontTerms(setAmp, phase, depth, tanBeta);
  SurfFrontFoam frontFoam = surfFrontFoamFromTerms(terms);
  float frontHeight = surfFrontHeightFromTerms(terms);
  SurfFrontTerms next = surfComputeFrontTerms(setAmp, surfFrontPhase(surfWarpDistance(s + SURF_SLOPE_EPSILON), time), depth, tanBeta);
  float crestThrow = surfFrontThrow(terms), stretch = 1.0 - mask * (surfFrontThrow(next) - crestThrow) / SURF_SLOPE_EPSILON;
  float dhds = (surfFrontHeightFromTerms(next) - frontHeight) / (SURF_SLOPE_EPSILON * max(stretch, SURF_THROW_MIN_STRETCH));
  o.height = frontHeight * mask; o.crestThrow = crestThrow * mask; o.slopeXZ = -toShore * (dhds * mask);
  o.front = frontFoam.whitewash * mask; o.whitewash = clamp(o.front + lace, 0.0, 1.0); o.breaker = clamp(frontFoam.breaker * mask, 0.0, 1.0);
  o.mask = mask; o.overCap = terms.overCap; o.lipShape = frontFoam.lipShape * mask; o.trailAge = frontFoam.trailAge; o.carry = frontFoam.carry * mask;
  return o; }
// The last crest to pass a point, for effects thrown off it: age in seconds, height in metres, strength of the break (0..1), speed (m/s).
struct SurfCrest { float age; float height; float strength; float speed; };
SurfCrest surfLastCrest(vec2 worldXZ, float depth, float sdfDist, vec2 toShore, float tanBeta, float influence, float time){
  SurfCrest o; o.age = 0.0; o.height = 0.0; o.strength = 0.0; o.speed = 0.0;
  float mask = (uSurfActive < 0.5) ? 0.0 : surfFieldMask(depth, toShore, influence); if (mask <= SURF_MIN_INFLUENCE) return o;
  float T = max(uSurfPeriod, SURF_MIN_PERIOD), L = max(uSurfWavelength, SURF_MIN_WAVELENGTH);
  float sincePhase = surfFrontPhase(surfWarpDistance(max(sdfDist, 0.0)), time) - 0.5, crestIndex = floor(sincePhase);
  SurfFrontTerms t = surfComputeFrontTerms(surfFrontAmp(worldXZ, crestIndex), 0.5, depth, tanBeta);
  o.age = (sincePhase - crestIndex) * T; o.speed = L / T; o.height = surfFrontHeightFromTerms(t) * mask;
  o.strength = t.cresting * (1.0 - SURF_BORE_CALM * t.broken) * (1.0 - t.breakType.z) * mask;
  return o; }
// The highest the sea can reach up the beach: beyond it, no wave or swash needs evaluating.
float surfReachLimit(){ return uSurfAmplitude * max(SURF_RUNUP_XI_CAP * SURF_SURGE_RUNUP_BOOST * uSurfSwashAmplitude, max(uSurfGreens, SURF_MIN_GREENS)); }
// Ambient swell / FFT fade where the fronts own the surface (the anti-double-crest "replace" rule).
float surfAmbientWeight(float surfMask){ return 1.0 - surfMask * clamp(uSurfAmbientFade, 0.0, 1.0); }
// Swash is a BEACH process: a film only runs up a slope gentle enough to hold it (feathered cap, no contour line).
float surfSwashSlopeGate(float tanBeta){ float slopeFalloff = max(uSurfSwashMaxSlopeTan * (1.0 - SURF_SWASH_SLOPE_FEATHER), 1e-4);
  return smoothstep(0.0, 1.0, clamp((uSurfSwashMaxSlopeTan - tanBeta) / slopeFalloff, 0.0, 1.0)); }
// The front field evaluated at the waterline: x = the film's current reach above the still level (m), y = the drying wet level
// (this cycle's film or the previous one's, decaying with the dry time). Fully analytic, no state.
vec2 evaluateSurfSwash(vec2 worldXZ, vec2 toShore, float tanBeta, float influence, float time){
  influence *= surfSwashSlopeGate(tanBeta);
  if (uSurfActive < 0.5 || influence <= SURF_MIN_INFLUENCE || uSurfSwashAmplitude <= 0.0) return vec2(0.0);
  float T = max(uSurfPeriod, SURF_MIN_PERIOD), phase = time / T, arrivalIndex = floor(phase - 0.5), f = fract(phase - 0.5);   // f = 0: crest arrival
  float exposure = surfExposure(toShore);
  float deepHeight = uSurfAmplitude * surfSetAmp(arrivalIndex) * surfCrestFactor(worldXZ, arrivalIndex);
  float xi = surfIribarren(tanBeta, deepHeight), surge = surfBreakerWeights(xi).z;
  float run = min(xi, SURF_RUNUP_XI_CAP) * deepHeight * uSurfSwashAmplitude * mix(1.0, SURF_SURGE_RUNUP_BOOST, surge) * influence * exposure;   // Hunt (1959) run-up
  float upDown = (f < SURF_SWASH_UPRUSH) ? smoothstep(0.0, SURF_SWASH_UPRUSH, f) : 1.0 - smoothstep(SURF_SWASH_UPRUSH, 1.0, f);
  float swashLevel = run * upDown;
  float deepHeightPrev = uSurfAmplitude * surfSetAmp(arrivalIndex - 1.0) * surfCrestFactor(worldXZ, arrivalIndex - 1.0);
  float xiPrev = surfIribarren(tanBeta, deepHeightPrev);
  float runPrev = min(xiPrev, SURF_RUNUP_XI_CAP) * deepHeightPrev * uSurfSwashAmplitude * mix(1.0, SURF_SURGE_RUNUP_BOOST, surfBreakerWeights(xiPrev).z) * influence * exposure;
  float dryTime = (uWetDryTimeSeconds > 0.0) ? uWetDryTimeSeconds : SURF_DEFAULT_DRY_SECONDS, tau = dryTime / SURF_DRY_TIME_CONSTANTS;
  float thisCycleWet = (f < SURF_SWASH_UPRUSH) ? swashLevel : run * exp(-((f - SURF_SWASH_UPRUSH) * T) / tau);
  float prevCycleWet = runPrev * exp(-((f + 1.0 - SURF_SWASH_UPRUSH) * T) / tau);
  return vec2(swashLevel, max(thisCycleWet, prevCycleWet)); }
// Film top above the mean level for a beach point (WaterSurfaceVertStage): the surface hugs the sand (3 cm proud) wherever the
// swash has recently reached, flattening into the wet-line plateau; the caller SmoothMax-es its wave height onto it.
float surfFilmTop(float beachRise, float wetLevel){ return smoothMin(beachRise, wetLevel, SURF_FILM_BLEND) + SURF_FILM_THICKNESS; }
#endif`;

// Publish the knobs (WaterShoreDepthField.WriteUniforms): swellHeight = the analytic swell height knob (SurfAmplitudeEffective
// floors the front amplitude at it), windHeadingRad = the sea's travel heading, shore = the shore settings (compression / Green's
// cap are shared with the shoal transform). Returns the effective front wavelength (the shore compression reach is derived from it).
export function applySurf(u, s, swellHeight, windHeadingRad, shore) {
  const period = Math.max(s.period, SURF_MIN_PERIOD);
  const wavelength = s.wavelengthAuto
    ? THREE.MathUtils.clamp(
        SURF_AUTO_WAVELENGTH_FRACTION * SURF_DEEPWATER_LENGTH_COEF * period * period,
        SURF_WAVELENGTH_MIN,
        SURF_WAVELENGTH_MAX,
      )
    : s.wavelength;
  u.uSurfActive.value = s.on && shore.on ? 1 : 0;
  u.uSurfAmplitude.value = Math.max(s.amplitude, swellHeight);
  u.uSurfWavelength.value = wavelength;
  u.uSurfPeriod.value = s.period;
  u.uSurfBandDepth.value = s.bandDepth;
  u.uSurfSetStrength.value = s.setStrength;
  u.uSurfLean.value = s.lean;
  u.uSurfCrestThrow.value = s.crestThrow;
  u.uSurfCompression.value = shore.compression;
  u.uSurfGreens.value = shore.greens;
  u.uSurfAmbientFade.value = s.ambientFade;
  u.uSurfWaterlineFoam.value = s.waterlineFoam;
  u.uSurfLastingFoam.value = s.lastingFoam;
  u.uSurfLastingSeconds.value = s.lastingSeconds;
  u.uSurfBeachFoam.value = s.beachFoam;
  u.uSurfRockFoam.value = s.rockFoam;
  u.uSurfSmallWaveFoam.value = s.smallWaveFoam;
  u.uSurfCrestLength.value = s.crestLength;
  u.uSurfCrestVariation.value = s.crestVariation;
  u.uSurfCrestPersistence.value = s.crestPersistence;
  u.uSurfDirectionality.value = s.directionality;
  u.uSurfWindDirXZ.value.set(Math.cos(windHeadingRad), Math.sin(windHeadingRad));
  u.uSurfFoamStrength.value = s.foamStrength;
  u.uSurfFoamFeather.value = s.foamFeather;
  u.uSurfFoamTileSize.value = s.foamTileSize;
  u.uSurfFoamColor.value.set(s.foamColor);
  u.uSurfFoamOpacity.value = s.foamOpacity;
  u.uSurfFoamCrestCap.value = s.foamCrestCap;
  u.uSurfFoamBoreGain.value = s.foamBoreGain;
  u.uSurfFoamTrailGain.value = s.foamTrailGain;
  u.uSurfFoamTrailLength.value = s.foamTrailLength;
  u.uSurfFoamTrailDissolve.value = s.foamTrailDissolve;
  u.uSurfFoamRelief.value = s.foamRelief;
  u.uSurfFoamCarry.value = s.foamCarry;
  u.uSurfSwashAmplitude.value = s.swashAmplitude;
  u.uSurfSwashMaxSlopeTan.value = Math.min(
    Math.tan(THREE.MathUtils.degToRad(s.swashMaxSlopeDeg)),
    SWASH_MAX_SLOPE_TAN_CEILING,
  );
  u.uWetDryTimeSeconds.value = s.dryTimeSeconds;
  u.uSurfSwashFoam.value = s.swashFoam;
  u.uSurfSwashFoamWidth.value = s.swashFoamWidth;
  u.uSurfSwashFoamDissolve.value = s.swashFoamDissolve;
  return wavelength;
}
// The master surf beat: the wave clock wrapped to SURF_BEAT_WRAP_FRONTS front periods (WaterVolume.SurfBeatTime), so the
// per-front hashes wrap seamlessly instead of the float phase losing precision over hours.
export function setSurfTime(uniforms, waveTime, period) {
  const wrap = Math.max(period, SURF_MIN_PERIOD) * SURF_BEAT_WRAP_FRONTS;
  uniforms.uSurfBeatTime.value = waveTime - wrap * Math.floor(waveTime / wrap);
}
