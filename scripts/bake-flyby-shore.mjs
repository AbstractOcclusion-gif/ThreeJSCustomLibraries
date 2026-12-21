// Bake the library's signed-distance, exposure and slope data once on the CPU.
// The tablet reads this without the FFT pipeline or a jump flood at startup.
import {readFileSync, writeFileSync} from 'node:fs';
import {gzipSync, gunzipSync} from 'node:zlib';
import {createOceanShore} from '../src/water/ocean/bed.js';
import {decodeCoast, REGION, BAY, SOUTH} from '../bench/demo-flyby/coast.js';
const assets = new URL('../bench/demo-flyby/assets/', import.meta.url);
const bytes = gunzipSync(readFileSync(new URL('collioure.gz', assets)));
const {heightAt, size} = decodeCoast(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const values = new Uint8ClampedArray(2 * size * size * 4);
// No GPU extensions are needed to read the unfiltered data texture.
const shore = createOceanShore({extensions: {has: () => false}});
for (const [layer, width, z] of [
  [0, REGION, 0],
  [1, BAY, SOUTH],
]) {
  shore.bake(heightAt, 0, z, width / 2, {resolution: size});
  const pixels = shore.uniforms.tShore.value.image.data;
  for (let i = 0; i < pixels.length; i += 4) {
    const at = i + layer * pixels.length;
    // Both sides of a waterline are zero-distance seeds. Restore the subcell
    // offset from depth/slope and keep a signed distance when filtering across it.
    const depth = pixels[i],
      dist = pixels[i + 1],
      angle = pixels[i + 2],
      slope = pixels[i + 3];
    const half = (width / size) * 0.5;
    const offset = Math.min(half, Math.abs(depth) / Math.max(0.02, slope));
    const d = dist + Math.sign(depth) * offset;
    values[at] = 32 + d * 0.75;
    if (d > 296 || d < -42) continue;
    const theta = angle * 2 * Math.PI;
    values[at + 1] = 128 + (angle < 0 ? 0 : 127 * Math.cos(theta));
    values[at + 2] = 128 + (angle < 0 ? 0 : 127 * Math.sin(theta));
    values[at + 3] = 255 * Math.min(1, slope);
  }
}
shore.dispose();
writeFileSync(new URL('surf.gz', assets), gzipSync(values, {level: 9}));
