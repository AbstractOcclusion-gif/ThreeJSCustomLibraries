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
    uniforms: {...fft.uniforms, tFoam: {value: null}, uSimCenter: simWindow.uniforms.uSimCenter, uSimHalf: simWindow.uniforms.uSimHalf, uStep: {value: 0}},
    fragmentShader: /* glsl */ `
    ${FFT_SAMPLE_GLSL}
    #define DENSE_DECAY_GAIN 3.0        // thick foam collapses this much faster than thin lace
    #define DENSE_FROM 0.35
    #define DENSE_FULL 0.9
    #define SWASH_ONSET 0.08            // share of the period over which the backwash starts leaving foam
    #define SWASH_BAND 0.06             // m of rise around the film's edge where it is left
    #define SWASH_SHEET_SHARE 0.4       // foam left all over the drained sand, next to the line at the top of the run
    #define UPRUSH_RINSE_RATE 4.0       // per second: a new swash lifts the old foam off the sand
    varying vec2 vUv; uniform sampler2D tFoam; uniform vec2 uSimCenter; uniform float uSimHalf, uStep;
    void main() {
      vec4 field = texture2D(tFoam, vUv);
      vec2 xz = uSimCenter + (vUv - 0.5) * 2.0 * uSimHalf;
      ShoreData shore = shoreSample(xz);
      float lasting = 0.0, beachRise = -shore.depth;
      if (shore.influence > 0.0 && beachRise < surfReachLimit() && shore.depth < max(uSurfBandDepth, SURF_MIN_BAND_DEPTH)) {
        SurfWaveSample surf = surfSampleAt(xz, shore);
        float life = max(uSurfLastingSeconds, 0.1);
        float seed = surf.trailAge > 0.0 ? uSurfLastingFoam * exp(-surf.trailAge / life) : 0.0;
        lasting = field.b > 0.5 ? field.g : seed;
        lasting *= exp(-uStep / life * mix(1.0, DENSE_DECAY_GAIN, smoothstep(DENSE_FROM, DENSE_FULL, lasting)));
        lasting = max(lasting, clamp(surf.front * uSurfLastingFoam, 0.0, 1.0));
        if (beachRise > 0.0 && uSurfBeachFoam > 0.0) {
          vec2 swash = evaluateSurfSwash(xz, shore.toShore, shore.slopeTan, shore.influence, uSurfBeatTime);
          float phase = fract(uSurfBeatTime / max(uSurfPeriod, SURF_MIN_PERIOD) - 0.5);
          float draining = smoothstep(SURF_SWASH_UPRUSH, SURF_SWASH_UPRUSH + SWASH_ONSET, phase);
          if (beachRise < swash.x) lasting *= exp(-uStep * UPRUSH_RINSE_RATE * (1.0 - draining));
          float edge = clamp(1.0 - abs(beachRise - swash.x) / SWASH_BAND, 0.0, 1.0);
          float top = clamp(1.0 - abs(beachRise - swash.y) / SWASH_BAND, 0.0, 1.0) * (1.0 - smoothstep(SURF_SWASH_UPRUSH, SURF_SWASH_DEPOSIT_PEAK, phase));
          // the band is written on the dry side only: under water it would stand as a ring that never clears
          float drySide = clamp(beachRise / SWASH_BAND, 0.0, 1.0) * shore.influence * surfExposure(shore.toShore) * surfSwashSlopeGate(shore.slopeTan);
          lasting = max(lasting, uSurfBeachFoam * drySide * draining * max(edge * SWASH_SHEET_SHARE, top));
        }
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
