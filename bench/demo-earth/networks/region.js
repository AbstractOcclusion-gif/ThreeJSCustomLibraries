import {VectorTile} from '@mapbox/vector-tile';
import Pbf from 'pbf';
import {waterPolygons} from '../france/banks.js';

// One small mask of the principal rivers and lakes for each zoom 12 tile, where the
// detailed vectors would be far too heavy. Rasterised in the worker.
export const REGION_SIDE = 512;
const ZERO = 128, // of a byte: the bank
  PER_METRE = 2, // units
  REACH = 64, // metres either side that a byte can hold
  WIDEST = 24, // texels of a stroke segment scanned at once
  MOST_SEGMENTS = 30000;
// IGN's light map draws rivers in classes. Smaller ones stay with the photograph, by the
// same rule as the close atlas. Metres across, typical of each class.
const PLAN_RIVERS = {COURS_D_EAU_LAR: 22, COURS_D_EAU_MOY: 9},
  OSM_RIVER = 16;
const literal = (x) => (Number.isInteger(x) ? x + '.' : String(x));
export const REGION = {
  near: '4.,9.,footprint', // metres across a pixel: the close atlas ends, this one starts
  far: '60.,150.,footprint',
  texelMetres: literal(14),
  softMetres: literal(7),
  zero: literal(ZERO),
  perMetre: literal(PER_METRE),
  paint: literal(0.62), // of the photograph, which shows the river as well
};

const filtered = (layer, accept, properties) => {
  const kept = [];
  for (let i = 0; i < (layer?.length ?? 0); i++) {
    const feature = layer.feature(i),
      p = accept(feature.properties) && properties(feature.properties);
    if (p) kept.push({type: feature.type, extent: feature.extent, properties: p, loadGeometry: () => feature.loadGeometry()});
  }
  return {length: kept.length, feature: (i) => kept[i]};
};
// Both providers in the terms of OpenMapTiles, which banks.js reads.
function normalise(layers, osm) {
  if (osm)
    return {
      water: layers.water,
      lines: filtered(
        layers.waterway,
        (p) => p.class === 'river' && !Number(p.intermittent) && !p.brunnel,
        (p) => ({metres: Number(p.width) || OSM_RIVER}),
      ),
    };
  return {
    water: filtered(layers.hydro_surf, (p) => p.symbo === 'SURFACE_D_EAU', () => ({class: 'lake'})),
    lines: filtered(layers.hydro_reseau, (p) => PLAN_RIVERS[p.symbo], (p) => ({metres: PLAN_RIVERS[p.symbo]})),
  };
}

// Signed metres into the water, positive in it, as one byte per texel. Null without any.
export function riverMask(layers, span, osm) {
  const n = REGION_SIDE,
    step = span / n,
    {water, lines} = normalise(layers, osm),
    into = waterPolygons(water, n, step) ?? new Float32Array(n * n).fill(-REACH),
    reach = REACH / step;
  let wet = into.some((d) => d > 0),
    segments = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines.feature(i),
      scale = n / line.extent,
      half = line.properties.metres / 2;
    if (line.type !== 2) continue;
    for (const path of line.loadGeometry())
      for (let k = 1; k < path.length && segments < MOST_SEGMENTS; k++) {
        const ax = path[k - 1].x * scale,
          ay = path[k - 1].y * scale,
          dx = path[k].x * scale - ax,
          dy = path[k].y * scale - ay,
          length = Math.hypot(dx, dy);
        if (!length) continue;
        segments++;
        const parts = Math.ceil(length / WIDEST);
        for (let s = 0; s < parts; s++) {
          const x0 = ax + (dx * s) / parts,
            y0 = ay + (dy * s) / parts,
            ux = dx / parts,
            uy = dy / parts,
            square = ux * ux + uy * uy;
          const left = Math.max(0, Math.floor(Math.min(x0, x0 + ux) - reach)),
            right = Math.min(n - 1, Math.ceil(Math.max(x0, x0 + ux) + reach)),
            top = Math.max(0, Math.floor(Math.min(y0, y0 + uy) - reach)),
            bottom = Math.min(n - 1, Math.ceil(Math.max(y0, y0 + uy) + reach));
          for (let y = top; y <= bottom; y++)
            for (let x = left; x <= right; x++) {
              const px = x + 0.5 - x0,
                py = y + 0.5 - y0,
                t = Math.max(0, Math.min(1, (px * ux + py * uy) / square)),
                d = half - Math.hypot(px - ux * t, py - uy * t) * step,
                at = y * n + x;
              if (d > into[at]) into[at] = d;
              if (d > -step) wet = true;
            }
        }
      }
  }
  if (!wet) return null;
  return Uint8Array.from(into, (d) => Math.max(0, Math.min(255, Math.round(ZERO + PER_METRE * d))));
}
export const decodeRivers = (bytes, t, osm) =>
  riverMask(new VectorTile(new Pbf(new Uint8Array(bytes))).layers, t.span, osm);
