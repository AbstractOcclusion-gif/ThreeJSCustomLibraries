import {eastAt, northAt, RADIUS} from '../navigation.js';
import {basis} from './leg.js';

const rad = Math.PI / 180;
const names = 'N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW'.split(' ');
const rangeKm = 15;
const cell = 0.25;
const precision = 10000;
const tick = 45;
const stride = 68;
export const wrap = (degrees) => ((degrees % 360) + 360) % 360;
export const cardinal = (degrees) => names[Math.round(wrap(degrees) / 22.5) % 16];

// The archived survey uses grid north. Resolve the nose in the local true
// north frame at the aircraft, independent of chase offset and camera look.
export function position(f) {
  const local = f.frame ?? basis;
  const p = f.sim.pos;
  const up = local.normal(p.x, p.z);
  const nose = local.east
    .clone()
    .multiplyScalar(Math.sin(f.heading))
    .addScaledVector(local.south, -Math.cos(f.heading));
  return {
    lat: Math.asin(up.z) / rad,
    lon: Math.atan2(up.y, up.x) / rad,
    degrees: wrap(Math.atan2(nose.dot(eastAt(up)), nose.dot(northAt(up))) / rad),
  };
}

export function nearest(cells, lat, lon) {
  const dy = rangeKm / RADIUS / rad;
  const dx = dy / Math.cos((Math.abs(lat) + dy) * rad);
  if (!cells || Math.abs(lat) > 85) return null;
  let best = Math.sin(rangeKm / (2 * RADIUS)) ** 2,
    name;
  const cos = Math.cos(lat * rad);
  for (let y = Math.floor((lat - dy) / cell); y <= Math.floor((lat + dy) / cell); y++) {
    for (let x = Math.floor((lon - dx) / cell); x <= Math.floor((lon + dx) / cell); x++) {
      const row = cells[y + '/' + x];
      if (!row) continue;
      for (let i = 0; i < row.length; i += 3) {
        const a = row[i] / precision,
          b = row[i + 1] / precision;
        const h =
          Math.sin(((a - lat) * rad) / 2) ** 2 +
          cos * Math.cos(a * rad) * Math.sin(((b - lon) * rad) / 2) ** 2;
        if (h < best) {
          best = h;
          name = row[i + 2];
        }
      }
    }
  }
  return name ? {name, km: 2 * RADIUS * Math.asin(Math.sqrt(best))} : null;
}

async function loadNames(path) {
  const r = await fetch(path);
  if (!r.ok) throw Error('Local name index unavailable');
  const bytes = await r.arrayBuffer();
  const blob = new Blob([bytes]);
  const stream =
    new Uint8Array(bytes)[0] === 31
      ? blob.stream().pipeThrough(new DecompressionStream('gzip'))
      : blob.stream();
  return new Response(stream).json();
}

export function compass() {
  const el = (id) => document.getElementById(id);
  const tape = el('compassTape'),
    place = el('placeName'),
    distance = el('placeDistance');
  // Extra marks on both sides allow a seamless wrap through true north.
  for (let i = -3; i <= 11; i++) {
    const mark = document.createElement('span');
    mark.textContent = cardinal(i * tick);
    mark.style.left = i * stride + 'px';
    if (mark.textContent === 'N') mark.className = 'north';
    tape.appendChild(mark);
  }
  let international;
  let cells,
    previous,
    next = 0;
  loadNames(new URL('../maps/communes.gz', import.meta.url))
    .then((data) => {
      cells = data;
      next = 0;
    })
    .catch(() => {});
  loadNames(new URL('../maps/world-names.gz', import.meta.url))
    .then((data) => {
      international = data;
      next = 0;
    })
    .catch(() => {});
  return (f) => {
    const {lat, lon, degrees} = position(f);
    const heading = Math.round(degrees) % 360;
    el('flyBearing').textContent = String(heading).padStart(3, '0') + '° ' + cardinal(heading);
    tape.style.transform = 'translateX(' + ((-degrees * stride) / tick).toFixed(2) + 'px)';
    const now = performance.now();
    if (f === previous && now < next) return;
    previous = f;
    next = now + 500;
    const fr = nearest(cells, lat, lon);
    const world = nearest(international, lat, lon);
    const town = fr && (!world || fr.km <= world.km) ? fr : world;
    place.textContent = town?.name ?? lat.toFixed(3) + '°, ' + lon.toFixed(3) + '°';
    distance.textContent = town ? (town.km < 0.1 ? '<100 m' : town.km.toFixed(1) + ' km') : '';
  };
}
