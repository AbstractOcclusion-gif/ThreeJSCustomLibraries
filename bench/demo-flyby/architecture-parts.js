import {finish as F} from './architecture-batch.js';
import {TYPES} from './true-colours.js';

const iron = 0x343737,
  limestone = 0xe3cdb1,
  zinc = 0x79817f,
  tile = 0xb15b3c;
const canvas = [0xb44832, 0x297979, 0xcc882f, 0x784358];
const signs = [-1, 1];
const quarter = Math.PI / 2;
const FLAT = 0.2; // m, a roof with less rise carries plant, not chimneys
const fract = (x) => x - Math.floor(x);

function services(a, b) {
  // Keep the entire square around the touchdown marking free, even on the short pads.
  const {w, d} = b;
  if (w - d < 4) return;
  for (const s of signs) {
    const x = s * (w - 2);
    a.panel(s * (w - 0.2), 0.46, 0, 2 * d - 0.4, 0.9, iron, F.rail, 0, s * quarter);
    a.box(s * (w - 0.2), 0.94, 0, 0.065, 0.065, 2 * d - 0.4, zinc);
    for (const t of signs) {
      a.box(x, 0.94, t * (d - 0.2), 3.7, 0.065, 0.065, zinc);
      a.panel(x, 0.46, t * (d - 0.2), 3.7, 0.9, iron, F.rail);
      a.box(s * (w - 0.2), 0.54, t * (d - 0.2), 0.13, 1.08, 0.13, zinc);
      a.box(s * (w - 0.2), 1.16, t * (d - 0.2), 0.16, 0.19, 0.16, 0xef4830, F.lamp);
    }
    const z = s * d * 0.45;
    a.box(x, 0.13, z, 2.4, 0.24, 1.47, iron);
    a.box(x, 0.69, z, 2.21, 0.96, 1.28, 0xbab9a8);
    a.box(x, 1.2, z, 2.32, 0.08, 1.37, 0xe6e1d4);
    for (const t of signs) {
      a.panel(x + t * 0.54, 1.25, z, 0.99, 0.99, zinc, F.fan, -quarter);
      a.panel(x, 0.7, z + t * 0.656, 1.94, 0.76, zinc, F.louvre);
    }
    a.box(x, 0.072, 0, 0.16, 0.135, d, zinc);
  }
}

function stack(a, x, y, z, seed, near) {
  const height = 1.22 + seed * 0.76;
  a.box(
    x,
    y + height / 2 - 0.45,
    z,
    0.73,
    height + 0.9,
    0.53,
    seed > 0.42 ? 0xc88059 : limestone,
    seed > 0.42 ? F.brick : F.plain,
  );
  a.box(x, y + height, z, 0.9, 0.16, 0.69, limestone);
  if (!near) return;
  a.box(x, y + height - 0.16, z, 0.79, 0.095, 0.58, 0x8e6048);
  for (const sign of signs) {
    const u = x + sign * 0.195;
    a.pot(u, y + height + 0.27, z, 0.27, 0.39, tile);
    a.pot(u, y + height + 0.48, z, 0.32, 0.08, 0xcb7852);
    a.pot(u, y + height + 0.523, z, 0.21, 0.012, iron);
  }
}

