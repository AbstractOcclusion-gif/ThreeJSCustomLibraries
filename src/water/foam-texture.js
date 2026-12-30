// Generated foam tiles (no licensed textures in the lib). Both are tileable value-noise DataTextures.
import * as THREE from 'three';
import {hash2} from '../core/hash.js';
import {createDataTexture} from '../core/data-texture.js';

const OCTAVE_FALLOFF = .5;   // each octave's amplitude relative to the previous one
const BYTE = 255;            // 8-bit channel scale
// Inland foam film. cells: noise cells across the tile for the coverage and fleck layers. coverage: threshold =
// (noise - from) x gain. red / alpha: [base, gain per fleck]; green: fleck share.
const FOAM_FILM = Object.freeze({cells: [6, 11], fleckOctaves: 3, coverage: {from: .25, gain: 1.6}, fleckPower: 1.6,
  red: [.35, .9], green: .5, alpha: [.55, .45]});
// Whitecap lace: thin bright rims where the noise crosses its middle. contrast scales |noise - .5|; gamma thins the rims.
const LACE = Object.freeze({cells: 5, octaves: 5, contrast: 2.6, gamma: .7});
// Surf foam, layers of [cells across the tile, weight, border width in cells]. mean and deviation match
// OCEAN_FOAM_PATTERN_MEAN and OCEAN_FOAM_PATTERN_STDDEV in ocean/foam-glsl.js.
const SURF_LACE = Object.freeze({threads: [[9, .6, .45], [23, .4, .5]], patchCells: 4, patchOctaves: 3, patchWeight: 1.1,
  billows: [[7, .5, .45], [17, .32, .45], [41, .18, .45]], mean: .501, deviation: .189});
const FREEZE_CELLS = 5;

function noise2(size, scale, seed, octaves = 4) {
  const out = new Float32Array(size * size);
  const hash = (x, y) => hash2(x, y, seed);
  let amplitude = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const cells = scale * 2 ** o;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = x / size * cells, v = y / size * cells, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
      const su = fu * fu * (3 - 2 * fu), sv = fv * fv * (3 - 2 * fv), w = (a, b) => hash(a % cells, b % cells);
      const n = (w(i, j) * (1 - su) + w(i + 1, j) * su) * (1 - sv) + (w(i, j + 1) * (1 - su) + w(i + 1, j + 1) * su) * sv;
      out[y * size + x] += n * amplitude;
    }
    total += amplitude; amplitude *= OCTAVE_FALLOFF;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}
const toTexture = (data, size) => createDataTexture(data, size, size, {wrap: THREE.RepeatWrapping, filter: 'mipmap'});

// Inland foam film: r/g brightness detail, b density threshold (where the film appears as coverage rises), a coverage.
export function createFoamTexture(size = 256, seed = 3) {
  const F = FOAM_FILM, a = noise2(size, F.cells[0], seed), b = noise2(size, F.cells[1], seed + 1, F.fleckOctaves), data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const threshold = Math.min(1, Math.max(0, (a[i] - F.coverage.from) * F.coverage.gain)), fleck = Math.pow(b[i], F.fleckPower);
    data[i * 4] = Math.round(BYTE * Math.min(1, F.red[0] + fleck * F.red[1])); data[i * 4 + 1] = Math.round(BYTE * fleck * F.green);
    data[i * 4 + 2] = Math.round(BYTE * threshold); data[i * 4 + 3] = Math.round(BYTE * Math.min(1, F.alpha[0] + F.alpha[1] * fleck));
  }
  return toTexture(data, size);
}
// Distance to the nearest cell border in a tiling Voronoi diagram: 0 on the walls between bubbles, larger inside them.
function cellBorder(size, cells, seed) {
  const out = new Float32Array(size * size), sites = new Float32Array(cells * cells * 2);
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    sites[(j * cells + i) * 2] = hash2(i, j, seed); sites[(j * cells + i) * 2 + 1] = hash2(j, i, seed + 1);
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size * cells, v = y / size * cells, i = Math.floor(u), j = Math.floor(v);
    let first = Infinity, second = Infinity;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const k = ((j + dj + cells) % cells * cells + (i + di + cells) % cells) * 2;
      const d = Math.hypot(i + di + sites[k] - u, j + dj + sites[k + 1] - v);
      if (d < first) { second = first; first = d; } else if (d < second) second = d;
    }
    out[y * size + x] = second - first;
  }
  return out;
}
// Sum of Voronoi layers [cells, weight, border width]; `shape` turns 0..1 across the border into the layer's value.
function cellLayers(size, seed, layers, shape) {
  const out = new Float32Array(size * size);
  layers.forEach(([cells, weight, width], index) => {
    const border = cellBorder(size, cells, seed + index * 2);
    for (let i = 0; i < out.length; i++) out[i] += weight * shape(Math.min(1, border[i] / width));
  });
  return out;
}
// Shift and scale a field to the given mean and deviation: the dissolve law's far field assumes both.
function matchHistogram(values, mean, deviation) {
  const average = values.reduce((sum, v) => sum + v, 0) / values.length;
  const spread = Math.sqrt(values.reduce((sum, v) => sum + (v - average) ** 2, 0) / values.length);
  return values.map(v => Math.min(1, Math.max(0, mean + (v - average) * deviation / spread)));
}
// Ocean foam tile. rg: whitecap lace, thresholded against crest coverage (g too: a material's alphaMap reads it).
// b: surf lace, bubble walls at two scales. a: billow height of dense whitewater, domes creased where they meet (idea from
// Ultra-Water's baked foam, https://github.com/Humpalumps/Ultra-Water, MIT).
export function createLaceTexture(size = 256, seed = 7) {
  const S = SURF_LACE, n = noise2(size, LACE.cells, seed, LACE.octaves), data = new Uint8Array(size * size * 4);
  const patches = noise2(size, S.patchCells, seed + 1, S.patchOctaves);
  const threads = cellLayers(size, seed, S.threads, t => (1 - t) ** 2).map((v, i) => v + S.patchWeight * patches[i]);
  const lace = matchHistogram(threads, S.mean, S.deviation), billow = cellLayers(size, seed, S.billows, Math.sqrt);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = data[i * 4 + 1] = Math.round(BYTE * Math.pow(Math.min(1, Math.abs(n[i] - .5) * LACE.contrast), LACE.gamma));
    data[i * 4 + 2] = Math.round(BYTE * lace[i]); data[i * 4 + 3] = Math.round(BYTE * billow[i]);
  }
  return toTexture(data, size);
}

// Red encodes the order in which patches freeze. A pond can combine it with local water depth.
export function createFreezeTexture(size = 128, seed = 31) {
 const noise = noise2(size, FREEZE_CELLS, seed);
 const data = Uint8Array.from(noise, value => Math.round(value * BYTE));
 return createDataTexture(data, size, size, {format: THREE.RedFormat, wrap: THREE.RepeatWrapping, filter: 'linear'});
}
