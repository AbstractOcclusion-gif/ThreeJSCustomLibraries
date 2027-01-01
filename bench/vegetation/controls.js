export function grassControls(gui, {settings, rebuild}) {
  const fg = gui.addFolder('Grass');
  fg.add(settings, 'clumps', 500, 60000, 500).onFinishChange(rebuild); fg.add(settings, 'radius', 10, 60, 1).onFinishChange(rebuild);
  fg.add(settings, 'size', .35, 2.5, .05).name('Clump size').onFinishChange(rebuild);
  fg.add(settings, 'sizeVariation', 0, 1, .01).name('Size variation').onFinishChange(rebuild);
  fg.addColor(settings, 'color').name('Meadow color').onFinishChange(rebuild);
  fg.addColor(settings, 'soilColor').name('Dry grass color').onFinishChange(rebuild);
  fg.add(settings, 'tintVariation', 0, 1, .01).name('Color variation').onFinishChange(rebuild);
  fg.add(settings, 'density', 0, 1, .01); fg.add(settings, 'lodDistance', 5, 80, 1); fg.add(settings, 'farDensity', 0, 1, .01); fg.add(settings, 'shadowDistance', 0, 60, 1); fg.add(settings, 'transmission', 0, 2, .01).name('backlight');
}

// The turf of a page. settings holds what the page lets its visitor set, and only those controls are made: kind (of kinds),
// rings (of ringSets), quality (of qualities, setQuality(mode) applies one), density (the share the quality holds), height,
// width, clumping, clumpSize, plants, plantDensity, horizon. rebuild: after a change that the turf is built again for.
export function turfControls(gui, {settings, kinds, ringSets, qualities, setQuality, rebuild}) {
  const ft = gui.addFolder('Turf'), has = key => key in settings;
  if (has('kind')) ft.add(settings, 'kind', kinds).name('Grass kind');
  if (has('rings')) ft.add(settings, 'rings', ringSets).name('Rings').onChange(rebuild);
  if (has('quality')) ft.add(settings, 'quality', qualities).name('Quality').onChange(setQuality);
  if (has('density')) ft.add(settings, 'density', 0, 1, .01).listen();
  if (has('height')) ft.add(settings, 'height', .1, 1.2, .01).name('Blade height · m').onFinishChange(rebuild);
  if (has('width')) ft.add(settings, 'width', .002, .02, .0005).name('Blade half width · m').onFinishChange(rebuild);
  if (has('clumping')) ft.add(settings, 'clumping', 0, 1, .01).name('Clumping').onFinishChange(rebuild);
  if (has('clumpSize')) ft.add(settings, 'clumpSize', .2, 1.5, .01).name('Clump size · m').onFinishChange(rebuild);
  if (has('plants')) ft.add(settings, 'plants').name('Plants, litter, stones').onChange(rebuild);
  if (has('plantDensity')) ft.add(settings, 'plantDensity', 0, 3, .05).name('Their density').onFinishChange(rebuild);
  if (has('horizon')) ft.add(settings, 'horizon').name('Hide behind hills');
  return ft;
}

export function plantControls(gui, {plants, interact, placeTrees, buildBushes, shapeTrees, rollBall, stress, slide}) {
  const fp = gui.addFolder('Plants');
  fp.add(plants, 'trees', 0, 60, 1).onFinishChange(placeTrees); fp.add(plants, 'bushes', 0, 120, 1).onFinishChange(buildBushes); fp.add(plants, 'gust', 0, 1, .01);
  fp.add(plants, 'treeWidth', .5, 1.8, .01).name('Crown width').onFinishChange(placeTrees);
  fp.add(plants, 'treeCrown', .4, 1.6, .01).name('Crown depth').onFinishChange(shapeTrees);
  fp.add(plants, 'asymmetry', 0, 1, .01).name('Lobe spread').onFinishChange(shapeTrees);
  const fi = gui.addFolder('Interact'); fi.add(interact, 'ballSpeed', 1, 15, .5); fi.add(interact, 'ballRadius', .4, 2.5, .1); fi.add({rollBall}, 'rollBall').name('roll the ball');
  fi.add(interact, 'recoverySeconds', .25, 8, .25).name('Grass recovery · s');
  fi.add({stress}, 'stress').name('Stress test · 8 balls');
  fi.add({slide}, 'slide').name('Slide a box');
}
