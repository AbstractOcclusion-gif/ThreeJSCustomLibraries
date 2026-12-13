// The bench's cut through the ground: a slab of soil seen from its side, with an upper pond, a lip and a pool below.
// Authored layout only: plain meshes, so the water is the one thing this page shows.
import {createSectionGround as makeSectionGround} from '../../src/worldkit/three/ground.js';
import {createSoil, createBedProfile as makeBedProfile} from '../../src/water-section/index.js';

// x: the span drawn (m). z: [back, front] of the slab the cut shows. bottom: where the cut faces end, deep enough to
// fill an upright phone screen. far: how far the land runs on behind the slab. columns: samples along x.
export const SECTION = Object.freeze({x: [-9, 13], z: [-1.5, 1.5], bottom: -30, far: -45, columns: 300});
// The cut's outline, [x, y] in m: the stream's bed, the pond, a ramp a creature can climb up to its lip at the sill, the cliff, the
// pool and its bank, the cistern, then the beach going down into the sea.
const GROUND = Object.freeze([[-9, 2.6], [-6.5, 2.08], [-6.2, 1.2], [-5.6, .6], [-4.6, .55], [-1.5, 2], [-1, 2],
  [-.85, -1.25], [.2, -1.35], [3.2, -1.3], [4.8, -.7], [6.2, .1], [6.8, .32], [7.15, .36], [7.3, -1], [8.6, -1], [8.75, .42], [9.2, .45], [13, -2.2]]);
// The same land with its hollows filled: the ground behind the slab, and the top of its back wall.
const LAND = Object.freeze([[-9, 2.78], [-6.5, 2.3], [-1, 2.3], [-.85, .35], [6.8, .32], [7.15, .36], [8.75, .42], [9.2, .45], [13, -2.2]]);
export const POND = Object.freeze({x: [-6.5, -1], level: 1.95});
// The stream that feeds the pond: from its source at the edge of the cut down to the pond's bank.
export const STREAM = Object.freeze({x: [-8.9, -6.5]});
export const POOL = Object.freeze({x: [-.85, 6.8], level: -.35, outlet: .2});   // outlet: an overflow in the bank, m
export const LIP = Object.freeze({at: -1, sill: 2});
// The cistern past the pool's bank, dry at the start; goal: the level the page asks the visitor to bring it to.
export const CISTERN = Object.freeze({x: [7.15, 8.75], goal: -.3});
// The sea at the end of the cut, over the beach: its span and its level at the start.
export const SEA = Object.freeze({x: [9.2, 13], level: 0});
// The pipe under the bank, from the pool's slope to the cistern's wall: x of its two mouths, its height, its bore (m2).
export const PIPE = Object.freeze({x: [4.85, 7.3], height: -.68, bore: .05});
// The plate on the bank that opens the pipe's gate while something stands on it: its span along x.
export const PLATE = Object.freeze({x: [6.3, 6.95]});
// The part of the cut that can be dug: its span up (m). Under it the ground is solid.
export const SOIL = Object.freeze({y: [-2.6, 3]});
function along(outline, x) {
  if (x <= outline[0][0]) return outline[0][1];
  for (let i = 1; i < outline.length; i++) {
    const [x1, y1] = outline[i];
    if (x <= x1) { const [x0, y0] = outline[i - 1]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
  }
  return outline.at(-1)[1];
}
export const groundAt = x => along(GROUND, x);
export const landAt = x => along(LAND, x);

// The section's soil: its ground at the start, as a field that can be dug.
export function createSectionSoil() {
  const span = SECTION.x[1] - SECTION.x[0], cell = span / Math.round(span / .05);
  return createSoil({origin: [SECTION.x[0], SOIL.y[0]], size: [Math.round(span / cell), Math.round((SOIL.y[1] - SOIL.y[0]) / cell)], heightAt: groundAt, cell});
}

// The ground seen from above, column by column of the soil, kept until refresh(): what a basin reads as its bed.
export function createBedProfile(soil) { return makeBedProfile(soil, SOIL.y[1]); }

// Compatibility wrapper keeps the original authored layout and defaults.
export function createSectionGround(scene,soil,{section=SECTION,land=landAt,...options}={}){return makeSectionGround(scene,soil,{section,land,...options});}
