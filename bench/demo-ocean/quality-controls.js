import {WATER_QUALITY_MODES} from '../../src/water/index.js';

const TARGETS = [30, 40, 50];

// resize: called when the picture's size has to follow a change of mode.
export function qualityControls(gui, quality, resize) {
  const folder = gui.addFolder('Quality');
  folder.add(quality, 'mode', WATER_QUALITY_MODES).name('Picture').onChange(resize);
  folder.add(quality, 'targetFps', TARGETS).name('Hold · fps');
  return folder;
}
