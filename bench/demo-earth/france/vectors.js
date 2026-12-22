import {VectorTile} from '@mapbox/vector-tile';
import Pbf from 'pbf';
import {ShapeUtils, Vector2} from 'three';
import {localLayers} from './openmap.js';
import {at} from './grid.js';
const inside = (x, y, r) => {
  let hit = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i],
      b = r[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
};
// Bound generated geometry even in the middle of Paris. Never claim an obstacle inventory.
export function features(bytes, t, dem, osm = false) {
  const tile = new VectorTile(new Pbf(new Uint8Array(bytes)));
  const layers = osm ? localLayers(tile.layers) : tile.layers;
  const town = [],
    trees = [],
    lights = [],
    seen = new Set(),
    box = new Float32Array(32 * 32);
  box.fill(-Infinity);
  let count = 0,
    estimates = 0,
    partial = false;
  const height = osm ? (x, y) => at(dem, x, y) : (x, y) => at(dem, ((t.x % 2) + x) / 2, ((t.y % 2) + y) / 2);
  const buildings = layers.batiment;
  for (let i = 0; i < (buildings?.length || 0); i++) {
    if (i >= 3500 || town.length > 270000) {
      partial = true;
      break;
    }
    const f = buildings.feature(i),
      p = f.properties;
    if (seen.has(p.cleabs) || !p.cleabs) continue;
    const raw = f.loadGeometry()[0];
    if (!raw || raw.length < 4 || raw.length > 96) continue;
    const ring = raw.slice(0, -1).map((a) => new Vector2(a.x / f.extent, a.y / f.extent));
    const x = ring.reduce((a, b) => a + b.x, 0) / ring.length,
      y = ring.reduce((a, b) => a + b.y, 0) / ring.length;
    if (x < 0 || y < 0 || x >= 1 || y >= 1) continue;
    const base = height(x, y);
    if (!Number.isFinite(base)) continue;
    seen.add(p.cleabs);
    const known = p.hauteur > 1 && p.hauteur < 450;
    if (!known || osm) estimates++;
    const h = known ? p.hauteur : 7,
      roof = base + h;
    const color = osm
      ? [140 + (p.fid % 32), 131 + (p.fid % 24), 123 + (p.fid % 22)]
      : p.usage_1 === 'Industriel'
        ? [145, 151, 154]
        : [149 + (p.fid % 23 || 0), 88, 61];
    const emit = (a, b, u, v, ink, type) =>
      town.push((a.x - 0.5) * t.span * 32, b * 32, (a.y - 0.5) * t.span * 32, u * 32, v * 32, ...ink, type);
    const ix = ring.map((a) => Math.floor(a.x * 32)),
      iy = ring.map((a) => Math.floor(a.y * 32));
    for (let j = Math.max(0, Math.min(...iy)); j <= Math.min(31, Math.max(...iy)); j++)
      for (let k = Math.max(0, Math.min(...ix)); k <= Math.min(31, Math.max(...ix)); k++)
        box[j * 32 + k] = Math.ceil(
          Math.max(box[j * 32 + k], roof, Number(p.altitude_maximale_toit) || -Infinity),
        );
    lights.push(x, y);
    for (const tri of ShapeUtils.triangulateShape(ring, []))
      for (const j of tri) emit(ring[j], roof, 0, 0, color, 2);
    for (let j = 0; j < ring.length; j++) {
      const a = ring[j],
        b = ring[(j + 1) % ring.length],
        w = a.distanceTo(b) * t.span;
      const wall = [187, 176, 154];
      for (const [point, u, v] of [
        [a, 0, -6],
        [a, 0, h],
        [b, w, h],
        [b, w, h],
        [b, w, -6],
        [a, 0, -6],
      ])
        emit(point, base + v, u, v, wall, 1);
    }
    count++;
  }
  const veg = layers.zone_de_vegetation;
  let seed = ((t.x * 73856093) ^ (t.y * 19349663)) >>> 0;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  let work = 0;
  for (let i = 0; i < Math.min(osm ? 512 : 128, veg?.length || 0) && trees.length < 4800; i++) {
    const f = veg.feature(i);
    if (!/forêt|bois|haie|bosquet|peupleraie/i.test(f.properties.nature)) continue;
    const rings = f.loadGeometry(),
      r = rings[0];
    if (!r?.length || r.length > 3500) continue;
    const xx = r.map((a) => a.x / f.extent),
      yy = r.map((a) => a.y / f.extent);
    const left = Math.max(0, Math.min(...xx)),
      top = Math.max(0, Math.min(...yy)),
      width = Math.min(1, Math.max(...xx)) - left,
      depth = Math.min(1, Math.max(...yy)) - top;
    if (width <= 0 || depth <= 0) continue;
    for (let j = 0; j < width * depth * 1900 && trees.length < 4800; j++) {
      if ((work += r.length) > 1500000) break;
      const x = left + width * rand(),
        y = top + depth * rand();
      if (
        !inside(x * f.extent, y * f.extent, r) ||
        rings.slice(1).some((q) => inside(x * f.extent, y * f.extent, q))
      )
        continue;
      const g = height(x, y);
      if (Number.isFinite(g))
        trees.push(
          (x - 0.5) * t.span,
          g - 1,
          (y - 0.5) * t.span,
          8 + 10 * rand(),
          3 + rand() * 3,
          (rand() > 0.65 ? -1 : 1) * (0.78 + rand() * 0.28),
        );
    }
  }
  return {
    town: new Float32Array(town),
    trees: new Float32Array(trees),
    lights: new Float32Array(lights),
    box,
    count,
    estimates,
    partial,
  };
}
