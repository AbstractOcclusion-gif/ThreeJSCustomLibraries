import {RIVER_FIELDS} from '../../src/water/river/index.js';

// settings: the river's own. ground: {slope, bumps}. parts: what is drawn. rebuild runs when a slider is let go.
export function riverControls(gui, {settings, ground, parts, rebuild, show}) {
  const shape = gui.addFolder('River');
  for (const [name, {label, min, max, step}] of Object.entries(RIVER_FIELDS)) shape.add(settings, name, min, max, step).name(label).onFinishChange(rebuild);
  const land = gui.addFolder('Ground');
  land.add(ground, 'slope', .005, .35, .005).name('Fall over run').onFinishChange(rebuild);
  land.add(ground, 'bumps', 0, 3, .1).name('Bumps across its way · m').onFinishChange(rebuild);
  const drawn = gui.addFolder('Drawn');
  drawn.add(parts, 'surface').name('Moving surface').onChange(show);
  drawn.add(parts, 'rocks').name('Rocks').onChange(show);
  drawn.add(parts, 'cascades').name('Falling sheets').onChange(show);
}
