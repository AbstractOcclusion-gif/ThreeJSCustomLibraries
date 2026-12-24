// Gains that harmony.js would solve, stored ahead of time: a grid of its nodes for each
// set, one byte a channel. Written by scripts/earth/bake-colour.mjs.
export const BAKE_ZOOM = 14; // the zoom of a node in harmony.js
const RANGE = [0.2, 2.2], // wider than any gain harmony.js lets through
  FIRST_RANGE = [0.4, 2.2], // of the files that do not name theirs
  STEPS = 254, // a byte of 0 marks a node without a gain
  CHANNELS = 3;
const encode = (gain) => {
  if (!(gain >= RANGE[0] && gain <= RANGE[1])) throw Error(`Gain ${gain} is outside the baked range`);
  return 1 + Math.round(((gain - RANGE[0]) / (RANGE[1] - RANGE[0])) * STEPS);
};
const decode = (byte, [low, high]) => low + ((byte - 1) / STEPS) * (high - low);

// sets: name → {mean, grid}, with grid a row-major array of gains or null from the north-west.
export function packBake({x0, y0, w, h, sets}) {
  const names = Object.keys(sets),
    header = new TextEncoder().encode(
      JSON.stringify({zoom: BAKE_ZOOM, range: RANGE, x0, y0, w, h, sets: names.map((name) => ({name, mean: sets[name].mean}))}),
    ),
    plane = CHANNELS * w * h,
    out = new Uint8Array(4 + header.length + names.length * plane);
  new DataView(out.buffer).setUint32(0, header.length, true);
  out.set(header, 4);
  names.forEach((name, n) => {
    const {grid} = sets[name];
    if (grid.length !== w * h) throw Error(`Grid of ${name} has ${grid.length} nodes, expected ${w * h}`);
    grid.forEach((gain, k) => {
      if (gain) for (let c = 0; c < CHANNELS; c++) out[4 + header.length + n * plane + CHANNELS * k + c] = encode(gain[c]);
    });
  });
  return out;
}

export function unpackBake(buffer, nodeZoom = BAKE_ZOOM) {
  const bytes = new Uint8Array(buffer),
    length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true),
    {zoom, range = FIRST_RANGE, x0, y0, w, h, sets} = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + length))),
    plane = CHANNELS * w * h;
  if (zoom !== nodeZoom) throw Error(`Colour bake is at zoom ${zoom}, expected ${nodeZoom}`);
  if (bytes.length !== 4 + length + sets.length * plane) throw Error('Colour bake has the wrong length');
  return {
    range,
    x0,
    y0,
    w,
    h,
    sets: Object.fromEntries(
      sets.map(({name, mean}, n) => [
        name,
        {mean, bytes: bytes.subarray(4 + length + n * plane, 4 + length + (n + 1) * plane)},
      ]),
    ),
  };
}

// Where the bake has a node, the index of its first byte. Otherwise -1.
function nodeIndex(bake, set, x, y) {
  const i = x - bake.x0,
    j = y - bake.y0;
  if (!set || i < 0 || j < 0 || i >= bake.w || j >= bake.h) return -1;
  const k = CHANNELS * (j * bake.w + i);
  return set.bytes[k] ? k : -1;
}
export const hasBakedGain = (bake, name, x, y) => nodeIndex(bake, bake.sets[name], x, y) >= 0;
// The gain of one node, or null where the bake has none.
export function bakedGain(bake, name, x, y) {
  const set = bake.sets[name],
    k = nodeIndex(bake, set, x, y);
  return k < 0 ? null : [0, 1, 2].map((c) => decode(set.bytes[k + c], bake.range));
}
