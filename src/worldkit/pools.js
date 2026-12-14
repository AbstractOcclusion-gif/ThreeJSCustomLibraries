// Derived pools (opt-in host policy, never part of the document): the finite standing water of a world lies in the
// hollows of its bed instead of in authored spans. Every hollow between the seas gets a basin, empty or filled to the
// level of the authored basin that wets it, and each pair of neighbours a spill either way over the pass between
// them. So water gathers wherever it arrives, leaves over the real rim, and two hollows above their pass stand level.
// Reuses findHollows/findPass and the section's own basins and spills; the passes follow the bed as it is dug.
import {findHollows, findPass} from '../water-section/index.js';

// water: the section, its seas added. parts: the runtime's id -> part map (seas in it; the authored basins are added).
// Returns {refresh()}: call it after the bed changed.
export function addDerivedPools({water, document: doc, bed, parts}) {
  const {cell} = doc.settings, [left, right] = doc.bounds.x, {bedAt} = bed;
  // One hollow over a whole span: its lowest point.
  const lowIn = span => findHollows({bedAt, x: span, step: cell, prominence: Infinity})[0];
  const seas = doc.water.filter(part => part.kind === 'sea').sort((a, b) => a.x[0] - b.x[0]);
  const authored = doc.water.filter(part => part.kind === 'basin').map(part => ({...part, low: lowIn(part.x).low}));
  const along = [];   // the parts from left to right: {part, span, sea}
  let from = left, pools = 0;
  function addHollows(to) {
    if (!(to > from)) return;
    for (const hollow of findHollows({bedAt, x: [from, to], step: cell})) {
      const named = authored.filter(part => part.low >= hollow.x[0] && part.low <= hollow.x[1] && !parts.has(part.id));
      // Filled by every authored basin that stands in it: one whose span reaches ground lower than its level here.
      const levels = authored.filter(part => {
        const span = [Math.max(part.x[0], hollow.x[0]), Math.min(part.x[1], hollow.x[1])];
        return span[1] > span[0] && lowIn(span).floor < part.level;
      }).map(part => part.level);
      const basin = water.addBasin({id: named[0]?.id ?? 'derived.pool-' + pools++, x: hollow.x, bedAt, ...(levels.length ? {level: Math.max(...levels)} : {})});
      for (const part of named) parts.set(part.id, basin);
      along.push({part: basin, span: hollow.x, sea: false});
    }
  }
  for (const sea of seas) { addHollows(sea.x[0]); along.push({part: parts.get(sea.id), span: sea.x, sea: true}); from = sea.x[1]; }
  addHollows(right);

  // The way over between two neighbours: from one's lowest point (a sea: its shore) to the other's.
  const pass = (a, b) => findPass({bedAt, from: a.sea ? a.span[1] : lowIn(a.span).low, to: b.sea ? b.span[0] : lowIn(b.span).low, step: cell});
  const rims = [];
  for (let index = 1; index < along.length; index++) {
    const a = along[index - 1], b = along[index];
    if (a.sea && b.sea) continue;
    const {at, sill} = pass(a, b);
    rims.push({a, b, spills: [
      water.addSpill({id: `derived.rim-${index}.right`, from: a.part, to: b.part, at, sill, direction: 1}),
      water.addSpill({id: `derived.rim-${index}.left`, from: b.part, to: a.part, at, sill, direction: -1}),
    ]});
  }
  return {
    refresh() {
      for (const {a, b, spills} of rims) { const {at, sill} = pass(a, b); for (const spill of spills) spill.moveTo(at, sill); }
    },
  };
}
