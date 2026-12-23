import {waterPolygons} from './banks.js';
// North-first. Use the same signed distances in metres and downstream
// phase as scripts/earth/bake-fields.mjs. Never rasterise in the frame loop.
const extent = 512;
export const waySize = extent;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const widths = {
  motorway: 10,
  trunk: 9,
  primary: 7,
  secondary: 6.5,
  tertiary: 6,
  minor: 5,
  residential: 5,
  service: 3.6,
  track: 3,
  unclassified: 4,
  living_street: 4,
};
function width(p, osm, river) {
  if (osm) {
    if (p.brunnel || Number(p.layer) || p.tunnel || p.bridge || p.indoor) return 0;
    if (river) return {river: 13, canal: 9, stream: 3.5}[p.class] || 0;
    const w = widths[String(p.class).replace(/_link$/, '')];
    return w ? clamp(Number(p.width) || w, 2.4, 16) : 0;
  }
  if (Number(p.position_par_rapport_au_sol) || p.fictif === true || /^(true|oui|1)$/i.test(p.fictif))
    return 0;
  if (river) {
    if (!/^(Ecoulement naturel|Canal|Retenue)$/i.test(p.nature) || p.persistance !== 'Permanent') return 0;
    return /15 et 50/.test(p.classe_de_largeur) ? 19 : /5 et 15/.test(p.classe_de_largeur) ? 8 : 4.5;
  }
  if (/bac|escalier|sentier|chemin|piste cyclable|ferrée|maritime/i.test(p.nature)) return 0;
  return clamp(Number(p.largeur_de_chaussee) || (Number(p.importance) <= 3 ? 7 : 4), 3, 14);
}
export function rasterWays(layers, span, osm = false) {
  const n = osm ? extent : extent / 2,
    step = span / n;
  const banks = waterPolygons(osm ? layers.water : layers.surface_hydrographique, n, step);
  let data,
    budget = 400000,
    segments = 0,
    painted = false;
  function segment(a, b, scale, half, channel, run) {
    const x0 = a.x * scale,
      y0 = a.y * scale,
      dx = (b.x - a.x) * scale,
      dy = (b.y - a.y) * scale;
    const len = Math.hypot(dx, dy);
    if (!len) return 0;
    // Divide long diagonal strokes into short windows rather than scanning
    // the whole bounding rectangle. Buffered endpoints can be outside.
    const radius = (half + 5) / step;
    const chunks = Math.min(96, Math.ceil(len / 24));
    for (let s = 0; s < chunks; s++) {
      const left = x0 + ((s + (dx < 0 ? 1 : 0)) * dx) / chunks,
        top = y0 + ((s + (dy < 0 ? 1 : 0)) * dy) / chunks;
      const x1 = Math.max(0, Math.floor(left - radius)),
        y1 = Math.max(0, Math.floor(top - radius));
      const x2 = Math.min(n, Math.ceil(left + Math.abs(dx) / chunks + radius)),
        y2 = Math.min(n, Math.ceil(top + Math.abs(dy) / chunks + radius));
      if (x2 <= x1 || y2 <= y1) continue;
      budget -= (x2 - x1) * (y2 - y1);
      if (budget < 0) return 0;
      if (!data) {
        data = new Uint8Array(n * n * 4);
        for (let i = 0; i < data.length; i += 4) {
          data[i] = data[i + 1] = 255;
          data[i + 2] = data[i + 3] = 128;
        }
      }
      for (let j = y1; j < y2; j++)
        for (let i = x1; i < x2; i++) {
          const x = i + 0.5 - x0,
            y = j + 0.5 - y0,
            t = clamp((x * dx + y * dy) / (len * len), 0, 1);
          const d = Math.sqrt((x - dx * t) ** 2 + (y - dy * t) ** 2) * step - half;
          const k = 4 * (j * n + i),
            value = clamp(Math.round(17 * (d + 10)), 0, 255);
          if (value >= data[k + channel]) continue;
          data[k + channel] = value;
          painted = true;
          if (!channel && half >= 3.1 && d < 0) {
            // Reserve BA on the road interior for centre dashes. A water
            // channel drawn later owns the phase at any crossing.
            const along = run + t * len * step;
            data[k + 2] = Math.round(255 * clamp(1 - (d + half) / (step * 0.84), 0, 1));
            data[k + 3] = Math.round(127 + 126 * Math.cos((along * Math.PI) / 6));
          }
          if (channel) {
            const angle = ((run + t * len * step) * Math.PI) / 24;
            data[k + 2] = 128 + Math.round(126 * Math.cos(angle));
            data[k + 3] = 128 + Math.round(126 * Math.sin(angle));
          }
        }
    }
    return len * step;
  }
  for (const [layer, channel] of [
    [osm ? layers.transportation : layers.troncon_de_route, 0],
    [osm ? layers.waterway : layers.troncon_hydrographique, 1],
  ]) {
    if (!layer) continue;
    for (let i = 0; i < Math.min(4096, layer.length) && budget > 0 && segments < 6000; i++) {
      const f = layer.feature(i),
        p = f.properties;
      if (f.type !== 2 || !(f.extent > 0)) continue;
      const w = width(p, osm, channel);
      if (!w) continue;
      for (const path of f.loadGeometry()) {
        if (channel && p.sens_de_l_ecoulement === 'Sens inverse') path.reverse();
        let run = 0;
        for (let j = 1; j < path.length && budget > 0 && segments++ < 6000; j++)
          run += segment(path[j - 1], path[j], n / f.extent, w / 2, channel, run);
      }
    }
  }
  if (banks) {
    if (!data) {
      data = new Uint8Array(n * n * 4);
      data.fill(255);
    }
    for (let i = 0; i < banks.length; i++) {
      const metres = banks[i],
        k = 4 * i;
      if (metres <= -5) continue;
      // Preserve current phase on a mapped river within a water polygon.
      const channel = data[k + 1] < 170;
      data[k + 1] = Math.min(data[k + 1], clamp(Math.round(17 * (10 - metres)), 0, 255));
      if (!channel) data[k + 2] = data[k + 3] = 128;
    }
  }
  return painted || banks ? data : null;
}
