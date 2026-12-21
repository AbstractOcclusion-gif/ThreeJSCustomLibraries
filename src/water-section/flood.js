// Flood: where the water of the basins goes through dug ground. From each basin, the dug space its water reaches
// without rising above its level is flooded. Where that space meets another basin's water, the two are communicating
// vessels and come to one level; where it opens into the air over a basin, the water pours down into it. Water moves
// from basin to basin only, at the speed its head gives it (Torricelli) through `bore`: nothing is carried in between.
// Optional single-reservoir cavity storage uses cell capacities. Shared tunnels remain zero-storage conduits.
// Optional passage storage (storePassages) counts every flooded dug cell in the basin that floods it instead.
import {evening} from './basin.js';
import {assignCavityCapacity, createPassageCapacity} from './cavity-capacity.js';

export const FLOOD_DEFAULTS = Object.freeze({
  bore: .15,   // m2 of opening a way through the ground is counted for
  storeCavities: false, // opt-in until shared and trapped cavity hydraulics are modeled
  storePassages: false, // opt-in, in place of storeCavities: all the dug ground a basin floods holds its water
  reach: 1,    // m: how far past a basin's ends water falling out of the ground still lands in it
});
const GROUND = 0, SKY = 1, DUG = 2;   // a cell of the soil: ground, open to the sky above it, or open under ground
const SIDES = Object.freeze([[1, 0], [-1, 0], [0, 1], [0, -1]]);

