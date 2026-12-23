import {SIDE} from './grid.js';
const cap = {
  catalog: 128000,
  osm: 2400000,
  osmRivers: 2400000,
  hydro: 1536000,
  dem: SIDE * SIDE * 4,
  rgb: 800000,
  map: 1536000,
  terrarium: 400000,
  pnoa: 800000,
  eox: 800000,
};
export function validate(k, mime, size) {
  if (!Object.hasOwn(cap, k) || size > cap[k] || size <= 0 || (k === 'dem' && size !== cap.dem))
    throw Error('Invalid size');
  if (
    typeof mime !== 'string' ||
    !{
      dem: /^image\/x-bil\s*;\s*bits=32$/i,
      terrarium: /^image\/png\b/i,
      eox: /^image\/jpeg\b/i,
      pnoa: /^image\/jpeg\b/i,
      rgb: /^image\/jpeg\b/i,
      catalog: /^application\/json\b/i,
      osmRivers: /^application\/(x-protobuf|vnd.mapbox-vector-tile|octet-stream)\b/i,
      hydro: /^application\/(x-protobuf|vnd.mapbox-vector-tile|octet-stream)\b/i,
      osm: /^application\/(x-protobuf|vnd.mapbox-vector-tile|octet-stream)\b/i,
      map: /^application\/(x-protobuf|vnd.mapbox-vector-tile|octet-stream)\b/i,
    }[k].test(mime)
  )
    throw Error('Invalid MIME');
}
export async function transfer(url, k, signal) {
  const r = await fetch(url, {
    signal,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    cache: 'no-store',
  });
  if (!r.ok) {
    const retry = r.headers.get('Retry-After');
    throw Object.assign(Error(k + ' ' + r.status), {
      permanent: r.status >= 400 && r.status < 500 && ![408, 429].includes(r.status),
      retry:
        r.status === 429 ? Math.max(5000, Number(retry) * 1000 || Date.parse(retry) - Date.now() || 0) : 0,
    });
  }
  const mime = r.headers.get('Content-Type');
  if (Number(r.headers.get('Content-Length')) > cap[k]) throw Error('Too large');
  const reader = r.body.getReader(),
    chunks = [];
  let size = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > cap[k]) {
      await reader.cancel();
      throw Error('Too large');
    }
    chunks.push(value);
  }
  validate(k, mime, size);
  const bytes = await new Blob(chunks).arrayBuffer();
  return {bytes, mime, time: Date.now()};
}
