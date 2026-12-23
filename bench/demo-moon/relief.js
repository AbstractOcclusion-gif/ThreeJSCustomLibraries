import {contactKm} from './contact.js';
import {createFades} from './fades.js';
import {around} from './joins.js';
import {DATA_LEVEL, keyOf, locate} from './tiles.js';
import {BOUNCE, HORIZON, N, SHADE, SLOPE_MIPS} from './relief-math.js';
import {DataArrayTexture, IntType, RedIntegerFormat} from 'three';

export const LAYERS = 150; // tiles kept on the GPU
const JOBS = 3, // tiles being prepared at once
  READY = 6, // prepared tiles that may wait for the GPU
  SUN_DRIFT = 0.02, // radians the sun may turn before shadows are traced again
  W = N + 1;
export const TILE_BYTES = W * W * 2 + SHADE * SHADE + BOUNCE.side ** 2 * 4 + W * W * 4 * 1.33;

const count = 2 ** DATA_LEVEL;
const cell = (t) => Math.min(count - 1, Math.max(0, Math.floor(((t + 1) / 2) * count)));

// Decoded relief on the GPU: four texture arrays that share layer numbers (height, slope, horizon towards the sun, light returned by the ground around).
export function createRelief(renderer, pack, makeWorker) {
  const gl = renderer.getContext(),
    worker = makeWorker(),
    waiting = new Map(),
    resident = new Map(),
    pending = new Map(),
    parsed = new Set(),
    grouped = new Map(),
    fades = createFades(),
    ready = [];
  const textures = {heights: new DataArrayTexture(), slopeMap: new DataArrayTexture(), horizonMap: new DataArrayTexture(), bounceMap: new DataArrayTexture()};
  textures.heights.format = RedIntegerFormat;
  textures.heights.type = IntType;
  const stats = {decoded: 0, uploads: 0, evicted: 0, queue: 0, decodeMs: 0, lights: 0};
  let free = [],
    frame = 0,
    serial = 0,
    working = 0,
    sun = null,
    sunStamp = 0,
    disposed = false;

  function ask(job, data, transfer = []) {
    return new Promise((done, fail) => {
      waiting.set(++serial, {done, fail});
      worker.postMessage({id: serial, job, ...data}, transfer);
    });
  }
  worker.onmessage = ({data}) => {
    const job = waiting.get(data.id);
    if (!job) return; // the sun direction needs no answer
    const {done, fail} = job;
    waiting.delete(data.id);
    if (data.error) fail(Error(data.error));
    else done(data.result);
  };
  worker.onerror = (e) => {
    for (const {fail} of waiting.values()) fail(Error('Relief decoder: ' + e.message));
    waiting.clear();
  };

  function allocate() {
    free = Array.from({length: LAYERS}, (_, i) => LAYERS - 1 - i);
    const anisotropy = gl.getExtension('EXT_texture_filter_anisotropic');
    const make = (texture, levels, format, width, filter) => {
      const id = gl.createTexture();
      renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, id);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, format, width, width, LAYERS);
      const set = (name, value) => gl.texParameteri(gl.TEXTURE_2D_ARRAY, name, value);
      set(gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      set(gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      set(gl.TEXTURE_MAG_FILTER, filter);
      set(gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : filter);
      if (levels > 1 && anisotropy) set(anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      // three.js binds this handle as it is: the version stays 0, so it never uploads over it.
      Object.assign(renderer.properties.get(texture), {__webglTexture: id, __webglInit: true});
      return id;
    };
    textures.heights.gpu = make(textures.heights, 1, gl.R16I, W, gl.NEAREST);
    textures.slopeMap.gpu = make(textures.slopeMap, SLOPE_MIPS, gl.RG16F, W, gl.LINEAR);
    textures.horizonMap.gpu = make(textures.horizonMap, 1, gl.R8, SHADE, gl.LINEAR);
    textures.bounceMap.gpu = make(textures.bounceMap, 1, gl.RGBA8, BOUNCE.side, gl.LINEAR);
  }
  function put(texture, level, layer, width, format, type, data) {
    renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, texture.gpu);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, level, 0, 0, layer, width, width, 1, format, type, data);
  }
  // Both follow the sun: the shadows, and the light that sunlit ground sends into them.
  const putLight = (layer, {light, bounce}) => {
    put(textures.horizonMap, 0, layer, SHADE, gl.RED, gl.UNSIGNED_BYTE, light);
    put(textures.bounceMap, 0, layer, BOUNCE.side, gl.RGBA, gl.UNSIGNED_BYTE, bounce);
  };
  function upload(entry) {
    const {layer, data} = entry;
    put(textures.heights, 0, layer, W, gl.RED_INTEGER, gl.SHORT, data.heights);
    data.mips.forEach((m, i) => put(textures.slopeMap, i, layer, W >> i, gl.RG, gl.FLOAT, m));
    putLight(layer, data);
    stats.uploads++;
  }
  // Oldest tile not used by the current picture. Whole faces stay for good.
  function room() {
    if (free.length) return free.pop();
    let oldest = null;
    for (const entry of resident.values()) if (entry.at[1] > 0 && entry.used < frame - 1 && (!oldest || entry.used < oldest.used)) oldest = entry;
    if (!oldest) return -1;
    resident.delete(oldest.key);
    stats.evicted++;
    return oldest.layer;
  }
  // Everything a tile is predicted from has to be decoded first.
  async function prepare(f, z, x, y) {
    if (z === 0) return;
    const group = keyOf(f, z - 1, x >> 1, y >> 1);
    if (parsed.has(group)) return;
    if (!grouped.has(group))
      grouped.set(
        group,
        (async () => {
          await prepare(f, z - 1, x >> 1, y >> 1);
          const bytes = await pack.read(pack.directory.groups[group]);
          const {missing, evicted} = await ask('group', {f, z: z - 1, x: x >> 1, y: y >> 1, bytes}, [bytes.buffer]);
          if (missing) forget(missing);
          else {
            evicted.forEach(forget);
            parsed.add(group);
          }
        })().finally(() => grouped.delete(group)),
      );
    await grouped.get(group);
  }
  function forget(key) {
    const [f, z, x, y] = key.split('_').map(Number);
    if (z) parsed.delete(keyOf(f, z - 1, x >> 1, y >> 1));
  }
  async function fetchTile(at, local = false) {
    const key = keyOf(...at),
      start = performance.now();
    working++;
    try {
      // The worker may have dropped a tile between two steps. Decode it again.
      for (let tries = 0; tries < 4; tries++) {
        // Its neighbours as well: they share its edges.
        await Promise.all(around(...at).map((next) => prepare(...next)));
        const data = await ask('tile', {at, stamp: sunStamp, preview: at[1] > 0});
        if (!data.missing) {
          // Still pending until it reaches the GPU, so it is not asked for twice.
          ready.push({key, at, data, local, used: frame, stamp: data.stamp});
          stats.decoded++;
          stats.decodeMs += performance.now() - start;
          return;
        }
        forget(data.missing);
      }
      throw Error('Relief tile ' + key + ' cannot be decoded');
    } catch (error) {
      pending.delete(key);
      throw error;
    } finally {
      working--;
    }
  }
  const failed = (error) => {
    if (!disposed) console.error(error);
  };
  async function relight(entry) {
    entry.relighting = true;
    try {
      const result = await ask('light', {at: entry.at, stamp: sunStamp});
      // Not decoded any more: leave the tile dark-correct by decoding its group again.
      if (result.missing) {
        forget(result.missing);
        await Promise.all(around(...entry.at).map((next) => prepare(...next)));
      } else if (resident.get(entry.key) === entry) {
        putLight(entry.layer, result);
        entry.light = result.light;
        entry.stamp = result.stamp;
        stats.lights++;
      }
    } finally {
      entry.relighting = false;
    }
  }
  function find(f, z, x, y) {
    for (; z >= 0; z--, x >>= 1, y >>= 1) {
      const entry = resident.get(keyOf(f, z, x, y));
      if (entry) return entry;
    }
    return null;
  }
  const nearest = (tile) => {
    for (; ; tile = tile.parent) {
      const entry = resident.get(tile.key);
      if (entry) return entry;
    }
  };
  return {
    textures,
    stats,
    coverage(tiles) {
      let loaded = 0;
      for (const tile of tiles) if (resident.has(tile.key)) loaded++;
      return tiles.length ? loaded / tiles.length : 1;
    },
    get resident() {
      return resident.size;
    },
    async start() {
      allocate();
      await Promise.all(
        pack.directory.roots.map(async (range, f) => {
          const bytes = await pack.read(range);
          await ask('root', {f, bytes}, [bytes.buffer]);
        }),
      );
      await Promise.all(pack.directory.roots.map((_, f) => fetchTile([f, 0, 0, 0])));
      while (ready.length) this.settle(0);
    },
    // At most one new tile reaches the GPU per frame.
    settle(now) {
      if (!ready.length) return false;
      // Preserve landing priority through upload. Within each set, coarse
      // tiles come first because they stand in for their children.
      ready.sort((a, b) => a.local - b.local || b.at[1] - a.at[1]);
      const entry = ready.pop();
      pending.delete(entry.key);
      if (resident.has(entry.key)) return false;
      const layer = room();
      if (layer < 0) return false;
      entry.layer = layer;
      upload(entry);
      entry.heights = entry.data.heights;
      entry.light = entry.data.light;
      entry.data = null;
      resident.set(entry.key, entry);
      return true;
    },
    setSun(direction) {
      if (sun && sun.angleTo(direction) < SUN_DRIFT) return;
      sun = direction.clone();
      sunStamp++;
      worker.postMessage({id: 0, job: 'sun', sun: {x: sun.x, y: sun.y, z: sun.z}});
    },
    // For every drawn tile: the data it shows, the coarser data it comes from, and the share of the first at the corners.
    // Another view of the ground, such as the reflections, brings its own fades.
    assign(drawn, now, out, shown = fades, support = []) {
      const primary = shown === fades;
      // The occasional reflection capture must not age or evict the flight view.
      if (primary) frame++;
      const wanted = new Map(), serialNow = {};
      let slots = LAYERS - pack.directory.roots.length;
      function request(t, local) {
        for (let d = t.data; d.z > 0 && d.asked !== serialNow; d = d.parent) {
          d.asked = serialNow;
          if (slots-- <= 0) break;
          const entry = resident.get(d.key);
          if (entry) entry.used = frame;
          else if (!pending.has(d.key)) wanted.set(d.key, {at: [d.f, d.z, d.x, d.y], local, distance: local ? 0 : t.distance - t.reach});
        }
      }
      shown.update(support.length ? support.concat(drawn) : drawn, now, resident);
      if (primary) {
        for (const t of support) request(t, true);
        for (const t of drawn) request(t, false);
      }
      const visible = primary ? new Set() : null;
      drawn.forEach((t, i) => {
        const {tile, corners} = shown.level(t),
          own = nearest(tile),
          parent = nearest(tile.parent ?? tile);
        if (visible) {
          visible.add(own);
          if (tile === t || corners?.some((c) => c.share < 1)) visible.add(parent);
        }
        // While the mesh eases into the tile above, so does its data.
        out(t, i, own, parent, corners, tile === t);
      });
      if (!primary) return;
      const queue = [...wanted.values()].sort((a, b) => b.local - a.local || a.at[1] - b.at[1] || a.distance - b.distance);
      stats.queue = queue.length + pending.size;
      // Never prepare a tile that has no layer to go to: the picture then keeps its coarser parent.
      let spare = free.length - pending.size;
      for (const entry of resident.values()) if (entry.at[1] > 0 && entry.used < frame - 1) spare++;
      if (spare <= 0 && !pending.size) stats.queue = 0;
      for (const {at, local} of queue) {
        if (working >= JOBS || ready.length >= READY || spare-- <= 0) break;
        pending.set(keyOf(...at), true);
        fetchTile(at, local).catch(failed);
      }
      // Resolve lighting independently, nearest visible ground first.
      // Never spend a full trace on an off-screen ancestor during arrival.
      if (!stats.queue) {
        let busy = 0;
        for (const entry of resident.values()) if (entry.relighting) busy++;
        for (const entry of visible) {
          if (busy >= 1) break;
          if (entry.stamp !== sunStamp && !entry.relighting) {
            busy++;
            relight(entry).catch(failed);
          }
        }
      }
    },
    advance: fades.advance,
    // Use the surface currently being drawn for contact, even while finer relief arrives.
    ground(up) {
      const [f, u, v] = locate(up), x = cell(u), y = cell(v);
      const active = fades.active(keyOf(f, DATA_LEVEL, x, y));
      if (!active) return contactKm(u, v, find(f, DATA_LEVEL, x, y));
      const {tile, corners} = active;
      return contactKm(u, v, nearest(tile), nearest(tile.parent), corners);
    },
    finest(up) {
      const [f, u, v] = locate(up);
      const active = fades.active(keyOf(f, DATA_LEVEL, cell(u), cell(v)));
      return active?.z === DATA_LEVEL && active.corners.every((c) => c.share === 1);
    },
    // How much of the sun a place sees, 0 to 1, from the shadow map the ground is drawn with.
    sunlit(up, height) {
      const [f, u, v] = locate(up);
      const entry = find(f, DATA_LEVEL, cell(u), cell(v)),
        [, z, x, y] = entry.at,
        at = (t, c) => Math.round(Math.min(1, Math.max(0, ((t + 1) / 2) * 2 ** z - c)) * (SHADE - 1));
      const skyline = (entry.light[at(v, y) * SHADE + at(u, x)] / 255) * (HORIZON.high - HORIZON.low) + HORIZON.low;
      return Math.min(1, Math.max(0, (Math.asin(height) - skyline) / 0.0094 + 0.5));
    },
    // After a lost context every layer has to be decoded again. Whole faces come back first.
    async reset() {
      resident.clear();
      ready.length = 0;
      pending.clear();
      allocate();
      await Promise.all(pack.directory.roots.map((_, f) => fetchTile([f, 0, 0, 0])));
      while (ready.length) this.settle(0);
    },
    dispose() {
      disposed = true;
      worker.terminate();
      for (const t of Object.values(textures)) gl.deleteTexture(t.gpu);
    },
  };
}
