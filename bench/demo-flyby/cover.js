import fits from './assets/rows.json' with {type: 'json'};
import {BAY, SOUTH, loadPacked} from './coast.js';
import {hash2} from '../../src/core/hash.js';
import {TextureLoader} from 'three';

export const TILE = 12,
  VINE = 32;
const STEP = 2,
  SIZE = BAY / STEP,
  AREA = SIZE * SIZE;
const HEDGE_SPACING = 1.38;
export const keyFor = (i, j) => i * 65536 + j;
const rowFits = new Map(fits.rows.map(([i, j, u, v, t]) => [keyFor(i, j), {u, v, t}]));
export function decodeCover(bytes, crownBytes) {
  const crowns = crownBytes && new Uint8Array(crownBytes);
  if (crowns && crowns.length !== 668 * 668 * 3) throw Error('Invalid woodland peaks');
  const offset = AREA + AREA / 2;
  if (bytes.byteLength <= offset || bytes.byteLength % 4) throw Error('Invalid Collioure cover');
  const cover = new Uint8Array(bytes, 0, AREA),
    canopy = new Uint8Array(bytes, AREA, AREA / 4);
  const stands = new Uint8Array(bytes, AREA + AREA / 4, AREA / 4);
  const hedges = new Map(),
    lines = new Int16Array(bytes, offset);
  let prev = null;
  for (let i = 0; i < lines.length; i += 2) {
    if (lines[i] === -32768) {
      prev = null;
      continue;
    }
    const x = lines[i] / 4,
      z = lines[i + 1] / 4;
    if (prev) {
      const dx = x - prev.x,
        dz = z - prev.z,
        n = Math.ceil(Math.hypot(dx, dz) / HEDGE_SPACING);
      for (let j = 0; j < n; j++) {
        const px = prev.x + (dx * (j + 0.5)) / n,
          pz = prev.z + (dz * (j + 0.5)) / n;
        if (Math.max(Math.abs(px), Math.abs(pz - SOUTH)) >= BAY / 2) continue;
        const key = keyFor(Math.floor(px / TILE), Math.floor(pz / TILE));
        if (!hedges.has(key)) hedges.set(key, []);
        hedges.get(key).push(px, pz);
      }
    }
    prev = {x, z};
  }
  function sample(x, z, data, step, size) {
    const i = Math.floor((x + BAY / 2) / step),
      j = Math.floor((z - SOUTH + BAY / 2) / step);
    return i < 0 || j < 0 || i >= size || j >= size ? 0 : data[j * size + i];
  }
  return {
    hedges,
    crown(x, z) {
      const i = Math.floor(x / 12) + 334,
        j = Math.floor(z / 12) + 250;
      if (!crowns || i < 0 || j < 0 || i >= 668 || j >= 668) return null;
      const k = (j * 668 + i) * 3;
      return crowns[k + 2] ? {x: x + crowns[k] * 0.5, z: z + crowns[k + 1] * 0.5, h: crowns[k + 2] * 0.25} : null;
    },
    zone: (x, z) => sample(x, z, cover, STEP, SIZE),
    stand: (x, z) => sample(x, z, stands, STEP * 2, SIZE / 2),
    height: (x, z) => (sample(x, z, canopy, STEP * 2, SIZE / 2) - 1) * 0.5, // -0.5 outside survey
  };
}

export async function loadCover() {
  const loader = new TextureLoader();
  const [data, oak, bush, pine, peaks] = await Promise.all([
    loadPacked(new URL('./assets/cover.gz', import.meta.url)),
    loader.loadAsync(new URL('./assets/oak-views.png', import.meta.url).href),
    loader.loadAsync(new URL('./assets/bush-views.png', import.meta.url).href),
    loader.loadAsync(new URL('./assets/pine-views.png', import.meta.url).href),
    loadPacked(new URL('./assets/crowns.gz', import.meta.url)),
  ]);
  return {
    ...decodeCover(data, peaks),
    photoRows: true,
    peaks: true,
    oak,
    bush,
    pine,
    species: true,
    grass: true,
    scrub: true,
    hedgesOn: true,
    vines: true,
    lidar: true,
    impostors: true,
    dispose() {
      oak.dispose();
      bush.dispose();
      pine.dispose();
    },
  };
}

