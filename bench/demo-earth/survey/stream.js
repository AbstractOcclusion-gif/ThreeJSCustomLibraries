import {pageCache} from '../horizon/cache.js';
import {catalogue, hosted, clearRanges} from './ranges.js';
import {sideCount, surfacePack, CHILD_BYTES, ROOT_BYTES, smooth} from './format.js';
import {makeAtlas, bindings} from './atlas.js';
import {entry, nearby, fromBase64, valleyFile} from './library.js';
import {expand} from './archive.js';
import {freeSlot, evolve} from './pages.js';
import {demand, capacity} from './demand.js';
const $ = (id) => document.getElementById(id);
const MiB = 1048576;
export function surveys(renderer, DecodeWorker, PageWorker) {
  const uniforms = bindings(),
    slots = uniforms.packSlots.value;
  let downloaded = 0,
    reused = 0;
  let epoch = 0,
    serial = 0,
    request = 0,
    source = null,
    active = null,
    worker = null,
    job = null,
    ready = null;
  let onList = () => {};
  let portPermission = 0;
  const entries = [];
  const included = [...document.querySelectorAll('script[data-survey]')];
  $('restorePacks').hidden = false;
  const restore = () =>
    open(undefined, [...included.map((item) => fromBase64(item.textContent)), valleyFile()]);
  $('restorePacks').onclick = restore;
  let previous = null,
    cancelled = 0,
    evicted = 0,
    reason = '',
    blend = 0,
    permission = 0,
    lastHUD = 0,
    disposed = false;
  const cache = new Map(),
    failed = new Set();
  const stats = {cpu: 0, gpu: 0, temp: 0, pending: 0, cancelled: 0, evicted: 0};
  function cancel() {
    if (job || ready) cancelled++;
    ready?.result?.site?.photo?.close();
    job = ready = null;
    worker?.terminate();
    worker = null;
  }
  function drop() {
    cancel();
    if (active) {
      active.pages?.dispose();
      active.site?.photo?.close();
      active.atlas.map.dispose();
      uniforms.packMap.value = null;
      uniforms.packHere.value = uniforms.packMix.value = 0;
      active = null;
      epoch++;
    }
    slots.fill(0);
    previous = null;
    cache.clear();
    failed.clear();
    blend = 0;
  }
  let reading = null;
  let retreat = false,
    pinned = false;
  function unload() {
    if (pinned && !disposed) {
      request++;
      retreat = true;
      reason = 'Climbing before unload';
      return;
    }
    request++;
    entries.length = 0;
    onList();
    source = null;
    reason = 'E12 parent';
    drop();
    $('embedded').checked = false;
  }
  async function open(file, extra = []) {
    const ticket = ++request;
    reading = ticket;
    cancel();
    try {
      if (extra.length >= 8) throw Error('Too many files');
      const files = (await Promise.all([file, ...extra].map(async (f) => expand(await f)))).flat();
      if (files.length > 8) throw Error('Too many surveys');
      const loaded = await Promise.all(files.map(entry));
      if (!file) for (const item of loaded.slice(1)) item.label = 'Included';
      if (ticket !== request || disposed) return;
      cancel();
      for (const item of loaded) {
        const i = entries.findIndex((e) => e.pack.m.name === item.pack.m.name);
        if (i !== -1) entries.splice(i, 1);
        entries.unshift(item);
      }
      entries.length = Math.min(entries.length, 8);
      source = loaded[0];
      onList();
      reason = '';
      failed.clear();
      $('embedded').checked = !file;
    } catch {
      if (ticket === request) {
        reason = 'Rejected file · previous terrain kept';
        $('embedded').checked = source?.label === 'Built in';
      }
    } finally {
      if (reading === ticket) reading = null;
    }
  }
  $('embedded').onchange = (e) => {
    if (e.target.checked) return open();
    request++;
    const i = entries.findIndex((e) => e.label === 'Built in');
    if (i >= 0) entries.splice(i, 1);
    if (source?.label === 'Built in') {
      drop();
      source = entries[0] ?? null;
    }
    onList();
  };
  if (hosted()) {
    $('hosted').hidden = false;
    $('streamPacks').onclick = async () => {
      const key = ++request;
      try {
        const [file, ...rest] = await catalogue();
        if (key === request) await open(file, rest);
      } catch {
        if (key === request) reason = 'Catalogue unavailable · files retained';
      }
    };
    $('clearPacks').onclick = async () => {
      try {
        await clearRanges();
        reason = 'Range cache cleared';
      } catch {
        reason = 'Cache unavailable';
      }
    };
  }
  $('unload').onclick = unload;
  $('importPack').onclick = () => $('packFile').click();
  $('importZip').onclick = () => $('zipFile').click();
  $('zipFile').onchange = $('packFile').onchange = (e) => {
    const [f, ...rest] = e.target.files;
    e.target.value = '';
    if (f) open(f, rest);
  };
  function decode(id) {
    if (!worker) {
      worker = new DecodeWorker();
      worker.onmessage = ({data}) => {
        if (job?.token !== data.token) {
          data.result?.site?.photo?.close();
          return;
        }
        downloaded += data.io?.downloaded ?? 0;
        reused += data.io?.reused ?? 0;
        ready = data;
        job = null;
      };
      const owner = worker;
      worker.onerror = () => {
        if (worker !== owner) return;
        if (job) ready = {id: job.id, error: 'Worker unavailable'};
        job = null;
        worker?.terminate();
        worker = null;
      };
    }
    job = {id, token: ++serial};
    const pack = source.pack;
    worker.postMessage({...job, pack: pack.file.segments ? {...pack, file: pack.file.base} : pack});
  }
  function install(result) {
    const {m} = source.pack;
    const field = surfacePack(m, result.h, result.site),
      f = field.frame;
    const atlas = makeAtlas(result);
    renderer.initTexture(atlas.map);
    ready = null;
    drop();
    active = {
      source,
      field,
      atlas,
      site: result.site,
      pages: m.horizon ? pageCache(source.pack, field.core, renderer, PageWorker) : null,
      normalMs: result.normalMs,
      usableMs: performance.now() - source.started,
    };
    epoch++;
    uniforms.packMap.value = atlas.map;
    uniforms.packShape.value.copy(atlas.shape);
    uniforms.packUp.value.copy(f.up);
    uniforms.packEast.value.copy(f.east).multiplyScalar(m.radii[0]);
    uniforms.packSouth.value.copy(f.north).multiplyScalar(-m.radii[1]);
    uniforms.packHeight.value.set(m.scale, m.offset);
    uniforms.packRect.value.set(...m.rect, Math.max(m.sourceDEM, m.levels[0]));
    uniforms.packHere.value = +field.local;
  }
  function put(id, pixels) {
    const slot = freeSlot(cache, capacity(active.field.m));
    if (slot < 0) return;
    active.atlas.put(slot, pixels, renderer);
    cache.set(id, {slot, opacity: 0});
  }
  function tick(s, dt) {
    pinned =
      !!active?.field.core &&
      s.km < 2 &&
      s.up.dot(active.field.core.up) > (active.pages?.stats.resident ? 0.99998 : 0.99999995);
    s.evacuate = pinned && (retreat || active.source !== source);
    if (s.evacuate) return;
    if (retreat) {
      retreat = false;
      unload();
      return;
    }
    const next = nearby(entries, source, s.up);
    if (next !== source) {
      cancel();
      source = next;
      reason = '';
      $('embedded').checked = source?.label === 'Built in';
    }
    if (!source) return;
    const {
      frame: f,
      pack: {m},
    } = source;
    const u = f.u(s.up),
      v = f.v(s.up),
      side = f.width;
    const far = s.up.dot(f.up) < 0.9998 || Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * side > 48000;
    if (far || s.km > 100) {
      if (active || job || ready) drop();
      return;
    }
    if (s.km > 68 && !active) return;
    if (!active || active.source !== source) {
      if (ready) {
        if (ready.error) {
          reason = 'Rejected data · previous terrain kept';
          const bad = entries.indexOf(source);
          if (bad >= 0) entries.splice(bad, 1);
          onList();
          source = active?.source ?? null;
          if (source && !entries.includes(source)) {
            entries.unshift(source);
            onList();
          }
          $('embedded').checked = source?.label === 'Built in';
          cancel();
          return;
        }
        install(ready.result);
        return;
      }
      if (!job) {
        source.started = performance.now();
        decode(0);
      }
      return;
    }
    const seconds = Math.max(0.01, dt);
    const p = previous ?? {u, v, km: s.km};
    const fx = s.north.dot(f.east),
      fz = -s.north.dot(f.north);
    const moved = Math.hypot(u - p.u, v - p.v);
    const turn = previous && p.fx * fx + p.fz * fz < -0.15;
    const k = moved < 0.12 ? side / seconds : 0;
    const du = (u - p.u) * k,
      dv = (v - p.v) * k;
    const wanted = demand(
      {
        u,
        v,
        km: s.km,
        du,
        dv,
        descent: (1000 * (p.km - s.km)) / seconds,
        fx,
        fz,
        pixels:
          (renderer.domElement.height * Math.min(1, innerWidth / innerHeight)) /
          (2 * Math.tan((25 * Math.PI) / 180)),
      },
      m,
      cache,
    );
    previous = {u, v, km: s.km, fx, fz};
    const queued = job ?? ready;
    if (queued && (turn || !wanted.includes(queued.id))) cancel();
    evicted += evolve(cache, slots, wanted, dt);
    if (ready) {
      if (ready.error) {
        failed.add(ready.id);
        reason = 'Damaged detail · overview retained';
      } else put(ready.id, ready.result.pixels);
      ready = null;
    }
    const id = wanted.find((key) => !cache.has(key) && !failed.has(key));
    if (!job && id && cache.size < capacity(m)) decode(id);
  }
  function update(s, dt) {
    if (s.plane?.stream) {
      if (active) drop();
      pinned = s.evacuate = false;
      s.surveyZone = s.portZone = 0;
      stats.horizon = null;
      s.surveyStats = stats;
      return;
    }
    tick(s, dt);
    const f = active?.field.frame;
    const u = f?.u(s.up) ?? -1,
      v = f?.v(s.up) ?? -1;
    const near = f && s.up.dot(f.up) > 0.9998;
    blend = active ? Math.min(1, blend + 3 * dt) : 0;
    uniforms.packMix.value = near ? blend * (1 - smooth((s.km - 30) / 30)) : 0;
    uniforms.packOptions.value.set(
      +$('relief').checked,
      +$('reconstruct').checked,
      +$('contours').checked,
      +(active?.field.m.overlay === 'transport-1' && $('showRoads').checked),
    );
    // On unload the identical resident parent DEM supplies a controlled climb.
    permission = active?.field.local ? 1 : Math.max(0, permission - dt / 5);
    s.surveyZone = permission;
    portPermission =
      active?.field.local && active.field.m.version === 2 ? 1 : Math.max(0, portPermission - dt / 5);
    s.portZone = portPermission;
    $('embedded').checked = entries.some((e) => e.label === 'Built in');
    const n = active?.atlas.map.image.data.byteLength ?? 0;
    const m = active?.field.m;
    const side = m ? sideCount(m) : 1,
      cols = 4 * side;
    const key = 1 + Math.floor(u * cols) + cols * Math.floor(v * cols);
    const edge = Math.min(u, v, 1 - u, 1 - v);
    const bay = active?.field.local
      ? smooth(
          (Math.max(Math.abs(u * m.rect[2] + m.rect[0]), Math.abs(v * m.rect[2] + m.rect[1] - 1000)) - 4000) /
            360,
        )
      : 1;
    const weight = uniforms.packMix.value * smooth((edge * side) / 0.1) * bay;
    const pending = job ?? ready;
    // Upper bound includes a raw root, decoded copies and both normal levels.
    const temp =
      pending && source
        ? pending.id
          ? CHILD_BYTES
          : ROOT_BYTES * 2 + sideCount(source.pack.m) ** 2 * 720896
        : 0;
    const site = active?.site;
    const horizon = active?.pages?.tick(s, dt);
    stats.horizon = horizon ? {...horizon} : null;
    const siteCPU = site
      ? Object.values(site).reduce((sum, a) => sum + (a.byteLength || 0), 0) +
        site.ground.byteLength +
        site.safety.byteLength +
        16777216
      : 0;
    const siteGPU = site
      ? Math.ceil((16777216 * 4) / 3) +
        site.mask.byteLength +
        site.topo.byteLength +
        site.town.byteLength +
        site.cables.byteLength +
        4 * site.trees.byteLength
      : 0;
    Object.assign(stats, {
      town: 0,
      crowns: 0,
      uploadMs: 0,
      uploadBytes: 0,
      siteCPU: horizon?.cpu ?? siteCPU,
      siteGPU: horizon?.gpu ?? siteGPU,
      cpu: n + (active?.field.h.byteLength ?? 0) * 2,
      gpu: n,
      temp: temp + (pending && !pending.id && source?.pack.m.inland ? 56 * 1048576 : 0),
      pending: +!!pending,
      roads: near && !!uniforms.packOptions.value.w && weight > 0,
      downloaded,
      reused,
      fileBytes: source?.pack.file.size ?? 0,
      cancelled,
      evicted,
      surveys: active ? side * side : 0,
      files: entries.length,
      tiles: cache.size,
      sheet: active && edge >= 0 ? 1 + Math.floor(u * side) + side * Math.floor(v * side) : 0,
      fading: [...cache.values()].filter((p) => p.opacity < 1).length,
      source: active?.field.m.name ?? 'Parent',
      weight,
      normalMs: active?.normalMs,
      usableMs: active?.usableMs,
      detail: weight > 0 && cache.has(key),
      generation: epoch,
    });
    s.surveyStats = stats;
    if (performance.now() - lastHUD > 140) {
      lastHUD = performance.now();
      const full = entries.some((e) => e.pack.m.horizon?.full);
      $('mountNote').textContent = full
        ? 'Cessna · 5 min 13 s eastbound. Camera tour · 13 min 14 s. IGN · 1.95 m ground · 0.98 m imagery.'
        : 'Add E15-Thore.zip before departure for the full valley. The 60 s preview turns back across the old edge. IGN · 1.95 m ground · 0.98 m imagery.';
      $('corridorStatus').textContent = full
        ? 'FULL SURVEY   /   MAZAMET ↔ LACABARÈDE'
        : 'Included · 4 × 3 km   /   Add E15-Thore.zip for Mazamet';
      for (const id of ['saint', 'arrival', 'returnValley']) $(id).disabled = !full;
      if ($('launchHome').querySelector) {
        $('launchHome').querySelector('small').textContent = full
          ? 'MAZAMET   →   LACABARÈDE'
          : 'LACABARÈDE   /   SHORT FLIGHT';
        $('launchHome').disabled = !entries.some((e) => e.pack.m.horizon);
        $('flyPlane').disabled = $('launchHome').disabled;
        $('flyPlane').textContent = full ? 'Fly from Mazamet →' : 'Fly the east meadow →';
      }
      const src = source ? source.label + ' · ' + source.pack.m.name : 'Survey off';
      $('packStatus').textContent = [
        src + ' · ' + entries.length + (entries.length === 1 ? ' file' : ' files'),
        active ? stats.surveys + ' surveys · ' + stats.fading + ' fading pages' : '',
        reason,
        source?.pack.file.url
          ? (downloaded / MiB).toFixed(2) + ' MiB fetched · ' + (reused / MiB).toFixed(2) + ' MiB cached'
          : '',
        active
          ? 'DEM ' +
            Math.max(m.sourceDEM, m.levels[0]).toFixed(2) +
            ' m · ' +
            cache.size +
            '/' +
            capacity(m) +
            ' detail tiles'
          : source
            ? 'Waiting for approach'
            : 'E12 coverage',
        'CPU ' +
          (stats.cpu / MiB).toFixed(2) +
          ' · GPU ' +
          (n / MiB).toFixed(2) +
          ' · Decode ' +
          (temp / MiB).toFixed(2) +
          ' MiB',
        'Mesh ' + ((stats.mesh || 0) / MiB).toFixed(2) + ' MiB · ' + (stats.meshJobs || 0) + ' jobs',
        stats.pending + ' pending · ' + cancelled + ' cancelled · ' + evicted + ' evicted',
      ]
        .filter(Boolean)
        .join('\n');
      if (horizon)
        $('packStatus').textContent +=
          '\nLiDAR 1.95 m · RGB 0.98 m · ' +
          horizon.pages +
          ' pages · ' +
          horizon.evicted +
          ' out · ' +
          horizon.reloaded +
          ' back';
      const line = $('packLine');
      line.hidden = (!near && !s.surveyZone) || s.km > 40;
      line.textContent =
        weight > 0.001
          ? (m.version === 2 ? 'Sheet ' + stats.sheet + '/9' : m.name) +
            ' · ' +
            m.levels[stats.detail ? 1 : 0].toFixed(1) +
            ' m RGB · ' +
            Math.round(100 * weight) +
            '%'
          : 'E12 parent · ' + src;
      if (horizon?.resident) line.textContent = 'IGN · 1.95 m terrain · ' + horizon.pages + ' pages';
      const strip = $('coastStrip');
      strip.hidden = line.hidden || weight <= 0.001;
      strip.textContent = line.textContent;
    }
  }
  if (hosted() && new URLSearchParams(location.search).has('stream')) $('streamPacks').onclick();
  else restore();
  return {
    uniforms,
    update,
    stats,
    unload,
    open,
    set onList(fn) {
      onList = fn;
    },
    get reading() {
      return reading === request;
    },
    get destinations() {
      return entries.map((e) => e.pack.m);
    },
    focus(index) {
      if (!entries[index]) return;
      if (source !== entries[index]) cancel();
      source = entries[index];
    },
    get site() {
      return active?.pages?.stats ?? active?.site;
    },
    get field() {
      return active?.field;
    },
    get epoch() {
      return epoch;
    },
    resetContext() {
      this.switchEngine();
      function rebind(texture) {
        texture.dispose();
        texture.needsUpdate = true;
      }
      if (active) rebind(active.atlas.map);
      if (active?.pages) {
        for (const page of active.field.core.pages.values()) {
          page.remove?.();
          for (const texture of page.textures) rebind(texture);
        }
      }
    },
    switchEngine() {
      cancel();
      active?.pages?.invalidate();
    },
    dispose() {
      disposed = true;
      onList = () => {};
      if (hosted()) $('clearPacks').onclick = $('streamPacks').onclick = null;
      unload();
      $('zipFile').onchange = $('importZip').onclick = $('restorePacks').onclick = null;
      $('packFile').onchange = $('embedded').onchange = $('unload').onclick = $('importPack').onclick = null;
    },
  };
}
