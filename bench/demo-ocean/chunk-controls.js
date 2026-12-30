import {CHUNK_DEFAULTS, CHUNK_SHAPES} from '../../src/water/index.js';

// One block of water that can be shown, shaped and filled. place: {position} in the world, metres.
export function chunkControls(gui, chunks, place) {
  const folder = gui.addFolder('Water chunk'), state = {...CHUNK_DEFAULTS, ...place, show: false};
  let chunk = null;
  const change = () => {
    const {show, ...settings} = state;
    if (!show) { chunk?.dispose(); chunk = null; } else if (chunk) chunk.apply(settings); else chunk = chunks.add(settings);
  };
  folder.add(state, 'show').name('Show').onChange(change);
  folder.add(state, 'shape', CHUNK_SHAPES).name('Shape').onChange(change);
  for (const [key, min, max, step, label] of [['fill', 0, 1, .01, 'Full'], ['waves', 0, 3, .05, 'Waves'], ['waveScale', 1, 8, .1, 'Waves smaller'], ['density', 0, 4, .05, 'Density'], ['reflection', 0, 2, .05, 'Reflection']])
    folder.add(state, key, min, max, step).name(label).onChange(change);
  folder.close();
}