// Returns {settings, wet (per soil cell: 0, or 1 + the index of the basin that floods it), version (grows when wet
// changes), pours (one per basin: its water pouring out of the ground into the air, a spill's shape: {to (basin or
// null), at, sill, direction, width, rate, landing, lipSpeed, fallSeconds, impact: {x, y, speed}}), joined(a, b),
// rate (m3/s moved in the last step), step(dt)}.
export function createFlood({basins, soil, thickness, gravity, ...overrides}) {
  const unknown = Object.keys(overrides).filter(key => !(key in FLOOD_DEFAULTS));
  if (unknown.length) throw new Error('Unknown flood setting: ' + unknown.join(', '));
  const settings = {...FLOOD_DEFAULTS, ...overrides};
  if (!(settings.bore > 0)) throw new RangeError('Flood bore is above 0');
  const {cell} = soil, [left, bottom] = soil.origin, [columns, rows] = soil.size, top = bottom + rows * cell;
  const wet = new Uint8Array(columns * rows), seen = new Uint8Array(columns * rows), queue = new Int32Array(columns * rows);
  const skyline = new Float32Array(columns);   // per column: the ground seen from above
  const kinds = new Uint8Array(columns * rows);   // per cell: GROUND, SKY or DUG, read again only where the soil changed
  const joins = basins.map(() => new Set());   // per basin: the basins its flood meets under their water
  const pours = basins.map(() => {
    const pour = {to: null, at: 0, sill: 0, direction: 1, width: thickness, rate: 0,
      get landing() { return pour.rate; },
      get lipSpeed() { return pour.to ? Math.sqrt(2 * gravity * Math.max(pour.head, 0)) : 0; },
      get fallSeconds() { return pour.to ? Math.sqrt(2 * Math.max(pour.sill - pour.to.level, 0) / gravity) : 0; },
      get impact() { const seconds = pour.fallSeconds; return {x: pour.at + pour.direction * pour.lipSpeed * seconds, y: pour.to?.level ?? pour.sill, speed: Math.hypot(pour.lipSpeed, gravity * seconds)}; },
      head: 0};
    return pour;
  });
  let soilSeen = -1, key = '', version = 0, rate = 0;
  const xOf = column => left + (column + .5) * cell, yOf = row => bottom + (row + .5) * cell;
  const kind = (column, row) => kinds[row * columns + column];
  function classify(first, last) {
    for (let column = first; column <= last; column++) {
      skyline[column] = soil.floorAt(xOf(column), top);
      for (let row = 0; row < rows; row++) kinds[row * columns + column] = soil.isGround(xOf(column), yOf(row)) ? GROUND : yOf(row) >= skyline[column] ? SKY : DUG;
    }
  }
  const spans = (basin, x) => x >= basin.x[0] && x <= basin.x[1];
  // The columns of cells a basin's own water stands in.
  const columnsOf = basin => [Math.max(0, Math.floor((basin.x[0] - left) / cell)), Math.min(columns - 1, Math.floor((basin.x[1] - left) / cell))];
  const passages = settings.storePassages ? createPassageCapacity({basins, soil, thickness, kinds, columnsOf, DUG, SKY}) : null;

  // The basin water falling at x lands in: the one under it, or the nearest one whose span starts within reach
  // (a mouth in a cliff face stands a little short of the basin at its foot).
  function landing(a, x) {
    let found = null, nearest = settings.reach;
    basins.forEach((other, b) => {
      const away = Math.max(other.x[0] - x, x - other.x[1], 0);
      if (b !== a && away <= nearest) { found = other; nearest = away; }
    });
    return found;
  }

  // The dug cells basin `a` floods, what they meet, and the lowest place they open into the air over a basin.
  function flood(a) {
    const basin = basins[a], level = basin.level, pour = pours[a];
    let head = 0, tail = 0;
    seen.fill(0); joins[a].clear(); pour.to = null; pour.sill = Infinity;
    const reach = (column, row) => {
      const at = row * columns + column;
      if (column < 0 || row < 0 || column >= columns || row >= rows || seen[at] || yOf(row) >= level) return;
      seen[at] = 1;
      if (kind(column, row) === DUG) queue[tail++] = at;
    };
    // From its own water: every cell under its level, to the dug cells beside it.
    const [first, last] = columnsOf(basin);
    for (let column = first; column <= last; column++) {
      for (let row = Math.max(0, Math.ceil((skyline[column] - bottom) / cell - .5)); row < rows && yOf(row) < level; row++) {
        if (kind(column, row) === GROUND) continue;
        reach(column - 1, row); reach(column + 1, row);
      }
    }
    while (head < tail) {
      const at = queue[head++], column = at % columns, row = (at - column) / columns;
      wet[at] = a + 1;
      for (const [dc, dr] of SIDES) {
        const c = column + dc, r = row + dr;
        if (c < 0 || r < 0 || c >= columns || r >= rows || yOf(r) >= level || seen[r * columns + c]) continue;
        const next = kind(c, r);
        if (next === DUG) { seen[r * columns + c] = 1; queue[tail++] = r * columns + c; continue; }
        if (next !== SKY) continue;
        const x = xOf(c), y = yOf(r), met = basins.findIndex(other => spans(other, x) && y < other.level);
        if (met === a) continue;
        if (met >= 0) { joins[a].add(met); continue; }
        // Open air: the water falls from here, into the basin that lies under it.
        const under = landing(a, x);
        if (under && yOf(row) < pour.sill) { pour.to = under; pour.at = x; pour.sill = yOf(row); pour.direction = dc || 1; }
      }
    }
    if (pour.to && joins[a].has(basins.indexOf(pour.to))) pour.to = null;   // joined under its water already: one way is enough
  }

  return {
    settings, wet, pours,
    get version() { return version; },
    get rate() { return rate; },
    joined: (a, b) => joins[basins.indexOf(a)]?.has(basins.indexOf(b)) || joins[basins.indexOf(b)]?.has(basins.indexOf(a)) || false,
    step(dt) {
      if (soil.version !== soilSeen) {
        // A node column of the soil stands between two columns of cells.
        const [from, to] = soil.changedSince(soilSeen);
        classify(Math.max(0, from - 1), Math.min(columns - 1, to));
        soilSeen = soil.version; key = '';
        if (passages) passages.assign();
        else if (settings.storeCavities) assignCavityCapacity({basins, soil, thickness, kind, DUG, SKY});
      }
      passages?.settle();
      // Looked for again when the soil changed or a level passed a row of cells.
      const now = basins.map(basin => Math.floor(basin.level / cell)).join(':');
      if (now !== key) {
        key = now; wet.fill(0); version++;
        for (let a = 0; a < basins.length; a++) flood(a);
      }
      rate = 0;
      basins.forEach((basin, a) => {
        for (const b of joins[a]) {
          const other = basins[b], gap = basin.level - other.level;
          if (gap <= 0) continue;   // the other basin's own flood runs it back
          const moved = -basin.add(-Math.min(settings.bore * Math.sqrt(2 * gravity * gap) * dt, evening(basin, other, gap, thickness)));
          other.add(moved); rate += moved / dt;
        }
        const pour = pours[a];
        pour.rate = 0;
        if (!pour.to) return;
        // Down to the mouth and no further: what stands above its floor is all that can leave.
        pour.head = basin.level - pour.sill;
        const moved = -basin.add(-Math.min(settings.bore * Math.sqrt(2 * gravity * Math.max(pour.head, cell)) * dt, basin.volumeAbove(pour.sill - cell / 2)));
        pour.to.add(moved); pour.rate = moved / dt; rate += pour.rate;
      });
    },
  };
}
