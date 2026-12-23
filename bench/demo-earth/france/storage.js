import {url} from './world.js';
import {tile} from './grid.js';
const version = 'ign-3857-f32-2026-v1/',
  limit = 96 * 1024 * 1024,
  lifetime = 7 * 86400000;
const isLegacy = (k) => ['rgb', 'dem', 'map'].includes(k);
export const keyFor = (t, k) => (isLegacy(k) ? version : 'earth19/') + k + '/' + url(t, k);
const request = (r) =>
  new Promise((yes, no) => {
    r.onsuccess = () => yes(r.result);
    r.onerror = () => no(r.error);
  });
let database;
async function db() {
  if (!database) {
    const r = indexedDB.open('Earth18', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('raw', {keyPath: 'id'}).createIndex('time', 'time');
    database = request(r);
  }
  return database;
}
async function raw(mode = 'readonly') {
  return (await db()).transaction('raw', mode).objectStore('raw');
}
export async function read(t, k) {
  const entry = await request((await raw()).get(keyFor(t, k)));
  return entry && entry.time > Date.now() - lifetime && entry.time <= Date.now() ? entry : null;
}
export async function clear() {
  await serial.catch(() => {});
  await request((await raw('readwrite')).clear());
  used = null;
}
// Read limited batches in key order. One event per row can take minutes
// while an expensive WebGL workload is sharing the browser's main thread.
async function scan(accept) {
  let after;
  for (let i = 0; i < 100; i++) {
    const rows = await request((await raw()).getAll(after, 16));
    for (const row of rows) accept(row);
    if (rows.length < 16) break;
    after = IDBKeyRange.lowerBound(rows.at(-1).id, true);
  }
}
export async function inventory() {
  const all = [];
  await scan(({id, time, bytes, key, k, mime}) => all.push({id, time, key, k, size: bytes.byteLength, mime}));
  return all.sort((a, b) => a.time - b.time);
}
let used = null,
  serial = Promise.resolve();
export function remember(t, k, bytes, mime, time = Date.now()) {
  const save = async () => {
    if (!used) used = new Map((await inventory()).map((r) => [r.id, r.size]));
    const id = keyFor(t, k),
      store = await raw('readwrite');
    const done = new Promise((ok, no) => {
      store.transaction.oncomplete = ok;
      store.transaction.onabort = () => no(store.transaction.error);
    });
    store.put({id, key: t.key, k, time, mime, bytes});
    used.delete(id);
    used.set(id, bytes.byteLength);
    let sum = 0;
    for (const size of used.values()) sum += size;
    while (sum > limit || used.size > 1600) {
      const [first, size] = used.entries().next().value;
      store.delete(first);
      used.delete(first);
      sum -= size;
    }
    await done;
  };
  serial = serial.then(save, save);
  return serial;
}
export function download(data, name) {
  const link = document.createElement('a');
  link.download = name;
  link.href = URL.createObjectURL(data);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
export async function exportArea() {
  await serial.catch(() => {});
  let extended = false;
  const chunks = [],
    manifest = [];
  let size = 0;
  await scan(({id, key, k, time, mime, bytes}) => {
    if (time <= Date.now() - lifetime || !(id.startsWith(version) || id.startsWith('earth19/'))) return;
    if (!isLegacy(k)) extended = true;
    size += bytes.byteLength;
    if (size > limit) throw Error('Cache changed. Pause and retry.');
    manifest.push([key, k, time, mime, bytes.byteLength]);
    chunks.push(new Blob([bytes]));
  });
  if (!manifest.length) throw Error('No recent cached tiles to save');
  const header = new TextEncoder().encode(JSON.stringify([extended ? 'earth19/' : version, manifest]));
  const file = new File(
    [new Uint32Array([header.length]), header, ...chunks],
    extended ? 'Flight-local.e19' : 'IGN-local.e18',
    {
      type: 'application/octet-stream',
    },
  );
  download(file, file.name);
  return file;
}
export async function importArea(file, validate) {
  if (file.size > limit + 256000) throw Error('Pack too large');
  const n = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(0, true);
  if (n > 255996) throw Error('Invalid header');
  const [v, rows] = JSON.parse(await file.slice(4, 4 + n).text());
  if ((v !== version && v !== 'earth19/') || !Array.isArray(rows) || rows.length > 1600)
    throw Error('Wrong version');
  let at = 4 + n;
  for (const [key, k, time, mime, size] of rows) {
    const [z, x, y] = key.split('/').map(Number);
    if (
      ![8, 10, 12, 14, 15, 16].includes(z) ||
      (z < 12 && !['terrarium', 'eox'].includes(k)) ||
      ![x, y].every((i) => Number.isInteger(i) && i >= 0 && i < 2 ** z) ||
      (!isLegacy(k) && (v !== 'earth19/' || !['pnoa', 'terrarium', 'eox', 'hydro'].includes(k))) ||
      (z === 16 && ['terrarium', 'eox'].includes(k)) ||
      (z === 15) !== (k === 'map') ||
      (k === 'hydro' && z !== 12) ||
      !Number.isInteger(size) ||
      size <= 0 ||
      at + size > file.size ||
      !Number.isFinite(time) ||
      time > Date.now() ||
      time <= Date.now() - lifetime
    )
      throw Error('Expired or malformed pack');
    const t = tile(z, x, y);
    validate(k, mime, size);
    const bytes = await file.slice(at, at + size).arrayBuffer();
    at += size;
    await remember(t, k, bytes, mime, time);
  }
  if (at !== file.size) throw Error('Trailing data');
  return rows.length;
}