export function roof(a, b, near) {
  const {w, d, x, z, top, c, s, seed, rise} = b;
  a.frame(x, top, z, c, s, b.fade);
  if (b.hull) {
    // Choose the centroid of the largest actual roof triangle. Never
    // bridge an open court with the old rectangular ridge or railings.
    const {triangles, points, factor} = b.hull;
    let area = 0,
      px,
      pz;
    for (let i = 0; i < triangles.length; i += 3) {
      const [x0, z0] = points[triangles[i]],
        [x1, z1] = points[triangles[i + 1]],
        [x2, z2] = points[triangles[i + 2]];
      const size = Math.abs((x1 - x0) * (z2 - z0) - (x2 - x0) * (z1 - z0));
      if (size > area) {
        area = size;
        px = (x0 + x1 + x2) / 3;
        pz = (z0 + z1 + z2) / 3;
      }
    }
    if (area < 9) return;
    const u = (px - x) * c - (pz - z) * s,
      v = (px - x) * s + (pz - z) * c,
      y = rise * factor(px, pz);
    if (b.factory || rise < FLAT) {
      if (area > 36) {
        a.box(u, y + 0.32, v, 1.9, 0.84, 1.28, zinc);
        a.panel(u, y + 0.76, v, 0.96, 0.96, iron, F.fan, -quarter);
      }
    } else if (seed > 0.18) stack(a, u, y, v, seed, near);
    return;
  }
  if (!rise) return services(a, b);
  const inset = (seed >= 0.49 ? 0.72 : 0.035) * d;
  const halfRidge = w - inset;
  if (b.clay && halfRidge > 0.3) a.box(0, rise + 0.016, 0, 2 * halfRidge, 0.16, 0.28, 0xd18a61, F.coping);
  const side = seed > 0.5 ? 1 : -1;
  const u = side * (w - inset * 0.8) * 0.62;
  if (!b.factory && fract(seed * 13.4) > 0.14) {
    stack(a, u, rise * 0.78, 0.22 * d, seed, near);
    if (w > 8 && seed > 0.37) stack(a, -u, rise * 0.78, -0.22 * d, 1 - seed, near);
  }
  if (near && seed < 0.45) {
    const x = -halfRidge * 0.48;
    a.box(x, rise + 1, 0, 0.055, 2.3, 0.055, zinc);
    a.box(x, rise + 2, 0, 1.65, 0.048, 0.048, iron);
    for (let i = -1; i <= 1; i++) a.box(x + i * 0.53, rise + 2, 0, 0.045, 0.045, 1.1 - 0.24 * i, zinc);
  }
  // Match the long faces of the hip roof. Offset from the plane along its normal.
  if (d < 2.1 || fract(seed * 73) < 0.42) return;
  const angle = Math.atan2(rise, d),
    pitch = -side * angle;
  const solar = w > 4.4 && seed > 0.59;
  const width = Math.min((w - inset * 0.7) * 1.6, solar ? 3.55 : 1.04);
  const depth = Math.min(d * 0.55, solar ? 1.64 : 1.29);
  const h = rise * 0.42;
  const v = -side * d * 0.58;
  a.box(0, h + 0.075, v, width + 0.15, 0.17, depth + 0.15, solar ? iron : limestone, F.plain, pitch);
  a.panel(
    0,
    h + 0.075 + 0.095 * Math.cos(pitch),
    v + 0.095 * Math.sin(pitch),
    width,
    depth,
    0x233541,
    solar ? F.solar : F.glass,
    pitch - quarter,
  );
}

// How far (m) balconies, galleries and awnings stand out from the wall.
export const OVERHANG = 1.3;

function shade(a, x, y, w, colour) {
  for (const s of signs) a.drip(x + s * 0.44 * w, y - 0.61, 1.18);
  a.shadow(x, y, w * 1.19, 1.28);
  a.box(x, y - 0.22, 0.57, w, 0.065, 1.26, colour, F.awning, 0.36);
  a.box(x, y - 0.53, 1.14, w, 0.19, 0.046, colour, F.awning);
}

function balcony(a, x, y, w, rand, near) {
  if (near) for (const s of signs) a.drip(x + s * 0.42 * w, y - 0.08, 1.086);
  const railY = y + 0.57;
  a.shadow(x, y, w * 1.24, 1.12);
  a.box(x, y, 0.52, w, 0.18, 1.09, limestone);
  a.panel(x, railY, 1.015, w - 0.08, 0.94, iron, F.rail);
  a.box(x, y + 1.05, 1.015, w, 0.06, 0.068, iron);
  for (const s of signs) {
    a.panel(x + s * (w / 2 - 0.04), railY, 0.51, 1.02, 0.94, iron, F.rail, 0, s * quarter);
    if (near) a.box(x + s * w * 0.32, y - 0.25, 0.26, 0.14, 0.15, 0.78, 0xb49b7d, F.plain, -0.55);
  }
  if (rand > 0.38) {
    const u = x + (rand > 0.7 ? -0.18 : 0.18) * w;
    a.box(u, y + 0.87, 1.13, 0.91, 0.23, 0.26, tile);
    a.box(u, y + 0.98, 1.13, 0.96, 0.08, 0.29, 0xcb794e);
    a.panel(u, y + 1.1, 1.29, 1.13, 0.41, rand > 0.64 ? 0xf34035 : 0xe05089, F.planter);
    a.panel(u, y + 1.045, 1.14, 1.08, 0.4, 0xe32630, F.planter, -quarter);
  }
}

// One slab and parapet along the whole front, as on the blocks of the 1960s.
function gallery(a, span, floor, wall) {
  const width = 2 * span - 0.4;
  a.shadow(0, floor, width, 1.12);
  a.box(0, floor, 0.55, width, 0.16, 1.15, limestone);
  a.box(0, floor + 0.52, 1.08, width, 0.92, 0.08, wall);
}

