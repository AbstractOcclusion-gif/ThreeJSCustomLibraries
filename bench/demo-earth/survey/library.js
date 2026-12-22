import {indexPack, frameFor} from './format.js';
const valley = new URL('../maps/Horizon.earthpack', import.meta.url);
export async function valleyFile() {
  const parts = [...document.querySelectorAll('script[data-horizon]')];
  if (parts.length) {
    const base = fromBase64(parts.shift().textContent);
    const segments = new Map(parts.map((n) => [Number(n.dataset.horizon), n]));
    return {size: Number(parts.at(-1).dataset.end), segments, base, slice: (a, b) => base.slice(a, b)};
  }
  if (valley.protocol !== 'data:') return (await fetch(valley)).blob();
  return fromBase64(valley.href.slice(valley.href.indexOf(',') + 1));
}
const embedded = new URL('../maps/Costa-Brava.earthpack', import.meta.url);
export async function sampleFile() {
  if (embedded.protocol !== 'data:') return (await fetch(embedded)).blob();
  const text = embedded.href.slice(embedded.href.indexOf(',') + 1);
  return fromBase64(text);
}
export function fromBase64(text) {
  if (Uint8Array.fromBase64) return new Blob([Uint8Array.fromBase64(text)]);
  // Keep the fallback small on older WebViews.
  const chunks = [];
  const block = 256 * 1024;
  for (let i = 0; i < text.length; i += block) {
    const raw = atob(text.slice(i, i + block)),
      bytes = new Uint8Array(raw.length);
    for (let j = 0; j < raw.length; j++) bytes[j] = raw.charCodeAt(j);
    chunks.push(bytes);
  }
  return new Blob(chunks);
}
export async function entry(file) {
  // Site and corridor headers are checked against the reviewed digests, including on insecure WebViews.
  const pack = await indexPack(file ?? (await sampleFile()), null);
  return {pack, frame: frameFor(pack.m), label: file?.url ? 'Stream' : file ? 'File' : 'Built in'};
}
// Keep lightweight file handles for distant destinations. A user choice wins
// an overlap until the centre has left that region by a kilometre.
export function nearby(entries, current, n) {
  let best = current,
    score = Infinity;
  for (const item of entries) {
    const f = item.frame;
    if (f.up.dot(n) < 0.9998) continue;
    const gap = (Math.max(Math.abs(f.u(n) - 0.5), Math.abs(f.v(n) - 0.5)) - 0.5) * f.width;
    const d = Math.max(0, gap) - (current === item ? 1000 : 0);
    if (d < score && gap < 48000) {
      best = item;
      score = d;
    }
  }
  return best;
}
