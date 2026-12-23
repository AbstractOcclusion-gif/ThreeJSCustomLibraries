// North-first Web Mercator cells. Positions are doubles until the tile frame is subtracted.
export const HALF = Math.PI * 6378137,
  RAD = Math.PI / 180,
  GRID = 128,
  SIDE = GRID + 1;
export const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
export function xy(lat, lon, z = 16) {
  const n = 2 ** z;
  return [n * (0.5 + lon / 360), n * (0.5 - Math.asinh(Math.tan(lat * RAD)) / (2 * Math.PI))];
}
export function ll(x, y, z = 16) {
  const n = 2 ** z;
  return [Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) / RAD, 360 * (x / n - 0.5)];
}
export const wrapX = (z, x) => (x + 2 ** z) % 2 ** z;
export const id = (z, x, y) => z + '/' + wrapX(z, x) + '/' + y;
export function tile(z, x, y) {
  x = wrapX(z, x);
  const w = (2 * HALF) / 2 ** z,
    [lat, lon] = ll(x + 0.5, y + 0.5, z);
  return {
    z,
    x,
    y,
    key: id(z, x, y),
    lat,
    lon,
    span: (w * Math.cos(lat * RAD) * 6371) / 6378.137,
    w,
    a: x * w - HALF,
    b: HALF - y * w,
  };
}
export function source(t, k) {
  const host = 'https://data.geopf.fr/';
  if (k === 'map') return host + 'tms/1.0.0/BDTOPO/' + t.key + '.pbf';
  const photo = k === 'rgb',
    n = photo ? (t.z === 12 ? 256 : 512) : GRID,
    size = n + (photo ? 2 : 1);
  const {a, b, w} = t,
    p = (w / n) * (photo ? 1 : 0.5);
  return (
    host +
    'wms-r?' +
    new URLSearchParams({
      SERVICE: 'WMS',
      VERSION: '1.3.0',
      REQUEST: 'GetMap',
      LAYERS: photo ? 'ORTHOIMAGERY.ORTHOPHOTOS.BDORTHO' : 'ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES',
      STYLES: '',
      CRS: 'EPSG:3857',
      BBOX: [a - p, b - w - p, a + w + p, b + p].map((v) => v.toFixed(5)).join(','),
      WIDTH: size,
      HEIGHT: size,
      FORMAT: photo ? 'image/jpeg' : 'image/x-bil;bits=32',
    })
  );
}
export function heights(buffer) {
  if (buffer.byteLength !== SIDE * SIDE * 4) throw Error('BIL length');
  const h = new Float32Array(SIDE * SIDE),
    valid = new Uint8Array(h.length),
    d = new DataView(buffer);
  let min = Infinity,
    max = -Infinity,
    missing = 0;
  for (let i = 0; i < h.length; i++) {
    const v = d.getFloat32(i * 4, true);
    if (!Number.isFinite(v) || v > 9000) throw Error('BIL range');
    // At coverage edges the server interpolates -99999 into valid neighbours.
    // Flag implausible below-sea samples separately from actual negative relief.
    if (v < -100) {
      missing++;
      continue;
    }
    h[i] = v;
    valid[i] = 1;
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  if (!Number.isFinite(min)) throw Error('No terrain');
  return {h, valid, min, max, missing};
}
export function at(d, x, y) {
  const u = clamp(x * GRID, 0, GRID - 0.00001),
    v = clamp(y * GRID, 0, GRID - 0.00001);
  const i = Math.floor(u),
    j = Math.floor(v),
    k = i + j * SIDE;
  if (!(d?.valid[k] && d.valid[k + 1] && d.valid[k + SIDE] && d.valid[k + SIDE + 1])) return NaN;
  const row = (a) => d.h[a] * (1 - u + i) + d.h[a + 1] * (u - i);
  return row(k) * (1 - v + j) + row(k + SIDE) * (v - j);
}
export function demand(lat, lon, bearing, saver, lead = 560, look = 0, bank = 0) {
  const items = [];
  for (const z of [12, 14, 16, 15]) {
    if (saver && z >= 15) continue;
    const [u, v] = xy(lat, lon, z),
      x = Math.floor(u),
      y = Math.floor(v);
    const candidates = [],
      side = tile(z, x, y).span;
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++) {
        if (z === 12 && Math.max(Math.abs(i), Math.abs(j)) > 1) continue;
        const t = tile(z, x + i, y + j),
          dx = i + x + 0.5 - u,
          dy = j + y + 0.5 - v;
        const forward = (a) => Math.sin(a) * dx - Math.cos(a) * dy;
        const d = Math.hypot(dx, dy),
          ahead = forward(bearing + 0.45 * bank);
        const gap = Math.hypot(Math.max(0, Math.abs(dx) - 0.5), Math.max(0, Math.abs(dy) - 0.5));
        t.score =
          gap - 0.34 * ahead * Math.min(1.35, lead / side + 0.6) - 0.12 * forward(bearing + look) + 0.11 * d;
        t.under = i === 0 && j === 0;
        // A departure near a regional corner needs cover on all four
        // sides before fine relief. Do not request extra pages.
        if (z === 12) t.nearJoin = !t.under && gap < .18;
        if (t.under) t.score = -1;
        candidates.push(t);
      }
    candidates.sort((a, b) => a.score - b.score);
    const cap = {12: 9, 14: 9, 16: 11, 15: 7}[z];
    for (const [rank, t] of candidates.slice(0, cap).entries()) {
      const cost = {12: 0, 14: 1, 16: 2, 15: 7}[z] + rank * {12: 2.6, 14: 2, 16: 1.75, 15: 2.9}[z];
      if (z === 15) items.push({t, k: 'map', cost});
      else if (t.nearJoin) {
        items.push({t, k: 'dem', cost: 1.4 + rank * .04}, {t, k: 'rgb', cost: 2.3 + rank * .04});
      } else items.push({t, k: 'dem', cost}, {t, k: 'rgb', cost: cost + (z === 12 ? 4 : 2.2)});
    }
  }
  return items.sort((a, b) => a.cost - b.cost);
}
