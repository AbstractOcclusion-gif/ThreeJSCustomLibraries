import {children, roots, MESH_BUDGET, MAX_TILES, REQUESTS, ERROR_PX, LAST_LEVEL} from './projection.js';
import {makeMesh, disposeMesh} from './geometry.js';

// The native traversal prioritizes complete sibling groups, then finer levels.
// The parent is pinned while any part of its replacement is still being built.
export function nativeTree(provider, material) {
  const faces = roots(),
    stored = new Map(),
    pending = new Map(),
    draw = [];
  let frame = 0,
    bytes = 0,
    generated = 0,
    evicted = 0;
  const metrics = {};
  function request(tile) {
    const task = new AbortController();
    pending.set(tile.id, task);
    provider
      .request(tile, task.signal)
      .then(({buffer, epoch}) => {
        if (task.signal.aborted) return;
        const mesh = makeMesh(tile, buffer, material);
        mesh.userData.epoch = epoch;
        bytes += mesh.userData.bytes;
        generated++;
        stored.set(tile.id, {mesh, stamp: frame});
      })
      .catch((e) => {
        if (e.name !== 'AbortError') console.error(e);
      })
      .finally(() => {
        if (pending.get(tile.id) === task) pending.delete(tile.id);
      });
  }
  function drop(id) {
    const {mesh} = stored.get(id);
    bytes -= mesh.userData.bytes;
    evicted++;
    stored.delete(id);
    disposeMesh(mesh);
  }
  function step(view) {
    frame++;
    draw.length = 0;
    const wants = new Map();
    function touch(tile, priority) {
      const entry = stored.get(tile.id);
      if (entry) entry.stamp = frame;
      else wants.set(tile.id, {tile, priority});
      return entry;
    }
    function visit(tile, allowed) {
      view.measure(tile, metrics);
      if (!metrics.inView) return;
      const {error} = metrics;
      const entry = stored.get(tile.id);
      if (error > ERROR_PX && tile.z < LAST_LEVEL) {
        const kids = (tile.kids ??= children(tile));
        tile.touched = frame;
        if (!kids.some((child) => view.measure(child, metrics).inView)) return;
        let complete = true;
        for (const child of kids) if (!touch(child, error)) complete = false;
        for (const child of kids) visit(child, allowed && complete);
        if (complete) return;
      }
      if (allowed && entry) draw.push(entry.mesh);
    }
    for (const root of faces) {
      touch(root, Infinity);
      visit(root, true);
    }
    for (const [id, task] of pending)
      if (!wants.has(id)) {
        task.abort();
        pending.delete(id);
      }
    const requests = [...wants.values()].sort((a, b) => a.tile.z - b.tile.z || b.priority - a.priority);
    if (
      stored.size + pending.size + requests.length >= MAX_TILES ||
      stored.size > MAX_TILES * 0.8 ||
      bytes > MESH_BUDGET * 0.8
    ) {
      const cold = [...stored].filter(([, e]) => e.stamp !== frame).sort((a, b) => a[1].stamp - b[1].stamp);
      for (const [id] of cold) {
        if (stored.size < MAX_TILES * 0.75 && bytes < MESH_BUDGET * 0.75) break;
        drop(id);
      }
    }
    for (const {tile} of requests) {
      if (pending.size >= REQUESTS || bytes >= MESH_BUDGET || stored.size + pending.size >= MAX_TILES) break;
      if (!pending.has(tile.id)) request(tile);
    }
    if (frame % 90 === 0) {
      const prune = (tile) => {
        if (!tile.kids) return;
        if (tile.touched < frame - 120) delete tile.kids;
        else tile.kids.forEach(prune);
      };
      faces.forEach(prune);
    }
    return {draw, bytes, generated, evicted, queue: wants.size, cached: stored.size};
  }
  return {
    step,
    dispose() {
      for (const task of pending.values()) task.abort();
      pending.clear();
      for (const id of stored.keys()) drop(id);
    },
  };
}
