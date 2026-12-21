// Derived pools (opt-in host policy, never part of the document): the finite standing water of a world lies in the
// hollows of its bed instead of in authored spans. Every hollow between the seas gets a basin, empty or filled to the
// level of the authored basin that wets it. Each pair of neighbours gets a spill either way over the pass between
// them, and under each spill a reach that carries the water from the pass down to the neighbour: the stream.
// So water gathers wherever it arrives, leaves over the real rim, runs down the ground, and two hollows above their
// pass stand level. A basin whose water a crest parts (a wall filled across it, a level fallen under a bump) becomes
// two. Reuses findHollows/findPass and the section's own basins, spills and reaches.
import {findHollows, findPass} from '../water-section/index.js';

// water: the section, its seas added. parts: the runtime's id -> part map (seas in it; the authored basins are added).
// Returns {refresh() (after the bed changed), step() (every step)}: both tell whether the set of pools changed.
export function addDerivedPools({water, document: doc, bed, parts}) {
  const {cell} = doc.settings, [left, right] = doc.bounds.x, {bedAt} = bed;
  const hollowsIn = span => findHollows({bedAt, x: span, step: cell});
  // One hollow over a whole span: its lowest point.
  const lowIn = span => findHollows({bedAt, x: span, step: cell, prominence: Infinity})[0];
  // The bed over a span as it stands now, kept to tell later what water was where before an edit.
  const read = span => { const count = Math.max(1, Math.round((span[1] - span[0]) / cell)); return {span, heights: Float64Array.from({length: count + 1}, (_, index) => bedAt(span[0] + (span[1] - span[0]) * index / count))}; };
  // Water a remembered bed held under a level, within a span (m2 of section: only shares are taken from it).
  function waterIn({span, heights}, within, level) {
    let area = 0;
    for (let index = 0; index < heights.length; index++) {
      const x = span[0] + (span[1] - span[0]) * index / (heights.length - 1);
      if (x >= within[0] && x <= within[1]) area += Math.max(0, level - heights[index]);
    }
    return area;
  }
  const seas = doc.water.filter(part => part.kind === 'sea').sort((a, b) => a.x[0] - b.x[0]);
  const authored = doc.water.filter(part => part.kind === 'basin').map(part => ({...part, low: lowIn(part.x).low}));
  const along = [];   // the parts from left to right: {part, sea, span (a sea's), hollows, was}
  const rims = [];    // between neighbours: {a, b, spills, runs}
  let pools = 0, links = 0;
  const pool = (options, hollows) => ({part: water.addBasin({bedAt, ...options}), sea: false, hollows, was: read(options.x)});
  const end = entry => lowIn(entry.part.x).low;
  // The way over between two neighbours: from one's lowest point (a sea: its shore) to the other's.
  function place(rim) {
    const {a, b, spills, runs} = rim, {at, sill} = findPass({bedAt, from: a.sea ? a.span[1] : end(a), to: b.sea ? b.span[0] : end(b), step: cell});
    for (const spill of spills) spill.moveTo(at, sill);
    runs[0].moveTo(at, Math.max(at, b.sea ? b.span[0] : end(b)));
    runs[1].moveTo(at, Math.min(at, a.sea ? a.span[1] : end(a)));
  }
  function link(a, b) {
    if (a.sea && b.sea) return;
    // Drawn over both neighbours, so the stream can follow the pass wherever digging takes it.
    const from = (a.sea ? a.span : a.part.x)[0], to = (b.sea ? b.span : b.part.x)[1], id = 'derived.rim-' + links++;
    const runs = [water.addReach({id: id + '.down-right', x: [from, to], bedAt, to: b.part}), water.addReach({id: id + '.down-left', x: [to, from], bedAt, to: a.part})];
    const spills = [
      water.addSpill({id: id + '.right', from: a.part, to: b.part, via: runs[0], at: from, sill: bedAt(from), direction: 1}),
      water.addSpill({id: id + '.left', from: b.part, to: a.part, via: runs[1], at: from, sill: bedAt(from), direction: -1}),
    ];
    const rim = {a, b, spills, runs};
    place(rim); rims.push(rim);
  }

  let from = left;
  function addHollows(to) {
    if (!(to > from)) return;
    for (const hollow of hollowsIn([from, to])) {
      const named = authored.filter(part => part.low >= hollow.x[0] && part.low <= hollow.x[1] && !parts.has(part.id));
      // Filled by every authored basin that stands in it: one whose span reaches ground lower than its level here.
      const levels = authored.filter(part => {
        const span = [Math.max(part.x[0], hollow.x[0]), Math.min(part.x[1], hollow.x[1])];
        return span[1] > span[0] && lowIn(span).floor < part.level;
      }).map(part => part.level);
      const entry = pool({id: named[0]?.id ?? 'derived.pool-' + pools++, x: hollow.x, ...(levels.length ? {level: Math.max(...levels)} : {})}, [hollow]);
      for (const part of named) parts.set(part.id, entry.part);
      along.push(entry);
    }
  }
  for (const sea of seas) { addHollows(sea.x[0]); along.push({part: parts.get(sea.id), sea: true, span: sea.x}); from = sea.x[1]; }
  addHollows(right);
  for (let index = 1; index < along.length; index++) link(along[index - 1], along[index]);

  // A basin whose water a crest parts becomes one basin a side. Crests under its level part nothing, and ground that
  // stands dry above it stays with a neighbour: only ground lower than the level, behind a crest higher than it, is
  // another body of water. Each side keeps the water that stood there on the remembered bed.
  function divide(entry) {
    const {part, hollows} = entry, level = part.level, sides = [];
    for (const hollow of hollows) {
      const last = sides.at(-1), parted = last && bedAt(hollow.x[0]) > level;
      if (parted && (last.wet || hollow.floor < level)) sides.push({x: [...hollow.x], wet: hollow.floor < level});
      else if (last) { last.x[1] = hollow.x[1]; last.wet = last.wet || hollow.floor < level; }
      else sides.push({x: [...hollow.x], wet: hollow.floor < level});
    }
    // Dry ground at either end joins the water beside it.
    for (let index = sides.length - 1; index > 0; index--) if (!sides[index].wet || !sides[index - 1].wet) { sides[index - 1].x[1] = sides[index].x[1]; sides[index - 1].wet = sides[index - 1].wet || sides[index].wet; sides.splice(index, 1); }
    if (sides.length < 2) return false;
    const held = sides.map(side => waterIn(entry.was, side.x, level)), all = held.reduce((sum, area) => sum + area, 0), total = part.volume;
    const keeps = held.indexOf(Math.max(...held)), at = along.indexOf(entry);
    // Its links go: the water still running down them lands now, and new ones are laid between the new neighbours.
    for (const rim of rims.filter(rim => rim.a === entry || rim.b === entry)) {
      for (const run of rim.runs) { run.to.add(-run.add(-run.volume)); water.remove(run); }
      for (const spill of rim.spills) water.remove(spill);
      rims.splice(rims.indexOf(rim), 1);
    }
    part.respan(sides[keeps].x);
    const pieces = sides.map((side, index) => index === keeps ? entry : pool({id: 'derived.pool-' + pools++, x: side.x}, null));
    pieces.forEach((piece, index) => { if (piece !== entry && all > 0) piece.part.add(-part.add(-total * held[index] / all)); });
    along.splice(at, 1, ...pieces);
    for (const piece of pieces) { piece.hollows = hollowsIn(piece.part.x); piece.was = read(piece.part.x); }
    for (let index = Math.max(1, at); index <= Math.min(along.length - 1, at + pieces.length); index++) link(along[index - 1], along[index]);
    return true;
  }
  // Every basin that can part: more than one hollow in its span.
  const divideAll = () => { let parted = false; for (const entry of [...along]) if (!entry.sea && entry.hollows.length > 1 && divide(entry)) parted = true; return parted; };
  return {
    refresh() {
      for (const entry of along) if (!entry.sea) entry.hollows = hollowsIn(entry.part.x);
      const parted = divideAll();
      for (const entry of along) if (!entry.sea) entry.was = read(entry.part.x);
      for (const rim of rims) place(rim);
      return parted;
    },
    step: divideAll,
  };
}
