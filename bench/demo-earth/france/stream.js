import WorkerIGN from './ign.worker.js?worker&inline';
import {demand, source, id, xy, at} from './grid.js';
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
    this.pending = new Map();
    this.failed = new Map();
    this.jobs = new Map();
    this.ready = [];
    this.serial = 0;
    this.start = now();
    this.stats = {
      requests: 0,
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
    this.worker.onmessage = ({data: {ticket, value, error}}) => {
      const job = this.jobs.get(ticket);
      this.jobs.delete(ticket);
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
      const h = at(p?.dem, u, v);
      if (Number.isFinite(h)) return {h, z, p};
    }
    return null;
  }
  update(f) {
    const {lat, lon, heading, look, bank, sim} = f;
    const saver = this.opts.saver || f.high;
    const lead = Math.min(
      1050,
      250 + sim.speed * (1.5 + (this.latency || 3200) / 1000) + Math.max(0, -sim.vel.y) * 8,
    );
    const tag = [
      ...xy(lat, lon).map((v) => Math.floor(10 * v)),
      Math.round(heading * 7),
      Math.round(look * 3),
      Math.round(bank * 4),
      Math.round(lead / 100),
      +saver,
    ].join('/');
    if (tag === this.tag) return;
    this.tag = tag;
    this.lead = lead;
    const rows = demand(lat, lon, heading, saver, lead, look, bank);
    const wanted = new Map();
    for (const {t, k} of rows) {
      const key = t.key + '/' + k;
      wanted.set(key, {t, k, key, since: this.wanted?.get(key)?.since ?? now()});
      if (!this.pages.has(t.key)) this.pages.set(t.key, {...t, origins: {}});
    }
    this.wanted = wanted;
    for (const [key, c] of this.pending) if (!wanted.has(key)) c.abort();
    for (const key of this.failed.keys()) if (!wanted.has(key)) this.failed.delete(key);
    for (const [key, p] of this.pages)
      if (!wanted.has(key + '/dem') && !wanted.has(key + '/map')) {
        p.release?.();
        p.rgb?.image.close();
        this.pages.delete(key);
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
        p = this.pages.get(t.key);
      if (p[k] || this.pending.has(key) || this.ready.some((a) => a.key === key)) continue;
      const dem = k === 'map' ? this.pages.get(id(14, t.x >> 1, t.y >> 1))?.dem : null;
      if (k === 'map' && !dem) continue;
      const retry = this.failed.get(key);
      if (retry?.at > time) {
        wait = Math.min(wait, retry.at - time);
        continue;
      }
      if (nextCall > time) {
        wait = Math.min(nextCall - time, wait);
        break;
      }
      nextCall = time + 125;
      this.load(row, p, dem);
      wait = 130;
      break;
    }
    if (isFinite(wait)) this.timer = setTimeout(() => this.pump(), Math.max(5, wait));
  }
  async load(row, p, dem) {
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
      if (this.opts.store || !this.opts.online)
        try {
          entry = await read(t, k);
        } catch {
          this.storageError = true;
        }
      ctrl.signal.throwIfAborted();
      if (entry) {
        cached = true;
        s.hits++;
        validate(k, entry.mime, entry.bytes.byteLength);
      } else {
        if (!this.opts.online) throw Object.assign(Error('Not cached'), {permanent: true});
        ctrl.signal.throwIfAborted();
        stage = 'network';
        s.requests++;
        const start = now();
        push(s.queue, start - row.since);
        entry = await transfer(source(t, k), k, AbortSignal.any([ctrl.signal, AbortSignal.timeout(14000)]));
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
      const copy = !cached && this.opts.store ? entry.bytes.slice(0) : null;
      const ticket = ++this.serial,
        start = now();
      value = await new Promise((resolve, reject) => {
        this.jobs.set(ticket, {resolve, reject});
        this.worker.postMessage({ticket, t, k, bytes: entry.bytes, dem}, [entry.bytes]);
      });
      push(s.decode, now() - start);
      ctrl.signal.throwIfAborted();
      if (copy)
        try {
          await remember(t, k, copy, entry.mime, entry.time);
        } catch {
          this.storageError = true;
        }
      ctrl.signal.throwIfAborted();
      this.ready.push({...row, p, value, origin: cached ? 'Cache' : 'IGN', size, stamp: entry.time});
      this.failed.delete(key);
    } catch (e) {
      value?.image?.close();
      if (ctrl.signal.aborted) {
        s.cancelled++;
        s.wasted += size;
      } else {
        s.errors++;
        this.lastError = e.message;
        const tries = (this.failed.get(key)?.tries || 0) + 1;
        const delay = Math.max(e.retry || 0, Math.min(60000, 1500 * 2 ** tries) * (1 + Math.random() * 0.25));
        if (e.retry) nextCall = Math.max(nextCall, now() + delay);
        this.failed.set(key, {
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
    if (!job) return;
    const {key, k, p, value, origin, since, size} = job;
    if (this.pages.get(p.key) === p) {
      p[k] = value;
      p.origins[k] = origin;
      (p.retrieved ??= {})[k] = job.stamp;
      p.since = since;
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
  }
}