// Match the C04 façade shader's bay centres and open/closed pattern.
// Storeys are counted from the eaves down, regardless of terrain slope.
export function frontage(a, b, k, p, near, full, edge) {
  const {x, z, top, w, d, c, s, height, levels, wood, seed} = b;
  const span = edge ? edge.span : k % 2 ? d : w,
    offset = k % 2 ? w : d;
  const cos = edge ? edge.c : k === 0 ? c : k === 1 ? -s : k === 2 ? -c : s;
  const sin = edge ? edge.s : k === 0 ? s : k === 1 ? c : k === 2 ? -s : -c;
  const ox = edge?.x ?? x + offset * sin,
    oz = edge?.z ?? z + offset * cos;
  if ((p.x - ox) * sin + (p.z - oz) * cos < -1 || b.cover[k] > 214) return;
  a.frame(ox, top, oz, cos, sin, b.fade);
  a.box(0, -0.08, 0.095, span * 2, 0.21, 0.21, zinc);
  if (!near && b.factory) return;
  a.shadow(0, -0.08, span * 2.35, 0.61);
  a.box(span - 0.19, -height * 0.5, 0.1, 0.112, height, 0.115, zinc);
  if(edge?.role>=7)return;
  if (b.factory || edge?.role===5 || edge?.role===6) return;
  const bays = edge?.bays || Math.max(1, Math.floor((2 * span) / (2.85 + 0.9 * seed) + 0.35));
  const step = (2 * span) / bays,
    storey = height / levels;
  const colour = canvas[Math.floor(fract(27 * seed + k * 0.37) * canvas.length)];
  const type = b.type,
    overRoad = edge ? edge.overRoad : b.overRoad?.[k],
    galleries = !overRoad && type === TYPES.block && bays >= 3;
  for (let f = 0; f < levels; f++) {
    if (galleries && f < levels - 1 && !full()) gallery(a, span, -(f + 0.88) * storey, b.wall);
    for (let j = 0; j < bays; j++) {
      if (full()) return;
      const bay = !edge && (k === 1 || k === 2) ? bays - 1 - j : j;
      const rand = fract(53 * seed + bay * 0.713 + f * 0.371 + bay * f * 0.39);
      const u = (j + 0.5) * step - span,
        y = -(f + 0.5) * storey;
      const shop = (edge?.role ? edge.role===3||edge.role===4 : b.shop) && f===levels-1;
      if(edge?.door===j+1 && f===levels-1 && !shop) {
        const canopy=Math.min(1.9,step*.68);
        a.box(u,-height+2.49,.21,canopy,.12,.52,limestone);
        a.shadow(u,-height+2.43,canopy,.45);
        continue;
      }
      // Blind bays of the façade shader.
      if (type && !shop && fract(rand * 7.3) < type.blind) continue;
      const deck =
        !shop &&
        !overRoad &&
        (!type || type.balconies) &&
        f < levels - 1 &&
        b.cover[k] < 156 &&
        rand > 0.16 &&
        (fract(seed * 29 + bay * 0.43 + k * 0.37) > 0.46 || (f === levels - 2 && seed > 0.44));
      if (shop) {
        if (rand > 0.2 && !overRoad) shade(a, u, y + storey * 0.38, step * 0.92, colour);
        continue;
      }
      const floor = y - 0.38 * storey;
      const h = (deck ? 0.632 : type ? 2 * type.height : 0.505) * storey;
      const centre = deck ? floor + h * 0.5 : y;
      if (deck) {
        a.panel(u, centre, 0.04, step * 0.36, h, rand > 0.52 ? 0x253339 : 0x303f48, F.glass);
        balcony(a, u, floor, step * 0.84, rand, near);
        if (rand > 0.8) shade(a, u, y + 0.29 * storey, step * 0.81, colour);
      } else if (near && !galleries)
        a.box(u, y - (type ? type.height + 0.02 : 0.27) * storey, 0.1, step * (type ? 2 * type.width + 0.12 : 0.46), 0.1, 0.28, limestone);
      if (!near || (type && !type.louvres)) continue;
      // Balcony doors keep the usual leaves, whatever the windows of the type.
      const own = type && !deck,
        pane = own ? type.width : 0.161;
      const open = rand >= 0.16,
        tilt = open ? 0.055 + 0.24 * fract(rand * 14) : 0;
      for (const sign of signs) {
        a.box(
          u + sign * step * (open ? (own ? 1.5 * pane + 0.02 : 0.264) : pane / 2),
          centre,
          0.087 + 0.08 * step * Math.sin(tilt),
          step * (own ? pane : open ? 0.17 : 0.16),
          h,
          0.069,
          wood,
          F.louvre,
          0,
          -sign * tilt,
        );
      }
    }
  }
}
