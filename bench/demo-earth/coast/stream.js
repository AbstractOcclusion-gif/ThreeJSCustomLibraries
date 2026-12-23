import {id} from '../france/grid.js';
import {coastMask} from './shelf.js';

// Only one job may compete with imagery decode. Keep a short return-flight
// cache keyed by source revisions, including the neighbours used by the halo.
const CACHE_LIMIT = 12;
const eligible = (p) => p && (p.z === 14 || p.z === 16) && p.dem;
function neighbourhood(pages, p) {
  const rows = [];
  for (let y = -1; y <= 1; y++)
    for (let x = -1; x <= 1; x++) {
      const q = pages.get(id(p.z, p.x + x, p.y + y));
      rows.push(eligible(q) ? q : null);
    }
  return rows;
}
export class Shelves {
  constructor() {
    this.dirty = new Set();
    this.cache = new Map();
  }
  changed(pages, p, kind) {
    // A mapped ocean can resolve low islands lost to a flat elevation grid.
    // Apply it only to sea-level cells. Never lower a building lot or a dune.
    if (kind === 'map' && p.map?.ocean) {
      const base = pages.get(p.key);
      if (!eligible(base)) return;
      base.ocean = p.map.ocean;
      base.oceanStamp = p.retrieved.map;
      base.shoreMask = null;
      p = base;
      kind = 'dem';
    }
    if (!eligible(p)) return;
    if (kind === 'dem') {
      if (p.dem.min > 0 && p.rgb) p.rgb.shelfPixels = null;
      for (const q of neighbourhood(pages, p)) if (q && q.dem.min <= 0) this.dirty.add(q.page);
    } else if (kind === 'rgb' && p.dem.min <= 0) this.dirty.add(p.page);
  }
  run(stream) {
    if (this.busy || !this.dirty.size || stream.dead) return;
    const {pages, stats} = stream;
    for (const key of this.dirty) {
      this.dirty.delete(key);
      const p = pages.get(key);
      if (!eligible(p)) continue;
      const rows = neighbourhood(pages, p);
      if (!rows.some((q) => q?.dem.max > 0 || q?.ocean?.includes(0))) continue;
      const tag = [
        key,
        p.retrieved?.rgb || 0,
        ...rows.map((q) => (q ? (q.retrieved?.dem || 1) + ':' + (q.oceanStamp || 0) : 0)),
      ].join('/');
      if (tag === p.shelfTag) continue;
      const cached = this.cache.get(tag);
      if (cached) {
        p.shelf = cached;
        p.shelfTag = tag;
        stats.shelfHits++;
        return;
      }
      const masks = rows.map((q) => (q ? (q.shoreMask ??= coastMask(q.dem, q.ocean)) : null));
      const payload = {span: p.span, masks, soundings: p.dem.soundings, pixels: p.rgb?.shelfPixels};
      const ticket = ++stream.serial;
      this.busy = true;
      const finish = () => {
        this.busy = false;
      };
      const fail = () => {
        stats.shelfErrors++;
        finish();
      };
      const resolve = (value) => {
        finish();
        if (stream.dead || pages.get(key) !== p) return;
        if (!value.near && !p.dem.soundings) return;
        p.shelf = value;
        p.shelfTag = tag;
        this.cache.set(tag, value);
        if (this.cache.size > CACHE_LIMIT) this.cache.delete(this.cache.keys().next().value);
      };
      stream.jobs.set(ticket, {resolve, reject: fail, start: performance.now()});
      try {
        stream.worker.postMessage({ticket, kind: 'shelf', t: payload});
      } catch {
        stream.jobs.delete(ticket);
        fail();
      }
      return;
    }
  }
  clear() {
    this.cache.clear();
    this.dirty.clear();
  }
}
