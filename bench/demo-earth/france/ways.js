import {principalRiver, mainRoad, showChannel} from '../networks/hierarchy.js';
import {waterPolygons} from './banks.js';
// North-first. Use the same signed distances in metres and downstream
// phase as scripts/earth/bake-fields.mjs. Never rasterise in the frame loop.
const extent = 512;
export const waySize = extent;
// Four texels align the last sampled mip (LOD 2) with the adjacent atlas.
export const wayBorder = 4;
export const wayAtlasSize = waySize + 2 * wayBorder;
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
  road: 4,
  pedestrian: 3,
  unclassified: 4,
  living_street: 4,
};
// How far a centre line carries its current into the mapped water around it, in metres.
// It only turns still water into flowing water, up to the banks that the polygon gives.
const MAPPED_RIVER_REACH = 90;
function currentReach(p, osm) {
  if (osm) return p.class === 'river' ? MAPPED_RIVER_REACH : 0;
  if (/(?:plus de|supérieur.*à) 50/i.test(p.classe_de_largeur)) return MAPPED_RIVER_REACH;
  return /15 et 50/.test(p.classe_de_largeur) ? 30 : /5 et 15/.test(p.classe_de_largeur) ? 10 : 5;
}
const schematic = (p) => /^(true|oui|1)$/i.test(p.fictif);
// TerraSketch separates paved roads, vehicle tracks and foot traffic.
// Keep those classes in B outside water, sharing the existing atlas.
const FOOT = 1, TRACK = 2;
function trailType(p, osm) {
  if (osm) {
    if (p.class === 'track' || p.subclass === 'track') return TRACK;
    if (p.surface === 'unpaved' && Object.hasOwn(widths, p.class)) return TRACK;
    return /^(path|footway|bridleway|cycleway|steps)$/.test(p.class) ? FOOT : 0;
  }
  if (/^(Chemin|Route empierrée)$/i.test(p.nature)) return TRACK;
  return /^(Sentier|Piste cyclable|Escalier)$/i.test(p.nature) ? FOOT : 0;
}
function width(p, osm, river, trail) {
  if (osm) {
    if (p.brunnel || Number(p.layer) || p.tunnel || p.bridge || p.indoor) return 0;
    if (river) {
      const w = {river: 13, canal: 9, stream: 3.5}[p.class];
      return w && !Number(p.intermittent) ? clamp(Number(p.width) || w, 2, 36) : 0;
    }
    if (trail) return clamp(Number(p.width) || (trail === TRACK ? 3.5 : 2), 1, 6);
    const w = widths[String(p.class).replace(/_link$/, '')];
    return w ? clamp(Number(p.width) || w, 2.4, 16) : 0;
  }
  if (Number(p.position_par_rapport_au_sol) || (!river && schematic(p)))
    return 0;
  if (river) {
    if (!/^(Ecoulement naturel|Canal|Retenue)$/i.test(p.nature) || p.persistance !== 'Permanent') return 0;
    return /15 et 50/.test(p.classe_de_largeur) ? 19 : /5 et 15/.test(p.classe_de_largeur) ? 8 : 4.5;
  }
  if (/bac|ferrée|maritime/i.test(p.nature)) return 0;
  if (trail) return clamp(Number(p.largeur_de_chaussee) || (trail === TRACK ? 3.5 : 2), 1, 6);
  return clamp(Number(p.largeur_de_chaussee) || (Number(p.importance) <= 3 ? 7 : 4), 3, 14);
}
// Extend the static tag to the dry texel across a bank. Linear filtering
// against neutral lake bytes would otherwise invent a moving phase.
// This runs after checking centre-line hints, and never grows the wet mask.
function channelBank(flowing, i, n) {
  const x = i % n;
  for (let j = i - n; j <= i + n; j += n) {
    if (flowing[j] || (x && flowing[j - 1]) || (x < n - 1 && flowing[j + 1])) return true;
  }
  return false;
}

