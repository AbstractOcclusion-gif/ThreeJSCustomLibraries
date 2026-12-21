// Both the full FFT panel and the flight panel use the same metre ranges.
export function waveHeightControls(folder, state, change) {
  folder.add(state, 'significantWaveHeight', 0, 6, 0.05).name('Significant wave height · m').onChange(change);
  folder.add(state, 'swellHeight', 0, 4, 0.05).name('Swell height · m').onChange(change);
  folder.add(state, 'aperiodic').name('Reduce tile repetition').onChange(change);
}
