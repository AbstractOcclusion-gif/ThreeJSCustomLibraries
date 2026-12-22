// Two north-first TerraSketch grids in EPSG:2154. The world origin is
// (707000,6159000) m. Positive Z points south, as on the flight radar.
const SIZE = 1024,
  COUNT = SIZE * SIZE,
  FLOOR = -64,
  STEPS = 32;
export const REGION = 32000,
  BAY = 8000,
  SOUTH = 1000;
const clamp = (n) => Math.min(SIZE - 1, Math.max(0, n));

function grid(data, offset, width, cuts) {
  const heights = new Uint16Array(data, offset, COUNT);
  const forest = new Uint8Array(data, offset + COUNT * 2, COUNT);
  for (let i = 0; i < COUNT; i += SIZE) {
    for (let j = i + 1; j < i + SIZE; j++) heights[j] += heights[j - 1];
  }
  if (cuts) {
    if (cuts.byteLength !== COUNT) throw Error('Incorrect coastal elevation delta');
    const delta = new Int8Array(cuts);
    for (let i = 0; i < COUNT; i++) heights[i] += delta[i];
  }
  const scale = SIZE / width;
  function at(x, z) {
    const u = clamp(x * scale + SIZE / 2 - 0.5),
      v = clamp(z * scale + SIZE / 2 - 0.5);
    const a = Math.min(SIZE - 2, Math.floor(u)),
      b = Math.min(SIZE - 2, Math.floor(v));
    const i = a + b * SIZE,
      tx = u - a,
      ty = v - b;
    const n = heights[i] * (1 - tx) + heights[i + 1] * tx;
    const s = heights[i + SIZE] * (1 - tx) + heights[i + SIZE + 1] * tx;
    return FLOOR + (n + (s - n) * ty) / STEPS;
  }
  function canopy(x, z) {
    const i = Math.floor(x * scale + SIZE / 2),
      j = Math.floor(z * scale + SIZE / 2);
    return i < 0 || j < 0 || i >= SIZE || j >= SIZE ? 0 : forest[i + j * SIZE] / 255;
  }
  return {at, canopy};
}

export function decodeCoast(data, cuts) {
  if (data.byteLength !== COUNT * 6) throw Error('Invalid Collioure heightmap');
  const outer = grid(data, 0, REGION),
    inner = grid(data, COUNT * 3, BAY, cuts);
  function heightAt(x, z) {
    if (Math.max(Math.abs(x), Math.abs(z)) >= REGION / 2) return -42;
    const r = Math.max(Math.abs(x), Math.abs(z - SOUTH));
    if (r >= BAY / 2) return outer.at(x, z);
    const near = inner.at(x, z - SOUTH);
    const t = Math.max(0, (r / BAY - 0.44) / 0.06);
    return t === 0 ? near : near + (outer.at(x, z) - near) * t * t * (3 - 2 * t);
  }
  const paint = {layers: [1, 0, 0, 0, 0], sand: 0};
  function canopy(x, z) {
    return Math.max(Math.abs(x), Math.abs(z - SOUTH)) < BAY / 2 ? inner.canopy(x, z - SOUTH) : outer.canopy(x, z);
  }
  return {heightAt, paintAt: () => paint, canopy, size: SIZE};
}

export async function loadPacked(url) {
  const r = await fetch(url);
  if (!r.ok) throw Error('Missing Collioure data');
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes[0] !== 31 || bytes[1] !== 139) return bytes.buffer;
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}
export async function loadCoast(cuts) {
  return decodeCoast(await loadPacked(new URL('./assets/collioure.gz', import.meta.url)), cuts);
}
export const gridGLSL = `
vec2 detailUV(vec2 p){return (p-vec2(0.,${SOUTH}.))/${BAY}.+.5;}
float detailWeight(vec2 q){
 vec2 edge=abs(q-.5);
 return 1.-smoothstep(.44,.5,max(edge.x,edge.y));
}
vec2 regionUV(vec2 p){return p/${REGION}.+.5;}
`;
