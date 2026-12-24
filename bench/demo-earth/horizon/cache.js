import * as T from 'three';
import {plan, CAP, POOL} from './demand.js';
import {address} from './format.js';
import {fromBase64} from '../survey/library.js';

function prepare(p) {
  const image = new T.Texture(p.photo),
    topo = new T.DataTexture(p.topo, 257, 257),
    mask = new T.DataTexture(p.mask, 280, 280);
  image.flipY = false;
  for (const t of [topo, mask]) t.magFilter = t.minFilter = T.LinearFilter;
  for (const t of [topo, mask, image]) t.needsUpdate = true;
  p.textures = [topo, mask, image];
  p.gpu =
    p.town.byteLength +
    p.trees.byteLength * 4 +
    p.cables.byteLength +
    p.mask.byteLength +
    p.topo.byteLength +
    Math.ceil((516 ** 2 * 16) / 3);
  p.cpu = Object.values(p).reduce((sum, o) => sum + (o?.byteLength || 0), 516 ** 2 * 4);
  p.upload = 0;
  p.fade = 0;
}
function release(p) {
  p?.remove?.();
  p?.photo?.close();
  for (const tex of p?.textures || []) tex.dispose();
}
export function pageCache(pack, core, renderer, PageWorker) {
  const pages = core.pages,
    seen = new Set(),
    failed = new Set(),
    latencies = [],
    waiting = new Map();
  let worker = new PageWorker(),
    serial = 0,
    generation = 0,
    job,
    ready,
    prev,
    disposed = false;
  let gpu = 0,
    cpu = 0,
    retired = 0,
    reloaded = 0,
    cancelled = 0,
    bytes = 0,
    peak = 0,
    activated = 0,
    last = null;
  const stats = {};
  let retryAt = 0;
  worker.onmessage = ({data}) => {
    if (disposed || job?.token !== data.token || job.generation !== generation) {
      release(data.data);
      if (data.token === job?.token) job = null;
      return;
    }
    if (data.error) {
      failed.add(job.id);
      retryAt = performance.now() + 8000;
    } else {
      ready = data.data;
      prepare(ready);
      ready.id = job.id;
      ready.queued = job.queued;
    }
    job = null;
  };
  worker.onerror = () => {
    if (job) failed.add(job.id);
    job = null;
  };
  function invalidate() {
    generation++;
    if (job) cancelled++;
    if (ready) {
      release(ready);
      ready = null;
      cancelled++;
    }
  }
  function tick(s, dt) {
    if (s.pinForest) return stats;
    const now = performance.now(),
      p = core.point(s.up);
    if (pack.file.url && failed.size && now > retryAt) failed.clear();
    const fx = s.north.dot(core.east),
      fz = s.north.dot(core.south);
    const speed = prev ? Math.min(115, Math.hypot(p.x - prev.x, p.z - prev.z) / Math.max(0.016, dt)) : 0;
    const yaw = prev ? Math.acos(T.MathUtils.clamp(fx * prev.fx + fz * prev.fz, -1, 1)) : 0;
    const descent = prev ? Math.max(0, ((prev.km - s.km) * 1000) / Math.max(0.016, dt)) : 0;
    prev = {...p, fx, fz, km: s.km};
    const sorted = latencies.slice().sort((a, b) => a - b),
      p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 900;
    const lead = Math.min(
      1050,
      315 + speed * (p95 * 0.001 + 1.4) + Math.min(180, yaw * 170) + Math.min(150, descent * 0.68),
    );
    const wanted =
      s.km < 4
        ? plan(pack.m.horizon.pages, p, {fx, fz}, pages, lead, renderer.domElement.height, s.km * 1000, s.future)
        : [];
    const ids = new Set(wanted.map((a) => a.id));
    for (const k of waiting.keys()) if (!ids.has(k)) waiting.delete(k);
    for (const {id} of wanted) if (!pages.has(id) && !waiting.has(id)) waiting.set(id, now);
    if ((job && job.generation === generation && !ids.has(job.id)) || (ready && !ids.has(ready.id))) invalidate();
    let uploadMs = 0,
      uploadBytes = 0;
    for (const [id, q] of pages) {
      const keep = ids.has(id) || id === address(s.clearance?.x, s.clearance?.z);
      q.fade = Math.min(1, Math.max(0, q.fade + dt * (keep ? 3 : -4)));
      if (!keep && q.fade === 0) {
        pages.delete(id);
        gpu -= q.gpu;
        cpu -= q.cpu;
        retired++;
        release(q);
      }
    }
    const canAdd = ready && pages.size < CAP && gpu + ready.gpu <= POOL && cpu + ready.cpu <= POOL;
    if (canAdd && !s.pauseUploads) {
      const start = performance.now(),
        tex = ready.textures[ready.upload++];
      renderer.initTexture(tex);
      uploadMs = performance.now() - start;
      uploadBytes = tex.image.data?.byteLength ?? 516 ** 2 * 4;
      if (ready.upload === 3) {
        const id = ready.id;
        pages.set(id, ready);
        activated++;
        gpu += ready.gpu;
        cpu += ready.cpu;
        const elapsed = performance.now() - ready.queued;
        last = {id, revisit: seen.has(id), elapsed, read: ready.readMs, decode: ready.decodeMs};
        if (seen.has(id)) reloaded++;
        seen.add(id);
        latencies.push(elapsed);
        if (latencies.length > 48) latencies.shift();
        waiting.delete(id);
        ready = null;
      }
    }
    if (!job && !ready && uploadMs < 3) {
      const next = wanted.find((q) => !pages.has(q.id) && !failed.has(q.id));
      if (next) {
        const {id, row} = next;
        job = {id, token: ++serial, generation, queued: waiting.get(id), size: row[3]};
        bytes += row[3];
        const segment = pack.file.segments?.get(pack.start + row[0]);
        const file = segment ? fromBase64(segment.textContent) : pack.file;
        worker.postMessage({
          token: job.token,
          file,
          start: segment ? -row[0] : pack.start,
          row,
          delay: s.storageDelay || 0,
        });
      }
    }
    peak = Math.max(peak, gpu + cpu);
    const reach = (sign) => {
      let d = 0;
      while (d <= 1500 && core.at(p.x + fx * d * sign, p.z + fz * d * sign)) d += 25;
      return Math.max(0, d - 25);
    };
    const current = core.at(p.x, p.z);
    Object.assign(stats, {
      pages: pages.size,
      active: [...pages.keys()],
      wanted: [...ids],
      ahead: reach(1),
      behind: reach(-1),
      lead,
      p95,
      resident: !!current,
      ready: !!current && Number.isFinite(core.maximum(p.x, p.z, 85)),
      loaded: activated,
      evicted: retired,
      reloaded,
      failed: failed.size,
      cancelled,
      bytes,
      gpu,
      cpu,
      peak,
      workerCopy: 0,
      staging: ready ? ready.cpu + ready.gpu : 0,
      pending: +!!(ready || job),
      inflight: job?.size || 0,
      retiring: [...pages.values()].filter((q) => !ids.has(q.id)).length,
      uploadMs,
      uploadBytes,
      last,
    });
    return stats;
  }
  return {
    tick,
    stats,
    invalidate,
    dispose() {
      disposed = true;
      invalidate();
      worker.terminate();
      for (const q of pages.values()) release(q);
      pages.clear();
    },
  };
}
