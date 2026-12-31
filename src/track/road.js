// The cross-sections of a road, for createRibbon: its asphalt, kerbs, guardrails, catch fences, walls, the slab under
// a road in the air, the banks beside a road on the ground, and the one section a physics host collides with. A part
// with a size of 0 is left out. Offsets are m to the left of the centre line, heights m above the asphalt.
export const ROAD_DEFAULTS = Object.freeze({
  width: 12,           // m of asphalt
  kerb: .9,            // m of kerb on each side; 0: none
  kerbRise: .07,       // m the outer edge of a kerb stands above the asphalt
  barrier: 0,          // m, height of a plain wall on each side; 0: none
  barrierWidth: .4,    // m, its thickness
  rail: 0,             // m, height of the top of a steel guardrail (a W beam on posts); 0: none
  fence: 0,            // m, height of a catch fence standing behind the rail; 0: none
  sides: 0,            // which sides the rail and the fence stand on: 0 both, 1 the left only, -1 the right only
  verge: .5,           // m from the edge of the kerb to the rail or the wall
  postEvery: 4,        // m between two posts of a rail or a fence
  deck: .7,            // m, thickness of the slab under the road, for a road in the air; 0: none
  shoulder: 0,         // m of bank on each side, down to the ground a road is laid on (the ribbon's heightAt); 0: none
  shoulderDrop: .3,    // m the outer edge of a bank is sunk into that ground, so no gap shows under it
});
// A W beam seen in section, from its bottom edge to its top: [m out from its face, share of its height band].
const BEAM = Object.freeze({depth: .31, profile: Object.freeze([[0, 0], [.08, .18], [.02, .5], [.08, .82], [0, 1]])});
// Half sizes (m) of a rail post and a fence post; m a rail post stands over its beam; m a post goes down into the slab or the ground.
const POST = Object.freeze({rail: [.07, .09], fence: [.05, .05], railAbove: .04, foot: .5});

