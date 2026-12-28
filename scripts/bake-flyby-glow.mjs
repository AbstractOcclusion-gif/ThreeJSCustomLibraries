// Fixed local uplight field. Coordinates match the survey, +X east, +Z south.
// Neither the artwork nor a night satellite photograph is used as a light mask.
import {readFileSync, writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {BAY, SOUTH} from '../bench/demo-flyby/coast.js';
import {glowSize} from '../bench/demo-flyby/city-glow.js';
const asset = (p) => new URL('../bench/demo-flyby/assets/' + p, import.meta.url);
const {lamps} = JSON.parse(readFileSync(asset('streets.json')));
const lots = new Int16Array(Uint8Array.from(readFileSync(asset('buildings.bin'))).buffer);
const n = glowSize,
  cell = BAY / n;
const field = new Float64Array(n * n);
function add(x, z, weight) {
  const i = Math.floor(x / cell + n / 2),
    j = Math.floor((z - SOUTH) / cell + n / 2);
  if (i >= 0 && j >= 0 && i < n && j < n) field[i + j * n] += weight;
}
for (const [x, z, , h] of lamps) add(x, z, (h / 5.8) ** 2);
for (let i = 0; i < lots.length; i += 8) {
  const width = lots[i + 2] / 10,
    depth = lots[i + 3] / 10,
    height = lots[i + 4] / 10;
  // Saturate large footprints rather than lighting the port like a stadium.
  add(lots[i] / 4, lots[i + 1] / 4, Math.min(1.7, 0.006 * (width + depth) * height));
}
// Convolve at two heights so a higher base spreads the same light farther.
function blur(sigma) {
  const k = sigma / cell,
    r = Math.ceil(3 * k);
  const weights = Array.from({length: 2 * r + 1}, (_, i) => Math.exp(-0.5 * ((i - r) / k) ** 2));
  const sum = weights.reduce((a, b) => a + b);
  function pass(input) {
    const out = new Float64Array(n * n);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        let v = 0;
        for (let j = Math.max(-x, -r); j <= Math.min(n - 1 - x, r); j++)
          v += input[y * n + x + j] * weights[j + r];
        out[x * n + y] = v / sum;
      }
    return out;
  }
  return pass(pass(field));
}
const low = blur(250),
  high = blur(720);
const packed = new Uint8Array(2 * field.length);
for (let i = 0; i < field.length; i++) {
  packed[2 * i] = Math.round(255 * (1 - Math.exp(-low[i] * 0.32)));
  packed[2 * i + 1] = Math.round(255 * (1 - Math.exp(-high[i] * 0.32)));
}
writeFileSync(asset('uplight.gz'), gzipSync(packed, {level: 9}));
console.log(lamps.length, 'lamp sites and', lots.length / 8, 'building records');