// Hit the same triangle diagonal as the inner clipmap. A direct sample of
// the smooth road cut can leave small plants suspended above its edge.
export function rootHeight(world, x, z, cell) {
  const a = Math.floor(x / cell) * cell,
    b = Math.floor(z / cell) * cell;
  const u = (x - a) / cell,
    v = (z - b) / cell;
  const east = world.heightAt(a + cell, b, cell),
    south = world.heightAt(a, b + cell, cell);
  return u + v <= 1
    ? world.heightAt(a, b, cell) * (1 - u - v) + east * u + south * v
    : world.heightAt(a + cell, b + cell, cell) * (u + v - 1) + east * (1 - v) + south * (1 - u);
}

// A stable lattice per estimated bearing. Query the mask again at each
// stock to clip rows to parcel boundaries, including holes and tile joins.
const ROW = 2.24,
  STOCK = 1.25;
function vineyard(x0, z0, bearing, zone, add, fit) {
  const a = fit ? Math.atan2(-fit.u, fit.v) : ((bearing - VINE) * Math.PI) / 64,
    c = Math.cos(a),
    s = Math.sin(a);
  const pitch = fit ? fits.period / Math.hypot(fit.u, fit.v) : ROW;
  const phase = fit ? fit.t / 256 : 0;
  const cx = x0 + TILE / 2,
    cz = z0 + TILE / 2,
    r = TILE * Math.SQRT1_2;
  const u = cx * c + cz * s,
    v = cz * c - cx * s;
  for (let i = Math.ceil((u - r) / STOCK); i <= (u + r) / STOCK; i++)
    for (let j = Math.ceil((v - r) / pitch + phase); j <= (v + r) / pitch + phase; j++) {
      const x = c * i * STOCK - s * (j - phase) * pitch,
        z = s * i * STOCK + c * (j - phase) * pitch;
      if (x < x0 || x >= x0 + TILE || z < z0 || z >= z0 + TILE || zone(x, z) !== bearing) continue;
      if (hash2(i, j, 7) > 0.055) add('vines', x, z, 0.82 + 0.45 * hash2(i, j, 6));
    }
}

export function growTile(i, j, field, world, buildings, roadAt, cell, grassOnly) {
  const x0 = i * TILE,
    z0 = j * TILE,
    road = {},
    result = [],
    bearings = new Set();
  function add(kind, x, z, h) {
    const margin = kind === 'grass' ? 0.36 : 0.85;
    if (roadAt(x, z, road) && road.distance < road.half + margin) return;
    if (buildings?.surface(x, z)) return;
    const y = rootHeight(world, x, z, cell);
    if (y < 1.6) return;
    const measured = field.height(x, z);
    result.push({kind, x, y, z, h, measured, seed: hash2(x, z, 19)});
  }
  if (!grassOnly) {
    const hedge = field.hedges.get(keyFor(i, j));
    if (hedge)
      for (let k = 0; k < hedge.length; k += 2)
        add('hedgesOn', hedge[k], hedge[k + 1], 1.65 + hash2(hedge[k], hedge[k + 1]));
  }
  for (let u = x0; u < x0 + TILE; u += STEP)
    for (let v = z0; v < z0 + TILE; v += STEP) {
      const tag = field.zone(u + 1, v + 1),
        vine = tag >= VINE;
      if (vine && !grassOnly) {
        bearings.add(tag);
        continue;
      }
      const density = vine ? 0.17 : (tag & 7) / 7;
      if (!density) continue;
      if (grassOnly) {
        const weight = density * (tag >= 16 && !vine ? 0.35 : 1);
        const n = Math.floor(11 * weight + hash2(u, v, 8));
        for (let k = 0; k < n; k++) {
          const x = u + STEP * hash2(u, v, 2 * k),
            z = v + STEP * hash2(u, v, 2 * k + 1);
          add('grass', x, z, 0.15 + 0.31 * hash2(x, z, 3));
        }
      } else if (hash2(u, v, 11) < density * (tag >= 8 && tag < 16 ? 0.57 : 0.105)) {
        add('scrub', u + STEP * hash2(u, v, 2), v + STEP * hash2(u, v, 3), 0.52 + 0.87 * hash2(u, v, 9));
      }
    }
  const fit = field.photoRows && rowFits.get(keyFor(i, j));
  for (const bearing of bearings) vineyard(x0, z0, bearing, field.zone, add, fit);
  return result;
}
