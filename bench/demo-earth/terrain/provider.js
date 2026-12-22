import {terrainHeights} from './normal.js';
import {loadCuts} from '../networks/site.js';
import PatchWorker from './patch.worker.js?worker&inline';
import {loadPacked} from '../../demo-flyby/coast.js';
import {surface} from './elevations.js';
import {REQUESTS} from './projection.js';

export async function makeProvider(weather, survey) {
  const [coast, relief, cuts, cities] = await Promise.all([
    loadPacked(new URL('../../demo-flyby/assets/collioure.gz', import.meta.url)),
    loadPacked(new URL('../maps/relief.gz', import.meta.url)),
    loadCuts(),
    loadPacked(new URL('../maps/cities.gz', import.meta.url)),
  ]);
  const globalHeight = terrainHeights(weather.image);
  // Worker receives a structured clone before decodeCoast mutates the row deltas.
  const worker = new PatchWorker();
  const init = {coast, relief, globalHeight, cuts, cities};
  await new Promise((resolve, reject) => {
    worker.onmessage = resolve;
    worker.onerror = (e) => reject(Error(e.message || 'Terrain worker unavailable'));
    worker.postMessage({init});
  });
  const sample = surface(init);
  let serial = 0,
    epoch = -1;
  const refreshes = new Map();
  function sync() {
    survey.stats.meshJobs = jobs.size;
    survey.stats.meshInFlight = Math.min(REQUESTS, jobs.size);
    // A cached patch must keep the same parent DEM regardless of which
    // short-lived IGN pages were resident when its worker job ran.
    if (epoch === survey.epoch) return;
    epoch = survey.epoch;
    ready.length = 0;
    const field = survey.field;
    worker.postMessage({
      survey: field
        ? {
            m: field.m,
            h: field.h,
            core: field.core && !field.core.horizon ? {ground: field.core.ground, safety: field.core.safety} : null,
          }
        : null,
    });
    // Reissue against the new DEM without invalidating either traversal.
    for (const job of jobs.values()) job.sent = false;
    dispatch();
  }
  // NASA may enqueue parse work while old visible meshes are refreshing.
  // Reserve the same bounded worker window for both kinds of requests.
  function dispatch() {
    let count = 0;
    for (const job of jobs.values()) if (job.sent) count++;
    for (const [id, job] of jobs) {
      if (count >= REQUESTS) break;
      if (job.sent) continue;
      job.sent = true;
      worker.postMessage({...job.address, id, epoch});
      count++;
    }
  }
  const jobs = new Map(),
    ready = [];
  worker.onmessage = ({data}) => {
    if (jobs.has(data.id) && data.epoch === epoch) ready.push(data);
  };
  worker.onerror = (e) => {
    for (const job of jobs.values()) job.reject(Error(e.message));
    jobs.clear();
  };
  return {
    sync,
    switchEngine() {
      survey.switchEngine();
      for (const ctrl of refreshes.values()) ctrl.abort();
      refreshes.clear();
    },
    sample: (n) => survey.field?.sample(n, sample(n)) ?? sample(n),
    refresh(active) {
      for (const [mesh, ctrl] of refreshes) if (!active.has(mesh)) ctrl.abort();
      for (const mesh of active) {
        if (jobs.size >= REQUESTS) break;
        if (mesh.userData.epoch === epoch || refreshes.has(mesh)) continue;
        const task = new AbortController();
        refreshes.set(mesh, task);
        this.request(mesh.userData.tile, task.signal)
          .then((result) => {
            if (task.signal.aborted || result.epoch !== epoch) return;
            const data = mesh.geometry.attributes.position.data;
            data.array.set(result.buffer);
            data.needsUpdate = true;
            mesh.userData.epoch = epoch;
          })
          .catch((e) => {
            if (e.name !== 'AbortError') console.warn(e);
          })
          .finally(() => refreshes.delete(mesh));
      }
    },
    get pending() {
      return jobs.size;
    },
    request(tile, signal) {
      const id = ++serial;
      return new Promise((resolve, reject) => {
        const cancel = () => {
          jobs.delete(id);
          reject(new DOMException('Stale patch', 'AbortError'));
        };
        if (signal.aborted) return cancel();
        signal.addEventListener('abort', cancel, {once: true});
        const {f, z, x, y} = tile;
        const address = {f, z, x, y};
        jobs.set(id, {resolve, reject, signal, cancel, address});
        dispatch();
      });
    },
    pump() {
      for (let i = 0; ready.length && i < REQUESTS; i++) {
        const data = ready.shift(),
          job = jobs.get(data.id);
        if (!job || data.epoch !== epoch) continue;
        jobs.delete(data.id);
        job.signal.removeEventListener('abort', job.cancel);
        job.resolve(data);
      }
      dispatch();
    },
    dispose() {
      for (const job of jobs.values()) job.cancel();
      worker.terminate();
    },
  };
}
