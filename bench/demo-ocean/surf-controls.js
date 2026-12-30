import {SURF_DEFAULTS} from '../../src/water/index.js';

// Breaking waves and shoreline foam. Ranges follow the Unity package's Bed Depth settings.
// values: the settings the page gave setShore over the defaults.
export function surfControls(gui, ocean, spray, values) {
  const folder = gui.addFolder('Surf & shore foam'), surf = {...SURF_DEFAULTS, ...values};
  const change = () => ocean.setSurf(surf);
  for (const [name, ranges] of Object.entries({
    Waves: {amplitude: [0, 3, .05, 'Wave height · m'], period: [2, 30, .5, 'Period · s'], bandDepth: [.5, 20, .5, 'Starts at depth · m'],
      setStrength: [0, 1, .05, 'Wave sets'], crestLength: [10, 300, 5, 'Crest length · m'], crestVariation: [0, 1, .05, 'Gaps in crests'], lean: [0, 1, .05, 'Forward lean'], crestThrow: [0, 2, .05, 'Crest throw']},
    Foam: {foamStrength: [0, 2, .05, 'Amount'], foamCrestCap: [0, 2, .05, 'On the crest'], foamTrailLength: [.2, 3, .05, 'Trail length'],
      foamTrailDissolve: [0, 20, .5, 'Breaks into holes · s'], foamRelief: [0, 3, .05, 'Relief'], foamCarry: [0, 4, .1, 'Carried by waves · m'],
      waterlineFoam: [0, 2, .05, 'Along the waterline'], lastingFoam: [0, 1, .05, 'Left behind'], lastingSeconds: [1, 40, 1, 'Lasts · s'], foamTileSize: [.5, 30, .5, 'Pattern size · m'], foamFeather: [.01, 1, .01, 'Softness']},
    Swash: {swashAmplitude: [0, 3, .05, 'Run-up'], swashFoam: [0, 2, .05, 'Foam amount'], swashFoamWidth: [.02, 1, .01, 'Foam width · m'],
      swashFoamDissolve: [0, 1, .05, 'Dissolve'], beachFoam: [0, 1, .05, 'Left on the sand'], rockFoam: [0, 1, .05, 'Around rocks'], dryTimeSeconds: [1, 20, .5, 'Sand dries in · s']},
  })) {
    const group = folder.addFolder(name);
    for (const [key, [min, max, step, label]] of Object.entries(ranges)) group.add(surf, key, min, max, step).name(label).onChange(change);
  }
  if (spray) {
    const group = folder.addFolder('Spray');
    for (const [key, max, step, label] of [['amount', 2, .05, 'Amount'], ['size', 3, .05, 'Size'], ['distance', 400, 10, 'Distance · m']])
      group.add(spray.settings, key, 0, max, step).name(label).onChange(() => spray.apply());
  }
  folder.close();
}