// Returns {half (m, centre line to the outer edge of the kerb), outer (m, to the outer edge of everything on the slab),
// surface, kerbs, barriers, rails, fences, deck, shoulders (lists of sections, empty when the part is left out),
// collider, posts ({rail, fence}: the offsets posts stand at, with their heights and half sizes, for createRoadPosts)}.
export function createRoadSections(options = {}) {
  const unknown = Object.keys(options).filter(key => !(key in ROAD_DEFAULTS));
  if (unknown.length) throw Error('Unknown road option: ' + unknown.join(', '));
  const o = {...ROAD_DEFAULTS, ...options};
  for (const [key, value] of Object.entries(o)) if (!Number.isFinite(value) || (value < 0 && key !== 'sides')) throw RangeError(`Invalid road setting: ${key}`);
  if (!(o.width > 0)) throw RangeError('A road needs a width');
  if (![0, 1, -1].includes(o.sides)) throw RangeError('Road sides are 0 (both), 1 (left) or -1 (right)');
  const lane = o.width / 2, rise = o.kerb > 0 ? o.kerbRise : 0, half = lane + o.kerb;
  const guarded = o.rail > 0 || o.fence > 0, stand = half + (guarded || o.barrier > 0 ? o.verge : 0);   // where a rail or wall faces the road
  const outer = stand + (o.barrier > 0 ? o.barrierWidth : guarded ? POST.rail[0] * 2 : 0);
  const point = (offset, height) => Object.freeze({offset, height});
  const sunk = offset => Object.freeze({offset, height: -o.shoulderDrop, ground: true});   // on the host's ground, a little under it
  const both = make => [make(1), make(-1).reverse()];   // a section and its mirror, both running left to right
  const guard = make => both(make).filter((_, index) => o.sides === 0 || (o.sides === 1) === (index === 0));
  const surface = [point(lane, 0), point(-lane, 0)];
  const kerbs = o.kerb > 0 ? both(side => [point(side * half, rise), point(side * lane, 0)]) : [];
  // Over the wall from the outside: outer face, top, inner face.
  const barriers = o.barrier > 0 ? both(side => [point(side * outer, -o.deck), point(side * outer, o.barrier), point(side * stand, o.barrier), point(side * stand, rise)]) : [];
  // The beam's face toward the road, from its top edge down, then its back, so both sides are seen.
  const low = Math.max(0, o.rail - BEAM.depth);
  const rails = o.rail > 0 ? guard(side => [
    ...BEAM.profile.map(([out, share]) => point(side * (stand - out), low + BEAM.depth * share)).reverse(),
    ...BEAM.profile.map(([out, share]) => point(side * (stand - out + .01), low + BEAM.depth * share)),
  ]) : [];
  const fences = o.fence > 0 ? guard(side => [point(side * outer, rise), point(side * outer, o.fence)]) : [];
  // The verge the rail stands on, and the slab: its underside faces down (it runs right to left), its sides face out.
  const verges = o.barrier > 0 ? both(side => [point(side * outer, rise), point(side * half, rise)]) : guarded ? guard(side => [point(side * outer, rise), point(side * half, rise)]) : [];
  const deck = o.deck > 0 ? [[point(-outer, -o.deck), point(outer, -o.deck)], ...(o.barrier > 0 ? [] : both(side => [point(side * outer, -o.deck), point(side * outer, rise)]))] : [];
  const shoulders = o.shoulder > 0 ? both(side => [sunk(side * (half + o.shoulder)), point(side * half, rise)]) : [];
  // What the wheels and the bodies meet: on a guarded side a wall as high as what stands there; else the bank or the open edge.
  const wall = side => (o.sides === 0 || o.sides === side) ? Math.max(o.rail, o.fence) : 0;
  const edge = side => o.barrier > 0 || wall(side) > 0 ? [point(side * (stand - (o.rail > 0 ? BEAM.profile[1][0] : 0)), Math.max(o.barrier, wall(side))), point(side * (stand - (o.rail > 0 ? BEAM.profile[1][0] : 0)), rise), point(side * half, rise)]
    : o.shoulder > 0 ? [sunk(side * (half + o.shoulder)), point(side * half, rise)] : [point(side * half, rise)];
  const collider = [...edge(1), ...(o.kerb > 0 ? [point(lane, 0), point(-lane, 0)] : []), ...edge(-1).reverse()];
  const stands = (height, size, offset) => [1, -1].filter(side => o.sides === 0 || o.sides === side).map(side => ({offset: side * offset, base: -POST.foot, top: height, half: size}));
  const posts = {every: o.postEvery,
    rail: o.rail > 0 ? stands(o.rail + POST.railAbove, POST.rail, stand + POST.rail[0]) : [],
    fence: o.fence > 0 ? stands(o.fence, POST.fence, outer) : []};
  return Object.freeze({half, outer, surface, kerbs, barriers, rails, fences, verges, deck, shoulders, collider, posts});
}

// Where the posts of a rail or a fence stand along a route: {count, matrices (16 numbers each, column-major: a unit
// box scaled to the post, turned with the road, standing on it)}. stand: one entry of sections.posts.rail or .fence.
// heightAt: optional, the host's ground, for posts driven into it.
export function createRoadPosts(route, stand, every, heightAt) {
  const count = Math.max(1, Math.floor(route.length / every)), matrices = new Float32Array(count * 16), frame = {position: {}, tangent: {}, left: {}, up: {}};
  for (let i = 0; i < count; i++) {
    const {position: p, tangent: t, left: l} = route.frame(i * every, frame);
    const x = p.x + l.x * stand.offset, z = p.z + l.z * stand.offset, road = p.y + l.y * stand.offset;
    const foot = (heightAt ? Math.min(road, heightAt(x, z)) : road) + stand.base, height = road + stand.top - foot;
    // Columns: across (the road's left), up (the world's: a post is plumb), along (the road's direction), then its middle.
    matrices.set([l.x * stand.half[0] * 2, l.y * stand.half[0] * 2, l.z * stand.half[0] * 2, 0, 0, height, 0, 0,
      t.x * stand.half[1] * 2, t.y * stand.half[1] * 2, t.z * stand.half[1] * 2, 0, x, foot + height / 2, z, 1], i * 16);
  }
  return {count, matrices};
}
