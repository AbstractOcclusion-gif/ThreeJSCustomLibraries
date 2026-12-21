import {
  jonswapOmni,
  peakAngularFrequency,
  GRAVITY,
  TWO_PI,
  deriveCascadeBands,
} from '../../src/water/ocean/fft-spectrum.js';

// Integrate the energy in log-spaced frequency bins. Keep phases fixed when
// wind changes so wave heights can be interpolated without sliding the crests.
export function makeBands() {
  const hash = (i) => {
    const f = Math.sin(i * 12.9898) * 43758.5453;
    return f - Math.floor(f);
  };
  function band(group, count, low, high, peak, stormPeak, sharpness, fan, seed, angle) {
    const waves = [];
    const ratio = (high / low) ** (1 / count);
    let variance = 0,
      stormVariance = 0;
    for (let i = 0; i < count; i++) {
      const length = high / ratio ** (i + 0.24 + 0.52 * hash(seed + i + 48));
      const k = TWO_PI / length;
      const power = jonswapOmni(k, peakAngularFrequency(peak), sharpness, 0) * k * k;
      const stormPower = jonswapOmni(k, peakAngularFrequency(stormPeak), sharpness, 0) * k * k;
      waves.push({
        k,
        length,
        group,
        angle: angle + fan * (2 * hash(i + seed) - 1),
        phase: TWO_PI * hash(i + seed + 16),
        omega: Math.sqrt(GRAVITY * k),
        gain: Math.sqrt(power),
        stormGain: Math.sqrt(stormPower),
      });
      variance += power;
      stormVariance += stormPower;
    }
    // Hs = 4 RMS. A sine contributes half its squared amplitude to variance.
    const norm = Math.sqrt(2 / variance) / 4;
    for (const w of waves) {
      w.gain *= norm;
      w.stormGain *= Math.sqrt(2 / stormVariance) / 4;
    }
    return waves;
  }
  return [
    ...band('wind', 10, 2.8, 82, 21, 61, 2.6, 0.89, 1, 0),
    ...band('swell', 6, 54, 222, 91, 149, 3, 0.44, 101, 0.36),
  ];
}
// The same irrational spacing as WebGPUWater's FFT cascades.
export const tileSizes = deriveCascadeBands(815, 4);

// Crossfade power, not wavelength. All phases stay continuous everywhere,
// even thousands of metres away from the origin.
export function waveGain(band, fraction) {
  return Math.sqrt(band.gain ** 2 * (1 - fraction) + band.stormGain ** 2 * fraction);
}
