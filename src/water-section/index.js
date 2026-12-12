// Water section: water as volumes in a side-on section of the world (x along, y up, `thickness` m deep across it).
// Basins hold it, spills and pipes carry it from one to the next (each with a gate), and a ledger shows that none is made or lost on the way.
// Pure simulation, no Three: a host draws it with the water module's surfaces and sends its splashes to the particles.
import {createBasin} from './basin.js';
import {createSpill} from './spill.js';
import {createPipe} from './pipe.js';
import {createDrops} from './drops.js';
import {createBreaches} from './breach.js';

export {BASIN_DEFAULTS} from './basin.js';
export {createSoil, SOIL_DEFAULTS} from './soil.js';
export {DROP_DEFAULTS} from './drops.js';

const number = (label, min, max, step) => Object.freeze({label, min, max, step});
export const WATER_SECTION_DEFAULTS = Object.freeze({
  thickness: 1,    // m of water across the section: turns the areas of the section into volumes
  gravity: 9.81,   // m/s2
});
export const WATER_SECTION_FIELDS = Object.freeze({
  thickness: number('Thickness · m', .01, 100, .01),
  gravity: number('Gravity · m/s²', .1, 30, .01),
});
export function validateWaterSection(settings) {
  for (const [key, {min, max}] of Object.entries(WATER_SECTION_FIELDS)) {
    const value = settings[key];
    if (!Number.isFinite(value) || value < min || value > max) throw new RangeError(`Invalid water section setting: ${key}`);
  }
}

export function createWaterSection(overrides = {}) {
  const unknown = Object.keys(overrides).filter(key => !(key in WATER_SECTION_DEFAULTS));
  if (unknown.length) throw new Error('Unknown water section setting: ' + unknown.join(', '));
  const settings = Object.freeze({...WATER_SECTION_DEFAULTS, ...overrides});
  validateWaterSection(settings);
  const basins = [], spills = [], pipes = [], breaches = [], ids = new Set();
  let drops = null;
  let started = 0, poured = 0, drained = 0;
  function claim(id) {
    if (typeof id !== 'string' || !id) throw new TypeError('A water section part needs an id');
    if (ids.has(id)) throw new Error('Duplicate water section id: ' + id);
    ids.add(id);
  }
  const own = basin => { if (!basins.includes(basin)) throw new Error('Not a basin of this water section'); return basin; };
  const amount = volume => { if (!(volume >= 0)) throw new RangeError('A poured or drained volume is 0 or more'); return volume; };

  return {
    settings, basins, spills, pipes, breaches,
    get drops() { return drops; },
    // The soil the basins lie in (createSoil), once they are all added: from then on water leaves a basin where the
    // soil is opened beside it, as drops; options: DROP_DEFAULTS. Call dug() after every dig that changed the soil.
    setSoil(soil, options) {
      if (drops) throw new Error('This water section already has its soil');
      drops = createDrops({...options, soil, basins, thickness: settings.thickness, gravity: settings.gravity});
      for (const basin of basins) breaches.push(createBreaches({basin, soil, drops, thickness: settings.thickness, gravity: settings.gravity}));
      return drops;
    },
    dug() { for (const basin of basins) basin.reshape(); },
    // {id, x: [from, to], bedAt(x), level | volume, columns}: see basin.js.
    addBasin(options) {
      claim(options.id);
      const basin = createBasin({...options, thickness: settings.thickness});
      basins.push(basin);
      started += basin.volume;
      return basin;
    },
    // {id, from, to, at, sill, direction, width}: see spill.js.
    addSpill({width = settings.thickness, ...options}) {
      claim(options.id);
      const spill = createSpill({...options, from: own(options.from), to: own(options.to), width, thickness: settings.thickness, gravity: settings.gravity});
      spills.push(spill);
      return spill;
    },
    // {id, from, to, height, bore}: see pipe.js.
    addPipe(options) {
      claim(options.id);
      const pipe = createPipe({...options, from: own(options.from), to: own(options.to), thickness: settings.thickness, gravity: settings.gravity});
      pipes.push(pipe);
      return pipe;
    },
    // Water from outside (a tap, rain) and out of the section (a drain). Both return the m3 really moved.
    pour(basin, volume) { const added = own(basin).add(amount(volume)); poured += added; return added; },
    drain(basin, volume) { const taken = -own(basin).add(-amount(volume)); drained += taken; return taken; },
    // One fixed step (drive it with core's createFixedStep).
    step(dt) {
      if (!(dt > 0)) throw new RangeError('Water section step needs a dt above 0');
      for (const spill of spills) spill.step(dt);
      for (const pipe of pipes) pipe.step(dt);
      for (const breach of breaches) breach.step(dt);
      drops?.step(dt);
    },
    // m3 in the basins, in the air and in the drops.
    get volume() { return basins.reduce((sum, basin) => sum + basin.volume, 0) + spills.reduce((sum, spill) => sum + spill.inFlight, 0) + (drops?.carried ?? 0); },
    get poured() { return poured; },
    get drained() { return drained; },
    // m3 made (+) or lost (-) since the start: 0 as long as the section keeps its water.
    get balance() { return this.volume - started - poured + drained; },
  };
}
