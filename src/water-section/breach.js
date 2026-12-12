// Breaches: where the soil was opened beside a basin's water, under its level. Water leaves through each open cell
// at the speed its depth gives it (Torricelli), as drops (drops.js): one whenever a drop's worth is owed, as long
// as the basin has it and there is room for the drop: a hollow full of drops holds the water back.
const SPEED_FLOOR_CELLS = 1;   // the least depth a breach is given, in cells: water at the very level still trickles out

// Returns {cells (x, y, direction along x, flattened), rate (m3/s out in the last step), step(dt)}.
export function createBreaches({basin, soil, drops, thickness, gravity}) {
  const {cell} = soil, cells = [], room = 2 * drops.settings.radius;
  let seen = '', owed = 0, next = 0, rate = 0;
  const wet = (x, y) => x >= basin.x[0] && x <= basin.x[1] && y >= basin.bedAt(x) && y < basin.level;
  // Every open cell beside one of the basin's water cells that is not its water (under an overhang, or past its
  // ends) with room for a drop behind it: a dent in a wall is not a way out.
  function find() {
    cells.length = 0;
    const level = basin.level;
    for (let x = basin.x[0] + cell / 2; x < basin.x[1]; x += cell) {
      for (let y = basin.bedAt(x) + cell / 2; y < level; y += cell) {
        for (const side of [-1, 1]) {
          const beside = x + side * cell;
          if (!soil.isGround(beside, y) && !wet(beside, y) && !soil.isGround(beside + side * room, y)) cells.push(beside, y, side);
        }
      }
    }
  }
  return {
    cells,
    get rate() { return rate; },
    step(dt) {
      // Looked for again when the soil changed or the level passed a row of cells.
      const key = soil.version + ':' + Math.floor(basin.level / cell);
      if (key !== seen) { seen = key; find(); }
      rate = 0;
      const open = cells.length / 3;
      if (!open) { owed = 0; return; }
      for (let i = 0; i < open; i++) owed += cell * thickness * Math.sqrt(2 * gravity * Math.max(basin.level - cells[i * 3 + 1], SPEED_FLOOR_CELLS * cell)) * dt;
      owed = Math.min(owed, basin.volume);
      let refused = 0;
      while (owed >= drops.volume && basin.volume >= drops.volume && refused < open) {
        const at = (next++ % open) * 3, speed = Math.sqrt(2 * gravity * Math.max(basin.level - cells[at + 1], SPEED_FLOOR_CELLS * cell));
        if (!drops.add(cells[at], cells[at + 1], cells[at + 2] * speed, 0, basin)) { refused++; continue; }
        refused = 0;
        basin.add(-drops.volume);
        owed -= drops.volume; rate += drops.volume / dt;
      }
      if (refused) owed = Math.min(owed, drops.volume);   // no room for a drop: the water waits in the basin
    },
  };
}
