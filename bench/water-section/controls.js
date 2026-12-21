// The Water section page's own controls: what goes in and out of the section, and what the simulation reads back.
// The water's look, the splash and the spray keep their panels from the Water and Particles pages.
const LITRES = 1000;   // per m3

// The stand-in creature: its float and drag keep the labels and ranges of the Ocean coast demo's buoyancy panel.
export function critterControls(gui, critter) {
  const folder = gui.addFolder('Critter');
  folder.add(critter, 'drop').name('Drop it over the pond');
  folder.add(critter.settings, 'buoyancy', 0, 6, .05).name('Float strength').onChange(critter.apply);
  folder.add(critter.settings, 'waterLinearDamping', 0, 8, .05).name('Linear damping').onChange(critter.apply);
  folder.add(critter.settings, 'swim', 0, 40, .5).name('Swim push · m/s²');
  folder.add(critter.settings, 'wake', 0, 3, .05).name('Wake ×');
  return folder;
}

// state: {tap, drain} in L/s. actions: {label: function}. Returns {folder, refresh()}: refresh rewrites the readings.
export function sectionControls(gui, {state, section, stream, sea, pond, pool, cistern, spill, pipe, gate, quality, setQuality, surfaces, actions}) {
  const folder = gui.addFolder('Section · volumes and fall');
  folder.add({quality: 'high'}, 'quality', Object.keys(quality)).name('Quality').onChange(setQuality);
  folder.add({surfaces: surfaces.value}, 'surfaces', surfaces.choices).name('Surfaces (reloads)').onChange(surfaces.set);
  folder.add(state, 'tap', 0, 600, 5).name('Stream source · L/s');
  folder.add(state, 'drain', 0, 600, 5).name('Drain from the pool · L/s');
  folder.add(sea, 'level', -1.5, .3, .01).name('Sea level (tide) · m');
  folder.add(sea.settings, 'swell', 0, .4, .01).name('Swell · m');
  folder.add(state, 'gate', 0, 1, .05).name('Pipe gate (the plate opens it too)');
  for (const [name, action] of Object.entries(actions)) folder.add({[name]: action}, name);
  const reading = {fps: 0, stream: '', pond: 0, pool: 0, cistern: 0, pipe: 0, goal: '', fall: 0, air: 0, ground: 0, sea: 0, total: 0, balance: 0};
  folder.add(reading, 'fps').name('Frame rate · fps').disable().listen();
  folder.add(reading, 'stream').name('Stream · depth, speed').disable().listen();
  folder.add(reading, 'pond').name('Pond level · m').disable().listen();
  folder.add(reading, 'pool').name('Pool level · m').disable().listen();
  folder.add(reading, 'cistern').name('Cistern level · m').disable().listen();
  folder.add(reading, 'pipe').name('Through the pipe · L/s').disable().listen();
  folder.add(reading, 'goal').name('Goal · fill the cistern').disable().listen();
  folder.add(reading, 'fall').name('Over the sill · L/s').disable().listen();
  folder.add(reading, 'air').name('In the air · L').disable().listen();
  folder.add(reading, 'ground').name('Through the dug ground · L/s').disable().listen();
  folder.add(reading, 'sea').name('Gone to the sea · m³').disable().listen();
  folder.add(reading, 'total').name('Water in the section · m³').disable().listen();
  folder.add(reading, 'balance').name('Made or lost · mL').disable().listen();
  const round = (value, digits) => Number(value.toFixed(digits));
  return {
    folder,
    refresh(fps) {
      if (Number.isFinite(fps)) reading.fps = Math.round(fps);
      reading.stream = `${round(stream.depth * 100, 1)} cm, ${round(stream.speed, 2)} m/s`;
      reading.pond = round(pond.level, 3); reading.pool = round(pool.level, 3);
      reading.cistern = round(cistern.level, 3); reading.pipe = round(pipe.rate * LITRES, 1);
      reading.goal = gate.puzzle.solved ? 'solved' : Math.round(gate.puzzle.progress * 100) + ' %';
      reading.fall = round(spill.rate * LITRES, 1); reading.air = round(spill.inFlight * LITRES, 1);
      reading.ground = round((section.flood?.rate ?? 0) * LITRES, 1);
      reading.sea = round(sea.taken, 3);
      reading.total = round(section.volume, 3); reading.balance = round(section.balance * LITRES * LITRES, 3);
    },
  };
}
