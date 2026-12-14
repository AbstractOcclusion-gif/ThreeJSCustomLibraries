// Water section: water as volumes in a side-on section of the world (x along, y up, `thickness` m deep across it).
// Basins hold it, spills and pipes carry it from one to the next (each with a gate), and a ledger shows that none is made or lost on the way.
// Pure simulation, no Three: a host draws it with the water module's surfaces and sends its splashes to the particles.
import {createBasin} from './basin.js';
import {createSpill} from './spill.js';
import {createPipe} from './pipe.js';
import {createFlood} from './flood.js';
import {createReach} from './reach.js';
import {createSea} from './sea.js';
import {createBoundary} from './boundary.js';

export {BASIN_DEFAULTS} from './basin.js';
export {createSoil, createBedProfile, SOIL_DEFAULTS} from './soil.js';
export {FLOOD_DEFAULTS} from './flood.js';
export {REACH_DEFAULTS} from './reach.js';
export {SEA_DEFAULTS} from './sea.js';
export {findHollows, findPass, HOLLOW_DEFAULTS} from './hollows.js';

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
  const basins = [], spills = [], pipes = [], reaches = [], seas = [], sources = [], sinks = [], ids = new Set();
  let flood = null, refloods = null;
  let started = 0, poured = 0, drained = 0;
  function claim(id) {
    if (typeof id !== 'string' || !id) throw new TypeError('A water section part needs an id');
    if (ids.has(id)) throw new Error('Duplicate water section id: ' + id);
    ids.add(id);
  }
  const own = basin => { if (!basins.includes(basin) && !seas.includes(basin)) throw new Error('Not a basin or a sea of this water section'); return basin; };
  const holds = part => { if (!basins.includes(part) && !reaches.includes(part)) throw new Error('Not a basin or a reach of this water section'); return part; };
  const amount = volume => { if (!(volume >= 0)) throw new RangeError('A poured or drained volume is 0 or more'); return volume; };

  return {
    settings, basins, spills, pipes, reaches, seas, sources, sinks,
    addSource({id, to, ...options}) {
      const target = holds(to), endpoint = createBoundary({id, ...options, transfer: volume => { const added = target.add(volume); poured += added; return added; }});
      claim(id); sources.push(endpoint); return endpoint;
    },
    addSink({id, from, ...options}) {
      const target = holds(from), endpoint = createBoundary({id, ...options, transfer: volume => { const taken = -target.add(-volume); drained += taken; return taken; }});
      claim(id); sinks.push(endpoint); return endpoint;
    },
    get flood() { return flood; },
    // The soil the basins lie in (createSoil), once they are all added: from then on their water goes through
    // the ground where it is dug (flood.js); options: FLOOD_DEFAULTS. Call dug() after every dig that changed the soil.
    setSoil(soil, options) {
      if (flood) throw new Error('This water section already has its soil');
      refloods = () => createFlood({...options, soil, basins: [...basins, ...seas], thickness: settings.thickness, gravity: settings.gravity});
      return flood = refloods();
    },
    dug() { for (const basin of basins) basin.reshape(); },
    // {id, x: [from, to], bedAt(x), level | volume, columns}: see basin.js.
    addBasin(options) {
      claim(options.id);
      const basin = createBasin({...options, thickness: settings.thickness});
      basins.push(basin);
      started += basin.volume;
      if (flood) flood = refloods();   // a basin added later (a hollow that parted): the flood reads the basins again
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
    // A sea ends the section: what reaches it has left (it counts as drained), what it gives has come in.
    addSea(options) {
      claim(options.id);
      const sea = createSea({...options, thickness: settings.thickness});
      seas.push(sea);
      return sea;
    },
    addReach(options) {
      claim(options.id);
      const reach = createReach({...options, to: own(options.to), thickness: settings.thickness, gravity: settings.gravity});
      reaches.push(reach);
      return reach;
    },
    // Takes a spill or a reach out of the section (a link between basins that are neighbours no more). It must hold
    // no water: nothing leaves the ledger with it. Its id stays taken.
    remove(link) {
      const list = spills.includes(link) ? spills : reaches.includes(link) ? reaches : null;
      if (!list) throw new Error('Not a spill or a reach of this water section');
      if ((link.inFlight ?? link.volume) > 0) throw new Error(`Water section: ${link.id} still holds water`);
      list.splice(list.indexOf(link), 1);
    },
    // Into or out of a basin or a reach.
    pour(part, volume) { const added = holds(part).add(amount(volume)); poured += added; return added; },
    drain(part, volume) { const taken = -holds(part).add(-amount(volume)); drained += taken; return taken; },
    // One fixed step (drive it with core's createFixedStep).
    step(dt) {
      if (!Number.isFinite(dt) || !(dt > 0)) throw new RangeError('Water section step needs a dt above 0');
      for (const source of sources) source.step(dt);
      for (const sea of seas) sea.step(dt);
      for (const reach of reaches) reach.step(dt);
      for (const spill of spills) spill.step(dt);
      for (const pipe of pipes) pipe.step(dt);
      flood?.step(dt);
      for (const sink of sinks) sink.step(dt);
    },
    // m3 in the basins and in the air.
    get volume() { return basins.reduce((sum, basin) => sum + basin.volume, 0) + spills.reduce((sum, spill) => sum + spill.inFlight, 0) + reaches.reduce((sum, reach) => sum + reach.volume, 0); },
    get ledger() {
      const seaIn = seas.reduce((sum, sea) => sum + sea.given, 0), seaOut = seas.reduce((sum, sea) => sum + sea.received, 0);
      return {initial: started, stored: this.volume, input: poured + seaIn, output: drained + seaOut, seaIn, seaOut, cavities: basins.reduce((sum, basin) => sum + basin.cavityVolume, 0), balance: this.balance};
    },
    get poured() { return poured; },
    get drained() { return drained + seas.reduce((sum, sea) => sum + sea.taken, 0); },
    // m3 made (+) or lost (-) since the start: 0 as long as the section keeps its water.
    get balance() { return this.volume - started - poured + this.drained; },
  };
}
