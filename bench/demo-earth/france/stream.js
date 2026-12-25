import {SEA_NOISE} from '../coast/waterline.js';
import {Shelves} from '../coast/stream.js';
import {horizonDemand} from './horizon.js';
import WorkerIGN from './ign.worker.js?worker&inline';
import {demand, id, xy, at} from './grid.js';
import {isOverlay, overlayURL, overlayRows, riverRows} from './overlays.js';
import {label, sources, url} from './world.js';
import {read, remember} from './storage.js';
import {transfer, validate} from './source.js';
const now = () => performance.now();
const push = (a, v) => {
  if (a.length === 256) a.shift();
  a.push(v);
};
export function quantile(a, p) {
  return [...a].sort((a, b) => a - b)[Math.max(0, Math.ceil(a.length * p) - 1)] || 0;
}
let nextCall = 0;
export class Stream {
  constructor(opts) {
    this.opts = opts;
    this.pages = new Map();
    this.shelves = new Shelves();
    this.pending = new Map();
    this.failed = new Map();
    this.jobs = new Map();
    this.ready = [];
    this.serial = 0;
    this.start = now();
    this.stats = {
      requests: 0,
      bitmap: [],
      readback: [],
      colour: [],
      worker: [],
      shelf: [],
      shelfRead: [],
      shelfHits: 0,
      shelfErrors: 0,
      overhead: [],
      retries: 0,
      alternatives: 0,
      empty: 0,
      providers: {},
      bytes: 0,
      hits: 0,
      cancelled: 0,
      wasted: 0,
      errors: 0,
      network: [],
      decode: [],
      upload: [],
      total: [],
      queue: [],
      recent: [],
      peak: 0,
    };
    this.worker = new WorkerIGN();
    this.worker.onmessage = ({data: {ticket, value, error, timing}}) => {
      const job = this.jobs.get(ticket);
      this.jobs.delete(ticket);
      if (job && timing) {
        for (const k of ['bitmap', 'readback', 'colour', 'worker', 'shelf', 'shelfRead'])
          if (Number.isFinite(timing[k])) push(this.stats[k], timing[k]);
        if (Number.isFinite(timing.worker))
          push(this.stats.overhead, Math.max(0, now() - job.start - timing.worker));
      }
      if (!job) value?.image?.close();
      else if (error) job.reject(Error(error));
      else job.resolve(value);
    };
    this.worker.onerror = () => {
      for (const j of this.jobs.values()) j.reject(Error('Worker unavailable'));
      this.jobs.clear();
    };
  }
  point(lat, lon, z) {
    const [u, v] = xy(lat, lon, z),
      x = Math.floor(u),
      y = Math.floor(v);
    return [this.pages.get(id(z, x, y)), u - x, v - y];
  }
  sample(lat, lon) {
    for (const z of [16, 14, 12]) {
      const [p, u, v] = this.point(lat, lon, z);
      const h = at(p?.view?.coastDEM ?? p?.dem, u, v);
      if (Number.isFinite(h)) return {h, z, p};
    }
    return null;
  }
  update(f) {
    const {lat, lon, heading, look, sim} = f;
    // Keep predictive loading continuous when roll wraps at ±180 degrees.
    const bank = Math.asin(Math.sin(f.bank));
    if (f.jet && this.opts.adapt) {
      if (sim.speed > 255) this.fast = true;
      else if (sim.speed < 235) this.fast = false;
    } else this.fast = false;
    const saver = this.opts.saver || f.high || this.fast || (f.jet && sim.pos?.y > 6500 && this.opts.adapt);
    const overlays = !!this.opts.overlays && this.opts.online && !saver;
    this.regional = !!saver;
    const lead = Math.min(
      f.jet ? 4200 : 1050,
      250 + sim.speed * (1.5 + (this.latency || 3200) / 1000) + Math.max(0, -sim.vel.y) * 8,
    );
    const far = this.opts.horizon && !this.opts.saver;
    const tag = [
      +!!far,
      far ? Math.floor(sim.pos.y / 500) : 0,
      ...xy(lat, lon).map((v) => Math.floor(10 * v)),
      Math.round(heading * 7),
      Math.round(look * 3),
      Math.round(bank * 4),
      Math.round(lead / 100),
      +saver,
      +overlays,
    ].join('/');
    if (tag === this.tag) return;
    this.tag = tag;
    this.lead = lead;
    const rows = demand(lat, lon, heading, saver, lead, look, bank);
    rows.push(...overlayRows(rows, overlays));
    // Wanted from high up as well, where the close overlays pause.
    rows.push(...riverRows(rows, {overlays: this.opts.overlays && this.opts.online, saver: this.opts.saver}));
    if (far) rows.push(...horizonDemand(lat, lon, heading, look, bank, sim.speed, sim.pos.y));
    // Acquire the regional backdrop alongside the two centre elevation requests.
    // Avoid waiting behind transient z16 detail on a cold, slow connection.
    const priority = (r) => (r.t.under && r.k === 'rgb' && r.t.z === 12 ? 1.1 : r.cost);
    rows.sort((a, b) => priority(a) - priority(b));
    const wanted = new Map();
    for (const {t, k, kinds = sources(t, k), page = t.key} of rows) {
      if (!kinds.length) continue;
      // Do not draw IGN vectors twice on a mixed parent that uses OSM.
      if (
        overlays &&
        t.z === 15 &&
        rows.some((r) => r.kinds?.[0] === 'osm' && r.t.x === t.x >> 1 && r.t.y === t.y >> 1)
      )
        continue;
      const key = page + '/' + k;
      wanted.set(key, {t, k, key, page, kinds, since: this.wanted?.get(key)?.since ?? now()});
      if (!this.pages.has(page)) this.pages.set(page, {...t, page, origins: {}});
    }
    this.wanted = wanted;
    for (const [key, c] of this.pending) if (!wanted.has(key)) c.abort();
    for (const key of this.failed.keys()) if (!wanted.has(key)) this.failed.delete(key);
    for (const [key, p] of this.pages)
      if (!wanted.has(key + '/dem') && !wanted.has(key + '/map')) {
        p.release?.();
        p.rgb?.image.close();
        this.pages.delete(key);
        this.shelves.removed(this.pages, p);
      }
    this.pump();
  }
  pump() {
    clearTimeout(this.timer);
    if (this.dead || this.pending.size >= 4 || this.ready.length + this.pending.size >= 4) return;
    const time = now();
    let wait = Infinity;
    for (const row of this.wanted.values()) {
      const {t, k, key} = row,
        p = this.pages.get(row.page);
      // One slot at a time for the wide tiles, so that a slow outer server cannot
      // hold up close terrain, nor close terrain the backdrop of everything else.
      if (t.z < 12 && [...this.pending.keys()].some((busy) => parseInt(busy) < 12)) continue;
      if (p[k] || this.pending.has(key) || this.ready.some((a) => a.key === key)) continue;
      const retry = this.failed.get(key);
      const kind = row.kinds[retry?.choice || 0];
      const shift = kind === 'map' ? 1 : kind === 'inherit' ? 2 : 0;
      const dem =
        kind === 'osm'
          ? this.pages.get(t.key)?.dem
          : shift
            ? this.pages.get(id(14, t.x >> shift, t.y >> shift))?.dem
            : null;
      if ((shift || kind === 'osm') && !dem) continue;
      if (retry?.at > time) {
        wait = Math.min(wait, retry.at - time);
        continue;
      }
      if (nextCall > time) {
        wait = Math.min(nextCall - time, wait);
        break;
      }
      nextCall = time + 125;
      this.load(row, p, dem, kind);
      wait = 130;
      break;
    }
    if (isFinite(wait)) this.timer = setTimeout(() => this.pump(), Math.max(5, wait));
  }
  async load(row, p, dem, kind) {
    const {key, k, t} = row,
      ctrl = new AbortController(),
      s = this.stats;
    this.pending.set(key, ctrl);
    let size = 0,
      cached = false,
      stage = 'storage',
      value;
    try {
      let entry;
      if (!isOverlay(kind) && kind !== 'inherit' && (this.opts.store || !this.opts.online))
        try {
          entry = await read(t, kind);
        } catch {
          this.storageError = true;
        }
      ctrl.signal.throwIfAborted();
      if (kind === 'inherit') {
        entry = {time: Date.now()};
      } else if (entry) {
        cached = true;
        s.hits++;
        validate(kind, entry.mime, entry.bytes.byteLength);
      } else {
        if (!this.opts.online) throw Object.assign(Error('Not cached'), {permanent: true});
        ctrl.signal.throwIfAborted();
        stage = 'network';
        s.requests++;
        if (this.failed.get(key)?.tries) s.retries++;
        const start = now();
        push(s.queue, start - row.since);
        const signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(14000)]);
        const endpoint = isOverlay(kind) ? await overlayURL(t, signal) : url(t, kind);
        entry = await transfer(endpoint, kind, signal);
        push(s.network, now() - start);
        size = entry.bytes.byteLength;
        s.bytes += size;
        push(s.recent, [now(), size]);
        s.peak = Math.max(
          s.peak,
          s.recent.reduce((a, [when, b]) => a + (now() - when <= 1000 ? b : 0), 0),
        );
      }
      ctrl.signal.throwIfAborted();
      stage = 'decode';
      const copy = !isOverlay(kind) && !cached && this.opts.store ? entry.bytes?.slice(0) : null;
      const ticket = ++this.serial,
        start = now();
      value = await new Promise((resolve, reject) => {
        this.jobs.set(ticket, {resolve, reject, start});
        const coast = k === 'rgb' && t.z >= 14 && (!p.dem || p.dem.min <= SEA_NOISE);
        this.worker.postMessage(
          {ticket, t, kind, bytes: entry.bytes, dem, coast},
          entry.bytes ? [entry.bytes] : [],
        );
      });
      push(s.decode, now() - start);
      ctrl.signal.throwIfAborted();
      if (copy)
        try {
          await remember(t, kind, copy, entry.mime, entry.time);
        } catch {
          this.storageError = true;
        }
      ctrl.signal.throwIfAborted();
      const provider = (cached ? 'Cache · ' : '') + label[kind];
      s.providers[provider] = (s.providers[provider] || 0) + 1;
      this.ready.push({
        ...row,
        p,
        value,
        origin: (cached ? 'Cache · ' : '') + label[kind],
        size,
        stamp: entry.time,
      });
      this.failed.delete(key);
    } catch (e) {
      value?.image?.close();
      if (ctrl.signal.aborted) {
        s.cancelled++;
        s.wasted += size;
      } else {
        s.errors++;
        if (e.message === 'Empty image') s.empty++;
        this.lastError = e.message;
        const old = this.failed.get(key);
        const choice = old?.choice || 0;
        if (choice + 1 < row.kinds.length) {
          s.alternatives++;
          this.failed.set(key, {choice: choice + 1, tries: 0, at: 0});
          return;
        }
        const tries = (old?.tries || 0) + 1;
        const delay = Math.max(e.retry || 0, Math.min(60000, 1500 * 2 ** tries) * (1 + Math.random() * 0.25));
        if (e.retry && !isOverlay(kind)) nextCall = Math.max(nextCall, now() + delay);
        this.failed.set(key, {
          choice,
          tries,
          at: e.permanent || stage === 'decode' || tries >= 5 ? Infinity : now() + delay,
        });
      }
    } finally {
      this.pending.delete(key);
      this.pump();
    }
  }
  commit() {
    const job = this.ready.shift();
    if (!job) return this.shelves.run(this);
    const {key, k, p, value, origin, since, size} = job;
    if (this.pages.get(p.page) === p) {
      if (k === 'rgb' && p.dem?.min > SEA_NOISE) value.shelfPixels = null;
      p[k] = value;
      p.origins[k] = origin;
      (p.retrieved ??= {})[k] = job.stamp;
      p.since = since;
      this.shelves.changed(this.pages, p, k);
      const s = this.stats;
      push(s.total, now() - since);
      this.latency = quantile(s.total, 0.95);
      if (k === 'dem') s.firstDEM ??= now() - this.start;
      if (k === 'rgb') s.firstPhoto ??= now() - this.start;
    } else {
      value.image?.close();
      this.stats.wasted += size;
    }
    this.pump();
  }
  connect(online) {
    this.tag = null;
    this.opts.online = online;
    for (const controller of this.pending.values()) controller.abort();
    this.retry();
  }
  retry() {
    this.failed.clear();
    this.lastError = '';
    this.pump();
  }
  dispose() {
    this.dead = true;
    clearTimeout(this.timer);
    for (const ctrl of this.pending.values()) ctrl.abort();
    for (const j of this.jobs.values()) j.reject(Error('Stopped'));
    this.worker.terminate();
    this.jobs.clear();
    for (const j of this.ready) j.value.image?.close();
    for (const p of this.pages.values()) {
      p.release?.();
      p.rgb?.image.close();
    }
    this.pages.clear();
    this.shelves.clear();
  }
}
