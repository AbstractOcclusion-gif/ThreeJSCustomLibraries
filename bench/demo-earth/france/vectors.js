import {houseStyle} from './house-paint.js';
import {VectorTile} from '@mapbox/vector-tile';
import Pbf from 'pbf';
import {ShapeUtils, Vector2} from 'three';
import {localLayers} from './openmap.js';
import {rasterWays} from './ways.js';
import {OCEAN_SIDE, SEA_NOISE} from '../coast/waterline.js';
import {at} from './grid.js';
import {oceanMask} from './banks.js';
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
    records=[], outline=[], styles=[], lots=[],
    trees = [],
    lights = [],
    seen = new Set(),
    box = new Float32Array(32 * 32);
  box.fill(-Infinity);
  let ceiling=-Infinity;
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
    const rings=f.loadGeometry(), raw = rings[0];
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
    ceiling=Math.max(ceiling,roof);
    const color = osm
      ? [140 + (p.fid % 32), 131 + (p.fid % 24), 123 + (p.fid % 22)]
      : p.usage_1 === 'Industriel'
        ? [145, 151, 154]
        : [149 + (p.fid % 23 || 0), 88, 61];
    // Retain original wall coordinates separately from the eight-value decorative lot.
    const start=outline.length;
    let clipped=false;
    for(const a of ring){
      outline.push((a.x-.5)*t.span,(a.y-.5)*t.span);
      if(a.x<=0||a.x>=1||a.y<=0||a.y>=1)clipped=true;
    }
    const holes=rings.slice(1).filter(r=>r.length>=4&&r.length<=96&&inside(r[0].x,r[0].y,raw))
      .map(r=>r.slice(0,-1).map(a=>new Vector2(a.x/f.extent,a.y/f.extent)));
    const shape=ring.concat(...holes);
    records.push([start,outline.length,Number(!known||osm)+2*Number(clipped)+4*Number(rings.length>1),
      osm?t.key+'/'+p.fid:p.cleabs,p.usage_1,town.length/9]);
    const edge=ring[1].clone().sub(ring[0]), angle=-Math.atan2(edge.y,edge.x);
    const c=Math.cos(angle),sn=Math.sin(angle);
    const dx=ring.map(a=>((a.x-x)*c-(a.y-y)*sn)*t.span);
    const dz=ring.map(a=>((a.x-x)*sn+(a.y-y)*c)*t.span);
    lots.push((x-.5)*t.span,roof,(y-.5)*t.span,angle,Math.max(...dx),Math.max(...dz),h,0);
    const factory=p.usage_1==='Industriel';
    const wood=Math.abs(Math.trunc(Number(p.fid)||0)%3);
    const wall=factory?[158,158,147]:[187+wood*5,176-wood*3,154];
    const style=houseStyle(osm?p.parentId??p.fid:p.cleabs,t.lat,p.usage_1);
    styles.push(...style.roof,factory?0:1,...style.wall,Math.max(1,Math.round(h/3)),...style.wood,factory?3:0,0,0,0,0);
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
    for (const tri of ShapeUtils.triangulateShape(ring, holes))
      for (const j of tri) emit(shape[j], roof, 0, 0, color, 2);
    for(const ring of [shape.slice(0,raw.length-1),...holes])for (let j = 0; j < ring.length; j++) {
      const a = ring[j],
        b = ring[(j + 1) % ring.length],
        w = a.distanceTo(b) * t.span;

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
    records.at(-1).push(town.length/9);
    count++;
  }
  const lines = [];
  const ways = rasterWays(tile.layers, t.span, osm, lines);
  const side = ways ? Math.sqrt(ways.length / 4) : 0;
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
      // Do not seed tree trunks in the road shoulder or the river bed.
      const k = 4 * (Math.floor(y * side) * side + Math.floor(x * side));
      if (ways && Math.min(ways[k], ways[k + 1]) < 187) continue;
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
    ocean:osm && dem.min<=SEA_NOISE ? oceanMask(tile.layers.water,OCEAN_SIDE) : null,
    ways,
    roadLines: lines.length ? new Float32Array(lines) : null,
    records,ceiling,outline:new Float32Array(outline),lots:new Float32Array(lots),styles:new Uint8Array(styles),
    town: new Float32Array(town),
    trees: new Float32Array(trees),
    lights: new Float32Array(lights),
    box,
    count,
    estimates,
    partial,
  };
}
