// A basin: standing water in a hollow of the section (a pond, a pool), held as one level over a bed profile.
// The section is the play plane, x along and y up; the water is `thickness` m deep across it, so volumes are m3.
// The ends of the span are walls: water leaves a basin only through its links (spill.js).
export const BASIN_DEFAULTS = Object.freeze({columns: 64});   // bed samples across the span
// m3 that brings two basins standing `gap` m apart to one level: what a link between them may move at most.
export function evening(a, b, gap, thickness) {
  const widths = a.surfaceWidth + b.surfaceWidth;
  return widths > 0 ? gap * thickness * a.surfaceWidth * b.surfaceWidth / widths : 0;
}
const LEVEL_SEARCH_STEPS = 52;   // halvings when a volume is turned back into its level: past a double's precision

// x: [from, to] (m); bedAt(x) -> bed height (m); thickness (m). Start it with a level or a volume (empty without).
export function createBasin({id, x, bedAt, thickness, columns = BASIN_DEFAULTS.columns, level, volume}) {
  if (!Array.isArray(x) || x.length !== 2 || !x.every(Number.isFinite) || !(x[1] > x[0])) throw new RangeError(`Basin ${id}: x is [from, to] with to above from`);
  if (typeof bedAt !== 'function') throw new TypeError(`Basin ${id}: bedAt(x) is a function`);
  if (!Number.isInteger(columns) || columns < 2) throw new RangeError(`Basin ${id}: columns is a whole number of at least 2`);
  if (!(thickness > 0)) throw new RangeError(`Basin ${id}: thickness is above 0`);
  if (level !== undefined && volume !== undefined) throw new Error(`Basin ${id}: give a level or a volume, not both`);
  let [from, to] = x, width = (to - from) / columns, span = Object.freeze([from, to]);
  let displaced = 0;   // m3 of bodies standing in its water (setDisplaced)
  const bed = new Float64Array(columns);
  let floor;
  let cavity = [];
  const cavityAt = height => cavity.reduce((sum, band) => sum + band.volume * Math.max(0, Math.min(1, (height - band.bottom) / band.height)), 0);
  function sample() {
    for (let column = 0; column < columns; column++) bed[column] = bedAt(from + (column + .5) * width);
    if (!bed.every(Number.isFinite)) throw new RangeError(`Basin ${id}: bedAt gave a height that is not finite`);
    floor = bed.reduce((low, height) => Math.min(low, height), Infinity);
  }
  sample();

  // m3 standing above a height if the water stood at `surface`.
  function held(surface, above = -Infinity) {
    let area = 0;
    for (let column = 0; column < columns; column++) area += Math.max(0, surface - Math.max(bed[column], above));
    return area * width * thickness + Math.max(0, cavityAt(surface) - cavityAt(above));
  }
  function levelOf(amount) {
    if (!(amount > 0)) return Math.min(floor, ...cavity.map(band => band.bottom));
    let low = Math.min(floor, ...cavity.map(band => band.bottom)), high = floor + amount / (width * thickness);   // all of it over one column: the highest it can stand
    for (let pass = 0; pass < LEVEL_SEARCH_STEPS; pass++) {
      const middle = (low + high) / 2;
      if (held(middle) < amount) low = middle; else high = middle;
    }
    return (low + high) / 2;
  }

  let stored = 0, surface = floor, stale = false;
  if (level !== undefined) {
    if (!Number.isFinite(level)) throw new RangeError(`Basin ${id}: level is finite`);
    stored = held(level); surface = Math.max(floor, level);
  } else if (volume !== undefined) {
    if (!(volume >= 0)) throw new RangeError(`Basin ${id}: volume is 0 or more`);
    stored = volume; stale = true;
  }

  return {
    id, bedAt,
    get x() { return span; },
    // Its ground is parted or joined (a wall filled across it, a rim dug away): the span it lies in now. It keeps its water.
    respan(next) {
      if (!Array.isArray(next) || next.length !== 2 || !next.every(Number.isFinite) || !(next[1] > next[0])) throw new RangeError(`Basin ${id}: x is [from, to] with to above from`);
      [from, to] = next; width = (to - from) / columns; span = Object.freeze([from, to]);
      sample(); stale = true;
    },
    // m3 of bodies under its surface: its water stands higher by that much. It holds the same water.
    // shortcut: volumeAbove() counts the bodies as water (add() still gives no more than is held), make it exact if a link must drain a basin full of bodies.
    setDisplaced(volume) {
      if (!(volume >= 0)) throw new RangeError(`Basin ${id}: a displaced volume is 0 or more`);
      if (volume !== displaced) { displaced = volume; stale = true; }
    },
    get floor() { return floor; },
    // The bed changed shape (the soil was dug): read again; the basin keeps its water, on its new level.
    reshape() { sample(); stale = true; },
    // Capacity is part of stored volume, never a second ledger entry.
    setCavityCapacity(bands) { cavity = bands; stale = true; },
    get cavityVolume() { return cavityAt(this.level); },
    get volume() { return stored; },
    get level() {
      if (stale) { surface = levelOf(stored > 0 ? stored + displaced : 0); stale = false; }
      return surface;
    },
    // Adds (or, below 0, takes) water; a basin gives no more than it holds. Returns what was really added.
    add(amount) {
      if (!Number.isFinite(amount)) throw new RangeError(`Basin ${id}: a volume is finite`);
      const applied = Math.max(amount, -stored);
      if (applied !== 0) { stored += applied; stale = true; }
      return applied;
    },
    // m3 standing above a height: what a sill at that height lets go.
    volumeAbove(height) { return held(this.level, height); },
    // m of open surface (the wet width of the section at the level).
    get surfaceWidth() {
      const top = this.level;
      let wet = 0;
      for (let column = 0; column < columns; column++) if (bed[column] < top) wet++;
      return wet * width + cavity.reduce((sum, band) => sum + (top > band.bottom && top < band.bottom + band.height ? band.volume / (band.height * thickness) : 0), 0);
    },
  };
}
