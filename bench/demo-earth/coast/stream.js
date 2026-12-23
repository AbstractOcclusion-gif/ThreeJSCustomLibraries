import {id, GRID} from '../france/grid.js';
import {coastMask, oceanGrid, SEA_NOISE} from './waterline.js';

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
    this.pendingMasks = new Set();
    this.cache = new Map();
  }
  queue(pages, p) {
    if (!eligible(p)) return;
    if (p.dem.min <= SEA_NOISE && (p.ocean || p.rgb?.shelfPixels)) {
      p.maskRevision = (p.maskRevision || 0) + 1;
      this.pendingMasks.add(p.page);
    } else this.invalidate(pages, p);
  }
  invalidate(pages, p) {
    for (const q of neighbourhood(pages, p)) if (q && q.dem.min <= SEA_NOISE) this.dirty.add(q.page);
  }
  changed(pages, p, kind) {
    // Vector coverage can arrive either before or after a fine Spanish tile.
    if (kind === 'map' && p.map?.ocean) {
      const base = pages.get(p.key);
      if (!eligible(base)) return;
      base.oceanSource = p.map.ocean;
      for (const row of pages.values()) {
        if (
          !eligible(row) ||
          (row !== base && !(row.z === 16 && row.x >> 2 === base.x && row.y >> 2 === base.y))
        )
          continue;
        row.ocean = oceanGrid(base.oceanSource, row);
        row.oceanStamp = p.retrieved.map;
        this.queue(pages, row);
      }
      return;
    }
    if (!eligible(p)) return;
    if (kind === 'dem') {
      if (p.dem.min > SEA_NOISE && p.rgb) p.rgb.shelfPixels = null;
      if (p.z === 16) {
        const parent = pages.get(id(14, p.x >> 2, p.y >> 2));
        if (parent?.oceanSource) {
          p.ocean = oceanGrid(parent.oceanSource, p);
          p.oceanStamp = parent.oceanStamp;
        }
      }
    }
    if (kind === 'dem' || (kind === 'rgb' && p.dem.min <= SEA_NOISE)) this.queue(pages, p);
  }
  post(stream, kind, t, apply) {
    const ticket = ++stream.serial;
    this.busy = true;
    const reject = () => {
      this.busy = false;
      stream.stats.shelfErrors++;
    };
    const resolve = (value) => {
      this.busy = false;
      if (!stream.dead) apply(value);
    };
    stream.jobs.set(ticket, {resolve, reject, start: performance.now()});
    try {
      stream.worker.postMessage({ticket, kind, t});
    } catch {
      stream.jobs.delete(ticket);
      reject();
    }
  }
  run(stream) {
    if (this.busy || stream.dead) return;
    const {pages, stats} = stream;
    for (const key of this.pendingMasks) {
      this.pendingMasks.delete(key);
      const p = pages.get(key);
      if (!eligible(p)) continue;
      const revision = p.maskRevision;
      const {h, valid} = p.dem;
      const payload = {dem: {h, valid}, ocean: p.ocean, pixels: p.rgb?.shelfPixels, step: p.span / GRID};
      this.post(stream, 'waterline', payload, ({mask}) => {
        if (pages.get(key) !== p || p.maskRevision !== revision) return;
        p.shoreMask = mask;
        this.invalidate(pages, p);
      });
      return;
    }
    for (const key of this.dirty) {
      this.dirty.delete(key);
      const p = pages.get(key);
      if (!eligible(p)) continue;
      const rows = neighbourhood(pages, p);
      if (!rows.some((q) => q?.dem.max > 0 || q?.shoreMask?.includes(2))) continue;
      const tag = [
        key,
        p.retrieved?.rgb || 0,
        ...rows.map((q) =>
          q
            ? (q.retrieved?.dem || 1) +
              ':' +
              (q.oceanStamp || 0) +
              ':' +
              (q.dem.min <= SEA_NOISE ? q.retrieved?.rgb || 0 : 0)
            : 0,
        ),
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
      const payload = {
        span: p.span,
        masks,
        heights: p.dem.h,
        soundings: p.dem.soundings,
        pixels: p.rgb?.shelfPixels,
      };
      // A bake depends on all nine masks, including missing diagonals.
      // Keep the last good shelf while the new neighbourhood settles.
      const revisions = rows.map((q) => q?.maskRevision);
      this.post(stream, 'shelf', payload, (value) => {
        if (pages.get(key) !== p) return;
        const current = neighbourhood(pages, p);
        if (current.some((q, i) => q !== rows[i] || q?.maskRevision !== revisions[i])) {
          this.dirty.add(key);
          return;
        }
        if (!value.near && !p.dem.soundings && !p.shelf && !p.ocean) return;
        p.shelf = value;
        p.shelfTag = tag;
        this.cache.set(tag, value);
        if (this.cache.size > CACHE_LIMIT) this.cache.delete(this.cache.keys().next().value);
      });
      return;
    }
  }
  clear() {
    this.cache.clear();
    this.pendingMasks.clear();
    this.dirty.clear();
  }
}