export function rasterWays(layers, span, osm = false, lines = null) {
  const n = osm ? extent : extent / 2,
    step = span / n;
  // IGN carries the current through wide river polygons on schematic
  // centre lines. These are direction hints, never evidence of new water.
  const surfaces = osm ? layers.water : layers.surface_hydrographique;
  const flowing = surfaces ? new Uint8Array(n * n) : null;
  const banks = waterPolygons(surfaces, n, step, flowing);
  let hints;
  let data,
    budget = 400000,
    segments = 0,
    painted = false;
  function segment(a, b, scale, half, channel, run, hint, trail, detail) {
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
          if (hint) {
            if (!flowing[k / 4] || d >= 0) continue;
            // The nearest line owns the phase, across the whole width of the river.
            const rank = 1 + Math.floor((-254 * d) / half);
            hints ??= new Uint8Array(n * n);
            if (hints[k / 4] >= rank) continue;
            hints[k / 4] = rank;
          } else {
            if (value >= data[k + channel] || (trail && data[k] < 170 && data[k + 2] >= 128)) continue;
            data[k + channel] = value;
          }
          painted = true;
          if (!channel) {
            data[k + 2] = trail === FOOT ? 0 : trail === TRACK ? 52 : 128;
            data[k + 3] = 128;
          }
          if (!channel && detail && d < 0) {
            // Reserve BA on the road interior for centre dashes. A water
            // channel drawn later owns the phase at any crossing.
            const along = run + t * len * step;
            data[k + 2] = 128 + Math.round(127 * clamp(1 - (d + half) / (step * 0.84), 0, 1));
            data[k + 3] = Math.round(127 + 126 * Math.cos((along * Math.PI) / 6));
          }
          if (channel && !detail) {
            // Reserve BA = 0,0 for static lines, including their filter halo.
            // A real phase centred on (128,128) has B+A >= 77. Still water
            // stays at (128,128). R and G keep their original contact distances.
            data[k + 2] = data[k + 3] = 0;
          } else if (channel) {
            const angle = ((run + t * len * step) * Math.PI) / 24;
            data[k + 2] = 128 + Math.round(126 * Math.cos(angle));
            data[k + 3] = 128 + Math.round(126 * Math.sin(angle));
          }
        }
    }
    return len * step;
  }
  // Reserve part of the original budget for water even on dense road tiles.
  const waterReserve = (osm ? layers.waterway : layers.troncon_hydrographique) ? 90000 : 0;
  budget -= waterReserve;
  for (const [layer, channel] of [
    [osm ? layers.transportation : layers.troncon_de_route, 0],
    [osm ? layers.waterway : layers.troncon_hydrographique, 1],
  ]) {
    if (channel) {
      budget += waterReserve;
      segments = 0;
    }
    if (!layer) continue;
    const limit = waterReserve ? (channel ? 1800 : 4200) : 6000;
    // A dense network of paths must not displace principal streets or rivers.
    const trails = [];
    const count = Math.min(4096, layer.length);
    for (let i = 0; i < count + trails.length && budget > 0 && segments < limit; i++) {
      const f = i < count ? layer.feature(i) : trails[i - count],
        p = f.properties;
      if (f.type !== 2 || !(f.extent > 0)) continue;
      const hint = channel && !osm && schematic(p);
      if (hint && !flowing) continue;
      const trail = channel ? 0 : trailType(p, osm);
      if (trail && i < count) {
        trails.push(f);
        continue;
      }
      const w = width(p, osm, channel, trail);
      if (!w) continue;
      const detail = channel ? principalRiver(p, osm, w) : !trail && mainRoad(p, osm, w);
      // Reject minor lines before decoding geometry. No painted trace,
      // submerged contact or interruption in a road at a hidden crossing.
      if (channel && !showChannel(p, detail)) continue;
      // Preserve coverage between texel centres on the 3–5 m streamed grid.
      // Keep optical coverage independent of the surveyed carriageway width.
      const minimum = trail === TRACK ? 1.34 : trail === FOOT ? 1.1 : 1.2;
      const stroke = channel ? w : Math.max(w, Math.min(5, step * minimum));
      // Share the filtered centre lines with the terrain worker. The raster
      // widens narrow trails to keep them visible, the roadbed does not.
      const grade = lines && !channel && !/^(Escalier|steps)$/i.test(p.nature || p.subclass || p.class)
        && !/pont|tunnel|passerelle|viaduc/i.test(p.franchissement || '')
        && !p.bridge && !p.tunnel;
      const draw = (path, half, hint) => {
        let run = 0;
        for (let j = 1; j < path.length && budget > 0 && segments++ < limit; j++) {
          const a = path[j - 1], b = path[j];
          const distance = segment(a, b, n / f.extent, half, channel, run, hint, trail, detail);
          if (grade && distance > 0)
            lines.push(a.x / f.extent, a.y / f.extent, b.x / f.extent, b.y / f.extent, w, trail);
          run += distance;
        }
      };
      const reach = channel && flowing && detail ? currentReach(p, osm) : 0;
      for (const path of f.loadGeometry()) {
        if (channel && p.sens_de_l_ecoulement === 'Sens inverse') path.reverse();
        if (!hint) draw(path, stroke / 2, false);
        if (hint || reach > stroke / 2) draw(path, Math.max(reach, stroke / 2), true);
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
      const channel = data[k + 1] < 170 || hints?.[i];
      data[k + 1] = Math.min(data[k + 1], clamp(Math.round(17 * (10 - metres)), 0, 255));
      // A narrow feeder must not turn a reservoir into a painted stripe.
      const paint = data[k + 2] === 0 && data[k + 3] === 0;
      if (!channel || (paint && metres > 0)) {
        // A channel polygon supplies banks, never proof of a major river.
        const stillPaint = metres > 0 ? flowing[i] : paint || channelBank(flowing, i, n);
        data[k + 2] = data[k + 3] = stillPaint ? 0 : 128;
      }
    }
  }
  return painted || banks ? data : null;
}
