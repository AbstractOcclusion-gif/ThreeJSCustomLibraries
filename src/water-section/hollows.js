// Hollows: where water can stand on a bed. A bed profile is cut at its crests into hollows, each with one lowest
// point; water that reaches a hollow gathers there, and leaves it over the lower of its two crests (the pass to its
// neighbour). Pure geometry on a bed's heights: a host gives each hollow a basin and each pass a spill.
export const HOLLOW_DEFAULTS = Object.freeze({
  prominence: .1,   // m: a crest standing less than this above the hollows it parts is unevenness of one bed, not a rim
});

// bedAt(x) -> bed height (m). x: [from, to] (m). step: m between two samples.
// Returns the hollows from left to right, each {x: [from, to], low (x of its lowest point), floor (its height)}.
// The ends of the span are walls.
export function findHollows({bedAt, x, step, prominence = HOLLOW_DEFAULTS.prominence}) {
  if (typeof bedAt !== 'function') throw new TypeError('Hollows: bedAt(x) is a function');
  if (!Array.isArray(x) || x.length !== 2 || !x.every(Number.isFinite) || !(x[1] > x[0])) throw new RangeError(`Hollows: x is [from, to] with to above from`);
  if (!(step > 0) || !(prominence >= 0)) throw new RangeError('Hollows: step is above 0, prominence 0 or more');
  const [from, to] = x, count = Math.max(1, Math.round((to - from) / step)), at = index => from + (to - from) * index / count;
  const bed = Float64Array.from({length: count + 1}, (_, index) => bedAt(at(index)));
  if (!bed.every(Number.isFinite)) throw new RangeError('Hollows: bedAt gave a height that is not finite');
  // The crests: where a rise turns into a fall (a flat top counts to its far end).
  const crests = [0];
  let rising = false;
  for (let index = 1; index <= count; index++) {
    if (bed[index] > bed[index - 1]) rising = true;
    else if (bed[index] < bed[index - 1]) { if (rising) crests.push(index - 1); rising = false; }
  }
  crests.push(count);
  const lowest = (first, last) => { let low = first; for (let index = first + 1; index <= last; index++) if (bed[index] < bed[low]) low = index; return low; };
  // The least prominent crest goes first, until every crest left stands out.
  for (;;) {
    let least = Infinity, weakest = 0;
    for (let crest = 1; crest < crests.length - 1; crest++) {
      const rise = bed[crests[crest]] - Math.max(bed[lowest(crests[crest - 1], crests[crest])], bed[lowest(crests[crest], crests[crest + 1])]);
      if (rise < least) { least = rise; weakest = crest; }
    }
    if (!(least < prominence)) break;
    crests.splice(weakest, 1);
  }
  return crests.slice(1).map((crest, hollow) => {
    const low = lowest(crests[hollow], crest);
    return {x: [at(crests[hollow]), at(crest)], low: at(low), floor: bed[low]};
  });
}

// The pass between two points of a bed: the highest ground on the way from one to the other, which water must stand
// above to cross. Returns {at (x), sill (its height)}.
export function findPass({bedAt, from, to, step}) {
  if (![from, to].every(Number.isFinite) || !(step > 0)) throw new RangeError('Pass: from and to are finite, step is above 0');
  const count = Math.max(1, Math.round(Math.abs(to - from) / step));
  let at = from, sill = bedAt(from);
  for (let index = 1; index <= count; index++) {
    const x = from + (to - from) * index / count, height = bedAt(x);
    if (height > sill) { at = x; sill = height; }
  }
  return {at, sill};
}
