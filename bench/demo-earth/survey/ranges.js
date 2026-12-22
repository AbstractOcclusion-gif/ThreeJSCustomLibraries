// Hosted mode is explicit. Never contact an external service or send a flight
// position. The manifest names immutable files next to the hosted page.
const CACHE = 'earth-surveys-2';
const BUDGET = 48 * 1024 * 1024;
export const hosted = () => typeof location !== 'undefined' && /^https?:$/.test(location.protocol);
export async function catalogue() {
  const response = await fetch('./surveys.json', {cache: 'no-cache', redirect: 'error'});
  if (!response.ok) throw Error('Missing local catalogue');
  const entries = await response.json();
  if (!Array.isArray(entries) || !entries.length || entries.length > 8) throw Error('Invalid catalogue');
  return entries.map(({name, size, version}) => {
    if (
      !/^[a-z0-9_-]+\.earthpack$/i.test(name) ||
      !Number.isSafeInteger(size) ||
      size <= 12 ||
      size > 80000000 ||
      !/^[a-f0-9]{64}$/.test(version)
    )
      throw Error('Invalid region');
    return {url: new URL(name, location.href).href, size, version};
  });
}
export async function clearRanges() {
  if (globalThis.caches) await caches.delete(CACHE);
}
async function remember(cache, key, blob) {
  const keys = await cache.keys();
  const length = (k) => Number(new URL(k.url).searchParams.get('bytes')) || 0;
  let total = blob.size + keys.reduce((sum, k) => sum + length(k), 0);
  for (const old of keys) {
    if (total <= BUDGET) break;
    if (await cache.delete(old)) total -= length(old);
  }
  await cache.put(key, new Response(blob));
}
export async function readRange(file, start, end, metrics) {
  if (!file.url) return file.slice(start, end);
  const size = end - start;
  const key = file.url + '?revision=' + file.version + '&start=' + start + '&bytes=' + size;
  let cache;
  try {
    cache = await globalThis.caches?.open(CACHE);
    const stored = await cache?.match(key);
    if (stored) {
      const value = await stored.blob();
      if (value.size === size) {
        if (metrics) metrics.reused += size;
        return value;
      }
    }
  } catch {
    cache = null;
  }
  const response = await fetch(file.url, {
    headers: {Range: 'bytes=' + start + '-' + (end - 1)},
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  });
  if (
    response.status !== 206 ||
    response.headers.get('Content-Range') !== 'bytes ' + start + '-' + (end - 1) + '/' + file.size
  ) {
    await response.body?.cancel();
    throw Error('Survey host must support byte ranges');
  }
  const value = await response.blob();
  if (value.size !== size) throw Error('Incomplete HTTP range');
  if (metrics) metrics.downloaded += size;
  if (cache)
    try {
      await remember(cache, key, value);
    } catch {
      /* Rendering still works without persistent storage. */
    }
  return value;
}
