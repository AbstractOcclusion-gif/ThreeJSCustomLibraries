// A spill: water leaving a basin over a sill and falling into the basin below. The flow follows the weir law of a
// broad crest: the sheet thins to the critical depth, CRITICAL_SHARE of the head, and leaves at the speed of a wave
// of that depth. The water in the air belongs to the link until it lands (`inFlight`), so nothing is lost on the way.
// When the lower basin stands above the sill the two share one surface: the flow then only evens their levels out.
import {evening} from './basin.js';

const CRITICAL_SHARE = 2 / 3;   // critical depth over a broad crest, as a share of the head
// Steps the falling water can be held for: a delay line, one slot per fixed step (8.5 s of fall at 1/120 s).
// A longer fall lands at the end of the line.
const FALL_SLOTS = 1024;

// from, to: basins. at: x of the lip (m). sill: its height (m). direction: +1 or -1, the way the sheet leaves along x.
// width: m of sill across the section (the section's thickness by default).
// via: optional reach from the lip down to `to`: what leaves over the sill runs down it instead of falling.
export function createSpill({id, from, to, via, at, sill, direction = 1, width, thickness, gravity}) {
  if (!from?.add || !to?.add || from === to) throw new TypeError(`Spill ${id}: from and to are two basins`);
  if (![at, sill].every(Number.isFinite)) throw new RangeError(`Spill ${id}: at and sill are finite`);
  if (direction !== 1 && direction !== -1) throw new RangeError(`Spill ${id}: direction is 1 or -1`);
  if (!(width > 0)) throw new RangeError(`Spill ${id}: width is above 0`);
  if (via !== undefined && typeof via.add !== 'function') throw new TypeError(`Spill ${id}: via is a reach`);
  const falling = new Float64Array(FALL_SLOTS);
  const impact = {x: at, y: sill, speed: 0};
  let cursor = 0, inFlight = 0, rate = 0, landing = 0, head = 0, lipSpeed = 0, fallSeconds = 0, open = 1;

  return {
    id, from, to, via, direction, width, impact,
    get at() { return at; },
    get sill() { return sill; },
    // The lip moved (the ground under it was dug or filled): where it stands now.
    moveTo(x, height) {
      if (![x, height].every(Number.isFinite)) throw new RangeError(`Spill ${id}: at and sill are finite`);
      at = x; sill = height;
    },
    // Its gate: the share of the sill left open, 0 to 1.
    get open() { return open; },
    set open(share) { if (!(share >= 0 && share <= 1)) throw new RangeError(`Spill ${id}: open is 0 to 1`); open = share; },
    get rate() { return rate; },                 // m3/s leaving over the sill in the last step
    get landing() { return landing; },           // m3/s reaching the lower basin in the last step
    get inFlight() { return inFlight; },         // m3 in the air
    get head() { return head; },                 // m of water over the crest
    get lipSpeed() { return lipSpeed; },         // m/s along x at the lip
    get fallSeconds() { return fallSeconds; },   // s the water leaving now stays in the air
    step(dt) {
      const arriving = falling[cursor];
      falling[cursor] = 0;
      if (arriving > 0) { to.add(arriving); inFlight -= arriving; }
      landing = arriving / dt;

      const lower = to.level, backedUp = lower >= sill;
      head = Math.max(0, from.level - Math.max(sill, lower));
      rate = lipSpeed = fallSeconds = 0;
      if (head > 0 && open > 0) {
        const critical = CRITICAL_SHARE * head;
        lipSpeed = Math.sqrt(gravity * critical);
        // No more than the sill lets go; backed up, no more than what brings both to one level.
        const most = backedUp ? evening(from, to, head, thickness) : from.volumeAbove(sill);
        const moved = -from.add(-Math.min(open * lipSpeed * critical * width * dt, most));
        rate = moved / dt;
        if (backedUp) to.add(moved);
        else if (via) via.add(moved);   // down the ground: the reach carries it, nothing is in the air
        else {
          fallSeconds = Math.sqrt(2 * (sill - lower) / gravity);
          const slots = Math.min(FALL_SLOTS - 1, Math.max(1, Math.round(fallSeconds / dt)));
          falling[(cursor + slots) % FALL_SLOTS] += moved;
          inFlight += moved;
          impact.x = at + direction * lipSpeed * fallSeconds; impact.y = lower;
          impact.speed = Math.hypot(lipSpeed, gravity * fallSeconds);
        }
      }
      cursor = (cursor + 1) % FALL_SLOTS;
    },
  };
}
