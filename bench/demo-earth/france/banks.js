import {showChannel} from '../networks/hierarchy.js';
// North-first signed distance in metres. Only actual wet/dry neighbours
// seed a shoreline. A clipped tile border must never turn into a beach.
export function bankDistance(wet, n, step, valid) {
  const d = new Float32Array(n * n).fill(512);
  const diagonal = Math.SQRT2 * step;
  for (let j = 0, k = 0; j < n; j++)
    for (let i = 0; i < n; i++, k++) {
      if (valid && !valid[k]) continue;
      if (i && wet[k] !== wet[k - 1] && (!valid || valid[k - 1])) d[k] = d[k - 1] = step * 0.5;
      if (j && wet[k] !== wet[k - n] && (!valid || valid[k - n])) d[k] = d[k - n] = step * 0.5;
    }
  for (let pass = 0; pass < 2; pass++) {
    const dir = pass ? -1 : 1;
    let k = pass ? d.length - 1 : 0;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++, k += dir) {
        if (i) d[k] = Math.min(d[k], d[k - dir] + step);
        if (!j) continue;
        const a = k - dir * n;
        d[k] = Math.min(d[k], d[a] + step);
        if (i) d[k] = Math.min(d[k], d[a - dir] + diagonal);
        if (i + 1 < n) d[k] = Math.min(d[k], d[a + dir] + diagonal);
      }
  }
  for (let k = 0; k < d.length; k++) if (!wet[k]) d[k] = -d[k];
  return d;
}

// Even-odd fill preserves islands. Keep the work bounded even for damaged
// input and skip a feature completely if its contour is incomplete.
export function waterPolygons(layer, n, step, flowing) {
  const wet = polygonMask(layer, n, false, flowing);
  return wet ? bankDistance(wet, n, step) : null;
}
export function oceanMask(layer, n) {
  return polygonMask(layer, n, true);
}
function polygonMask(layer, n, sea, flowing) {
  if (!layer) return null;
  const wet = new Uint8Array(n * n);
  let budget = n * 5 + 120000,
    filled = false;
  for (let f = 0; f < Math.min(1024, layer.length) && budget > 0; f++) {
    const feature = layer.feature(f),
      p = feature.properties;
    if (
      feature.type !== 3 ||
      !feature.extent ||
      (p.class === 'ocean') !== sea ||
      p.class === 'swimming_pool' ||
      p.intermittent === 1 ||
      /mer|océan|piscine|estran/i.test(p.nature || '') ||
      /^(Temporaire|Intermittent)$/i.test(p.persistance)
    )
      continue;
    // A mapped river surface is evidence of real banks even if its
    // centre line is clipped away. Keep standing water independent.
    const channel = /^(Ecoulement naturel|Canal)$/i.test(p.nature)
      || /^(river|stream|canal|drain|ditch)$/.test(p.class);
    if (!sea && channel && !showChannel(p, p.class === 'river' || /^Ecoulement naturel$/i.test(p.nature))) continue;
    const scale = n / feature.extent,
      rows = [];
    for (const ring of feature.loadGeometry()) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i],
          b = ring[(i + 1) % ring.length];
        const y0 = Math.max(0, Math.ceil(Math.min(a.y, b.y) * scale - 0.5));
        const y1 = Math.min(n, Math.ceil(Math.max(a.y, b.y) * scale - 0.5));
        budget -= 1 + Math.max(0, y1 - y0);
        if (budget < 0) break;
        for (let j = y0; j < y1; j++)
          (rows[j] ??= []).push((a.x + ((b.x - a.x) * ((j + 0.5) / scale - a.y)) / (b.y - a.y)) * scale);
      }
      if (budget < 0) break;
    }
    if (budget < 0) break;
    rows.forEach((xs, j) => {
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const a = Math.max(0, Math.ceil(xs[i] - 0.5)),
          b = Math.min(n, Math.ceil(xs[i + 1] - 0.5));
        if (b <= a) continue;
        wet.fill(1, j * n + a, j * n + b);
        if (flowing && channel)
          flowing.fill(1, j * n + a, j * n + b);
        filled = true;
      }
    });
  }
  return filled && (!sea || (budget >= 0 && layer.length <= 1024)) ? wet : null;
}
