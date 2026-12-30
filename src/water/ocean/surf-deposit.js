// Shore foam that outlives its wave: the breaking fronts and the swash lay it into the sim window's foam field, where it thins
// out over several waves. Port of the surf injection in WaterSim.compute's Foam kernel. The wake owns the field's r channel;
// this owns g (lasting surf foam, 0..1) and b (1 once a texel has been filled, 0 for ground the window has just scrolled onto).
import * as THREE from 'three';
import {QV, createPass, createTargetScope} from './passes.js';
import {FFT_SAMPLE_GLSL} from './fft.js';

const STEP_SECONDS = 1 / 30;       // the foam changes slowly: half the frames are enough
const MAX_STEP_SECONDS = 0.25;     // after a pause, no more than this is made up at once

export function createSurfDeposit(fft, simWindow) {
  const pass = createPass(fft.renderer), scope = createTargetScope(fft.renderer);
  const material = new THREE.ShaderMaterial({
    vertexShader: QV, depthTest: false, depthWrite: false,
    uniforms: {...fft.uniforms, tFoam: {value: null}, uSimCenter: simWindow.uniforms.uSimCenter, uSimHalf: simWindow.uniforms.uSimHalf, uStep: {value: 0},
      tSolid: simWindow.obstacles.tObstacleSolid, uStillOn: simWindow.obstacles.uStillOn},
    fragmentShader: /* glsl */ `
    ${FFT_SAMPLE_GLSL}
    #define DENSE_DECAY_GAIN 3.0        // thick foam collapses this much faster than thin lace
    #define DENSE_FROM 0.35
    #define DENSE_FULL 0.9
    #define SWASH_ONSET 0.08            // share of the period over which the backwash starts leaving foam
    #define SWASH_BAND 0.06             // m of rise around the film's edge where it is left
    #define SWASH_SHEET_SHARE 0.4       // foam left all over the drained sand, next to the line at the top of the run
    #define UPRUSH_RINSE_RATE 4.0       // per second: a new swash lifts the old foam off the sand
    #define COLLAR_NEAR 0.45            // m from a rock the water is white, and where that ends
    #define COLLAR_FAR 1.1
    #define COLLAR_TAPS 8
    #define STREAK_LENGTH 3.6           // m of foam drawn out behind it by the running water
    #define STREAK_TAPS 7
    #define WASH_IN_SECONDS 1.6         // the water runs up the beach this long after a crest, then back
    #define CHURN_SECONDS 1.8           // a crest keeps the water white around a rock this long
    #define CHURN_IDLE 0.45             // share left between two crests
    varying vec2 vUv; uniform sampler2D tFoam, tSolid; uniform float uStillOn; uniform vec2 uSimCenter; uniform float uSimHalf, uStep;
    float rockAt(vec2 uv) { return texture2D(tSolid, vec2(uv.x, 1.0 - uv.y)).g; }
    // Foam a fixed rock makes here, 0..1: a collar against it, and streaks off its two sides along the running water.
    float rockFoam(vec2 xz, ShoreData shore, float filmDepth) {
      float metre = 0.5 / uSimHalf, collar = 0.0, streak = 0.0;
      for (int i = 0; i < COLLAR_TAPS; i++) { float a = float(i) * 6.2831853 / float(COLLAR_TAPS);
        vec2 way = vec2(cos(a), sin(a)) * metre;
        collar += rockAt(vUv + way * COLLAR_NEAR) + 0.6 * rockAt(vUv + way * COLLAR_FAR); }
      shore.surf = shore.influence;   // the crest as it hits the rock, not as the calm behind it gets it
      SurfCrest crest = surfLastCrestAt(xz, shore);
      bool afloat = shore.depth > 0.0;
      vec2 landward = shore.toShore * (shore.sdfDist < 0.0 ? -1.0 : 1.0);
      bool washIn = afloat ? crest.age < WASH_IN_SECONDS : fract(uSurfBeatTime / max(uSurfPeriod, SURF_MIN_PERIOD) - 0.5) < SURF_SWASH_UPRUSH;
      vec2 run = washIn ? landward : -landward;
      for (int i = 1; i <= STREAK_TAPS; i++) { float t = float(i) / float(STREAK_TAPS), rock = rockAt(vUv - run * t * STREAK_LENGTH * metre);
        streak = max(streak, 4.0 * rock * (1.0 - rock) * (1.0 - t) + 0.5 * rock * (1.0 - t)); }
      if (max(collar, streak) <= 0.0) return 0.0;
      float churn = afloat ? max(CHURN_IDLE, smoothstep(0.05, 0.4, crest.height) * exp(-crest.age / CHURN_SECONDS)) : smoothstep(0.0, 0.05, filmDepth);
      return clamp(max(collar * 2.0 / float(COLLAR_TAPS), streak), 0.0, 1.0) * churn; }
    void main() {
      vec4 field = texture2D(tFoam, vUv);
      vec2 xz = uSimCenter + (vUv - 0.5) * 2.0 * uSimHalf;
      ShoreData shore = shoreSample(xz);
      float lasting = 0.0, beachRise = -shore.depth, filmDepth = 0.0;
      if (shore.influence > 0.0 && beachRise < surfReachLimit() && shore.depth < max(uSurfBandDepth, SURF_MIN_BAND_DEPTH)) {
        SurfWaveSample surf = surfSampleAt(xz, shore);
        float life = max(uSurfLastingSeconds, 0.1);
        float seed = surf.trailAge > 0.0 ? uSurfLastingFoam * exp(-surf.trailAge / life) : 0.0;
        lasting = field.b > 0.5 ? field.g : seed;
        lasting *= exp(-uStep / life * mix(1.0, DENSE_DECAY_GAIN, smoothstep(DENSE_FROM, DENSE_FULL, lasting)));
        lasting = max(lasting, clamp(surf.front * uSurfLastingFoam, 0.0, 1.0));
        if (beachRise > 0.0 && max(uSurfBeachFoam, uSurfRockFoam) > 0.0) {
          vec2 swash = evaluateSurfSwash(xz, shore.toShore, shore.slopeTan, shore.surf, uSurfBeatTime);
          filmDepth = max(swash.x - beachRise, 0.0);
          float phase = fract(uSurfBeatTime / max(uSurfPeriod, SURF_MIN_PERIOD) - 0.5);
          float draining = smoothstep(SURF_SWASH_UPRUSH, SURF_SWASH_UPRUSH + SWASH_ONSET, phase);
          if (beachRise < swash.x) lasting *= exp(-uStep * UPRUSH_RINSE_RATE * (1.0 - draining));
          float edge = clamp(1.0 - abs(beachRise - swash.x) / SWASH_BAND, 0.0, 1.0);
          float top = clamp(1.0 - abs(beachRise - swash.y) / SWASH_BAND, 0.0, 1.0) * (1.0 - smoothstep(SURF_SWASH_UPRUSH, SURF_SWASH_DEPOSIT_PEAK, phase));
          // the band is written on the dry side only: under water it would stand as a ring that never clears
          float drySide = clamp(beachRise / SWASH_BAND, 0.0, 1.0) * shore.surf * surfExposure(shore.toShore) * surfSwashSlopeGate(shore.slopeTan);
          lasting = max(lasting, uSurfBeachFoam * drySide * draining * max(edge * SWASH_SHEET_SHARE, top));
        }
        if (uStillOn > 0.5 && uSurfRockFoam > 0.0) lasting = max(lasting, uSurfRockFoam * rockFoam(xz, shore, filmDepth));
      }
      gl_FragColor = vec4(field.r, lasting, 1.0, 1.0);
    }`,
  });
  let owed = 0;
  return {
    step(dt) {
      owed += dt;
      if (owed < STEP_SECONDS) return;
      material.uniforms.uStep.value = Math.min(owed, MAX_STEP_SECONDS);
      owed = 0;
      material.uniforms.tFoam.value = simWindow.foam.read.texture;
      scope(() => pass.render(material, simWindow.foam.write));
      simWindow.foam.swap();
      simWindow.publish();
    },
    dispose() { pass.dispose(); material.dispose(); },
  };
}
