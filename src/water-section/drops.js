// Drops: water on its way through the soil, as points that each carry the same volume. They fall, slide down the
// ground's outline, keep clear of each other (so a hollow they fill shows about the room their water takes) and
// are taken in by the first basin whose water or bed they reach. There are never more than `capacity`, and none
// is added where one already is: a breach that cannot place a drop keeps its water. A basin takes a drop of
// another basin only while its own level is the lower one: at equal levels the drops stay in the way and the
// flow between the two stops.
export const DROP_DEFAULTS = Object.freeze({
  capacity: 300,
  radius: .06,    // m: a drop stands for the water of a square of twice this side, across the section's thickness
  slide: .985,    // share of its speed along the ground a drop keeps per step: lower drags
  bounce: .1,     // share of its speed into the ground it gets back
});

const SEPARATION_PASSES = 3;   // times per step the drops are moved apart: more packs a full hollow more evenly

// onTaken(basin, x, y, speed): a basin took a drop at (x, y), that came in at `speed` m/s.
export function createDrops({soil, basins, thickness, gravity, onTaken, ...overrides}) {
  const unknown = Object.keys(overrides).filter(key => !(key in DROP_DEFAULTS));
  if (unknown.length) throw new Error('Unknown drops setting: ' + unknown.join(', '));
  const settings = {...DROP_DEFAULTS, ...overrides}, {capacity, radius} = settings;
  const volume = (2 * radius) ** 2 * thickness;   // m3 a drop carries
  const x = new Float32Array(capacity), y = new Float32Array(capacity), vx = new Float32Array(capacity), vy = new Float32Array(capacity);
  const wasX = new Float32Array(capacity), wasY = new Float32Array(capacity), source = new Int16Array(capacity);   // source: the basin it left, -1 for none
  const out = {x: 0, y: 0}, apart = 2 * radius;
  // A grid of cells one drop wide over the soil, to find a drop's neighbours: the first drop of each cell, then the next of each drop.
  const across = Math.ceil(soil.size[0] * soil.cell / apart) + 1, up = Math.ceil(soil.size[1] * soil.cell / apart) + 1;
  const first = new Int32Array(across * up), next = new Int32Array(capacity);
  const cellOf = (px, py) => Math.min(up - 1, Math.max(0, Math.floor((py - soil.origin[1]) / apart))) * across + Math.min(across - 1, Math.max(0, Math.floor((px - soil.origin[0]) / apart)));
  let count = 0;
  // Two drops closer than a drop's width move apart, half the way each, and stop closing in.
  function separate() {
    first.fill(-1);
    for (let i = 0; i < count; i++) { const cell = cellOf(x[i], y[i]); next[i] = first[cell]; first[cell] = i; }
    for (let i = 0; i < count; i++) {
      const cell = cellOf(x[i], y[i]), column = cell % across, row = (cell - column) / across;
      for (let r = Math.max(0, row - 1); r <= Math.min(up - 1, row + 1); r++) for (let c = Math.max(0, column - 1); c <= Math.min(across - 1, column + 1); c++) {
        for (let j = first[r * across + c]; j >= 0; j = next[j]) {
          if (j <= i) continue;
          let dx = x[j] - x[i], dy = y[j] - y[i];
          const distance = Math.hypot(dx, dy);
          if (distance >= apart) continue;
          if (distance > 0) { dx /= distance; dy /= distance; } else { dx = 0; dy = 1; }
          const move = (apart - distance) / 2, closing = (vx[i] - vx[j]) * dx + (vy[i] - vy[j]) * dy;
          x[i] -= dx * move; y[i] -= dy * move; x[j] += dx * move; y[j] += dy * move;
          if (closing > 0) { vx[i] -= dx * closing / 2; vy[i] -= dy * closing / 2; vx[j] += dx * closing / 2; vy[j] += dy * closing / 2; }
        }
      }
    }
  }
  // The basin that takes a drop at (px, py): its water, or its bed when the drop lies on it.
  function taker(px, py) {
    for (const basin of basins) {
      if (px < basin.x[0] || px > basin.x[1]) continue;
      const bed = basin.bedAt(px);
      if (py >= bed - radius && py < Math.max(basin.level, bed + 2 * radius)) return basin;
    }
    return null;
  }
  // Out of the ground the shortest way; `landing` also takes its speed into the ground, keeping what runs along it.
  function leaveGround(i, landing) {
    const inside = soil.valueAt(x[i], y[i]) + radius;
    if (inside <= 0) return;
    soil.outward(x[i], y[i], out);
    x[i] += out.x * inside; y[i] += out.y * inside;
    if (!landing) return;
    const into = vx[i] * out.x + vy[i] * out.y;
    if (into < 0) { vx[i] -= (1 + settings.bounce) * into * out.x; vy[i] -= (1 + settings.bounce) * into * out.y; }
    vx[i] *= settings.slide; vy[i] *= settings.slide;
  }
  return {
    settings, volume, x, y,
    get count() { return count; },
    get carried() { return count * volume; },   // m3 in the drops
    get free() { return capacity - count; },
    add(px, py, speedX, speedY, from = null) {
      if (count >= capacity) return false;
      for (let i = 0; i < count; i++) if (Math.abs(x[i] - px) < apart && Math.abs(y[i] - py) < apart && Math.hypot(x[i] - px, y[i] - py) < apart) return false;
      x[count] = px; y[count] = py; vx[count] = speedX; vy[count] = speedY; source[count] = basins.indexOf(from); count++;
      return true;
    },
    step(dt) {
      for (let i = 0; i < count; i++) {
        wasX[i] = x[i]; wasY[i] = y[i];
        vy[i] -= gravity * dt;
        x[i] += vx[i] * dt; y[i] += vy[i] * dt;
        leaveGround(i, true);
      }
      for (let pass = 0; pass < SEPARATION_PASSES; pass++) separate();
      for (let i = count - 1; i >= 0; i--) {
        leaveGround(i, false);   // where the others pushed it in
        const basin = taker(x[i], y[i]);
        if (!basin) continue;
        const left = basins[source[i]];
        // Water that is not lower does not take it: the drop stays where it was, in the way of the ones behind.
        if (left && left !== basin && basin.level >= left.level) { x[i] = wasX[i]; y[i] = wasY[i]; vx[i] = vy[i] = 0; continue; }
        basin.add(volume);
        onTaken?.(basin, x[i], y[i], Math.hypot(vx[i], vy[i]));
        count--;
        x[i] = x[count]; y[i] = y[count]; vx[i] = vx[count]; vy[i] = vy[count]; source[i] = source[count];
      }
    },
  };
}
