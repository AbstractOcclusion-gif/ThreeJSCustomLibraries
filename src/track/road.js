// The cross-sections of a road, for createRibbon: its asphalt, kerbs, barriers, the slab under a road in the air,
// the banks beside a road on the ground, and the one section a physics host collides with. A part with a size of 0
// is left out. Offsets are m to the left of the centre line, heights m above the asphalt.
export const ROAD_DEFAULTS = Object.freeze({
  width: 12,           // m of asphalt
  kerb: .9,            // m of kerb on each side; 0: none
  kerbRise: .07,       // m the outer edge of a kerb stands above the asphalt
  barrier: 1,          // m, height of the wall on each side; 0: none
  barrierWidth: .4,    // m, its thickness
  deck: .7,            // m, thickness of the slab under the road, for a road in the air; 0: none
  shoulder: 0,         // m of bank on each side, down to the ground a road is laid on (the ribbon's heightAt); 0: none
  shoulderDrop: .3,    // m the outer edge of a bank is sunk into that ground, so no gap shows under it
});

// Returns {half (m, centre line to the outer edge of the kerb), surface, kerbs, barriers, deck, shoulders (lists of
// sections, empty when the part is left out), collider}.
export function createRoadSections(options = {}) {
  const unknown = Object.keys(options).filter(key => !(key in ROAD_DEFAULTS));
  if (unknown.length) throw Error('Unknown road option: ' + unknown.join(', '));
  const o = {...ROAD_DEFAULTS, ...options};
  for (const [key, value] of Object.entries(o)) if (!Number.isFinite(value) || value < 0) throw RangeError(`Invalid road setting: ${key}`);
  if (!(o.width > 0)) throw RangeError('A road needs a width');
  const lane = o.width / 2, rise = o.kerb > 0 ? o.kerbRise : 0, half = lane + o.kerb, outer = half + (o.barrier > 0 ? o.barrierWidth : 0);
  const point = (offset, height) => Object.freeze({offset, height});
  const sunk = offset => Object.freeze({offset, height: -o.shoulderDrop, ground: true});   // on the host's ground, a little under it
  const sides = make => [make(1), make(-1).reverse()];   // a section and its mirror, both running left to right
  const surface = [point(lane, 0), point(-lane, 0)];
  const kerbs = o.kerb > 0 ? sides(side => [point(side * half, rise), point(side * lane, 0)]) : [];
  // Over the wall from the outside: outer face, top, inner face.
  const barriers = o.barrier > 0 ? sides(side => [point(side * outer, -o.deck), point(side * outer, o.barrier), point(side * half, o.barrier), point(side * half, rise)]) : [];
  // The underside faces down: it runs right to left.
  const deck = o.deck > 0 ? [[point(-outer, -o.deck), point(outer, -o.deck)], ...(o.barrier > 0 ? [] : sides(side => [point(side * outer, -o.deck), point(side * outer, rise)]))] : [];
  const shoulders = o.shoulder > 0 ? sides(side => [sunk(side * (half + o.shoulder)), point(side * half, rise)]) : [];
  // What the wheels and the bodies meet: wall, kerb, asphalt, kerb, wall; or the banks where there is no wall.
  const edge = side => o.barrier > 0 ? [point(side * half, o.barrier), point(side * half, rise)]
    : o.shoulder > 0 ? [sunk(side * (half + o.shoulder)), point(side * half, rise)] : [point(side * half, rise)];
  const collider = [...edge(1), ...(o.kerb > 0 ? [point(lane, 0), point(-lane, 0)] : []), ...edge(-1).reverse()];
  return Object.freeze({half, surface, kerbs, barriers, deck, shoulders, collider});
}
