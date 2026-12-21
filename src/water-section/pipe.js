// A pipe: two basins joined under their surfaces, at one height. Water runs from the higher level to the lower at
// the speed that head gives it (Torricelli), through the pipe's bore, until both stand level; a mouth left above
// its basin's water passes nothing from that side. `open` (0..1) is its gate.
import {evening} from './basin.js';

// from, to: basins. height: m, the pipe's mouths. bore: m2 of opening.
export function createPipe({id, from, to, height, bore, thickness, gravity}) {
  if (!from?.add || !to?.add || from === to) throw new TypeError(`Pipe ${id}: from and to are two basins`);
  if (!Number.isFinite(height)) throw new RangeError(`Pipe ${id}: height is finite`);
  if (!(bore > 0)) throw new RangeError(`Pipe ${id}: bore is above 0`);
  let open = 1, rate = 0;
  return {
    id, from, to, height, bore,
    get open() { return open; },
    set open(share) { if (!(share >= 0 && share <= 1)) throw new RangeError(`Pipe ${id}: open is 0 to 1`); open = share; },
    get rate() { return rate; },   // m3/s from `from` to `to` in the last step (below 0: the other way)
    step(dt) {
      const gap = Math.max(from.level, height) - Math.max(to.level, height);
      rate = 0;
      if (gap === 0 || open === 0) return;
      const [source, sink, way] = gap > 0 ? [from, to, 1] : [to, from, -1], head = Math.abs(gap);
      // No more than brings both to one level; into a basin still under the mouth, no more than stands above it.
      const most = sink.level > height ? evening(source, sink, head, thickness) : source.volumeAbove(height);
      const moved = -source.add(-Math.min(open * bore * Math.sqrt(2 * gravity * head) * dt, most));
      sink.add(moved);
      rate = way * moved / dt;
    },
  };
}
