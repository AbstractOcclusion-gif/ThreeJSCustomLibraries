import {RELEASE} from '../release.js';
import {lensSettings} from '../aviation/chase.js';
import {download} from './storage.js';
import {quantile} from './stream.js';
const summary = (a) => [0.5, 0.95, 0.99].map((q) => Math.round(quantile(a, q) * 10) / 10);
export function measure(f, state, seconds, trace) {
  const builds = [],
    frames = [],
    windows = [],
    path = [],
    tiers = {},
    engines = new Set(),
    modes = new Set();
  const lighting = {cloudFrames: 0, gridRefreshes: 0, reducedCloudMs: 0};
  const vegetation = {pages: 0, sphereTests: 0, markedBytes: 0, peakCrowns: 0};
  const initial = {...state.groundCounters},
    settings = state.groundRun?.();
  let peakFades = 0,
    uploadBytes = 0,
    uploadMs = 0,
    peakPages = 0,
    lastSolve = initial.solves,
    drawMs = 0;
  const stalls = [];
  const start = performance.now(),
    duration = seconds * 1000,
    s = f.stream.stats,
    bytes = s.bytes,
    km = f.distance,
    time = f.time,
    hold = f.holds;
  let previous = start,
    windowStart = start,
    count = 0,
    detail = 0,
    parent = 0,
    gap = 0,
    imagery = 0,
    peakDraw = 0,
    peakTriangles = 0;
  f.result = null;
  f.monitor = (now, budget, canvas) => {
    const dt = now - previous;
    if (dt <= 0) return;
    previous = now;
    frames.push(dt);
    vegetation.pages += s.treePages || 0;
    vegetation.sphereTests += s.treeTests || 0;
    vegetation.markedBytes += s.treeMarkedBytes || 0;
    vegetation.peakCrowns = Math.max(vegetation.peakCrowns, s.crowns || 0);
    if (state.cloudPass) {
      lighting.cloudFrames++;
      if (state.cloudPass.lightRefresh) lighting.gridRefreshes++;
      if (state.cloudPass.cloudScale < 1) lighting.reducedCloudMs += dt;
    }
    if (s.viewMs > 0) builds.push(s.viewMs);
    peakFades = Math.max(peakFades, s.fades || 0);
    peakPages = Math.max(peakPages, f.stream.pages?.size || 0);
    uploadBytes += s.uploadBytes || 0;
    uploadMs += s.uploadMs || 0;
    drawMs += s.drawMs || 0;
    const solves = state.groundCounters?.solves;
    if (dt > 50 && stalls.length < 200)
      stalls.push({ms: now - start, dt, solves: solves - lastSolve, upload: s.uploadMs, fades: s.fades});
    lastSolve = solves;
    count++;
    const a = state.surveyStats,
      tier = canvas.width + '×' + canvas.height + ' / ' + (budget.level + 1);
    tiers[tier] = (tiers[tier] || 0) + dt;
    engines.add(a.traversal.engine);
    modes.add(budget.mode);
    peakDraw = Math.max(peakDraw, a.calls);
    peakTriangles = Math.max(peakTriangles, a.triangles);
    if (s.backdrop && !f.orbit) imagery += dt;
    if (f.level === 16 && s.rendered) detail += dt;
    else if (f.level) parent += dt;
    else gap += dt;
    if (now - windowStart >= 10000) {
      windows.push((count * 1000) / (now - windowStart));
      windowStart = now;
      count = 0;
      if (trace) path.push([now - start, f.lat, f.lon, f.sim.pos.y, f.heading]);
    }
    f.countdown = Math.ceil((duration - now + start) / 1000);
    if (now - start < duration && frames.length < 200000) return;
    const elapsed = (now - start) / 1000,
      mb = (s.bytes - bytes) / 1e6,
      distance = (f.distance - km) / 1000;
    f.result = {
      version: 42,
      cloudPass: state.cloudPass,
      lighting,
      vegetation,
      extendedTerrain: !!f.options.horizon && !f.options.saver,
      outerTiles: s.outer || 0,
      terrainClouds: document.getElementById('depth21').checked,
      aircraft: f.hover ? 'Helicopter' : f.jet ? 'F-14' : 'Cessna',
      meanKmh: (distance * 3600) / elapsed,
      imageryPct: imagery / (10 * elapsed),
      detailPct: detail / (10 * elapsed),
      targetKmh: f.aim * 3.6,
      release: `${RELEASE} Flight Deck`,
      chase: {...lensSettings, fov: f.fov, armMetres: f.offset?.length()},
      ground: {
        settings,
        endSettings: state.groundRun?.(),
        peakFades,
        peakPages,
        uploadBytes,
        uploadMs,
        tileBuildMsP50P95P99: summary(builds),
        meanTerrainCPU: drawMs / frames.length,
        stalls,
        gpuMs: null,
        ...Object.fromEntries(Object.keys(initial).map((k) => [k, state.groundCounters[k] - initial[k]])),
      },
      p90: quantile(frames, 0.9),
      overBudget: frames.filter((x) => x > 1000 / 30).length,
      over50: frames.filter((x) => x > 50).length,
      elapsed,
      browser: navigator.userAgent,
      engines: [...engines],
      modes: [...modes],
      tierMs: tiers,
      simSeconds: f.time - time,
      km: distance,
      meanFPS: frames.length / elapsed,
      windows,
      atLeast29: windows.filter((a) => a >= 29).length / windows.length,
      intervalMs: summary(frames),
      worstMs: frames.reduce((a, b) => Math.max(a, b), 0),
      over250: frames.filter((a) => a > 250).length,
      holdSeconds: f.holds - hold,
      forcedTotal: f.forced,
      detailMs: detail,
      parentMs: parent,
      gapMs: gap,
      MB: mb,
      MBperKm: mb / distance,
      MBperHour: (mb * 3600) / elapsed,
      peakDraw,
      peakTriangles,
      rebases: f.shifts,
      session: {
        requests: s.requests,
        retries: s.retries,
        alternatives: s.alternatives,
        empty: s.empty,
        providers: {...s.providers},
        bytes: s.bytes,
        cacheHits: s.hits,
        errors: s.errors,
        cancelled: s.cancelled,
        peakBytesPerSec: s.peak,
        waste: s.wasted,
        coast: {
          tiles: s.shelves,
          colourSamples: s.shelfSamples,
          cacheHits: s.shelfHits,
          errors: s.shelfErrors,
        },
        peakGPU: s.peakGPU,
        peakCPU: s.peakCPU,
        interruptions: f.interruptions || 0,
        firstVisible: s.firstVisible,
        firstFine: s.firstFine,
        firstDEM: s.firstDEM,
        firstPhoto: s.firstPhoto,
        minimumEstimatedMargin: f.minMargin,
        msP50P95P99: Object.fromEntries(
          [
            'queue',
            'network',
            'decode',
            'bitmap',
            'readback',
            'colour',
            'worker',
            'shelf',
            'shelfRead',
            'overhead',
            'upload',
            'total',
          ].map((k) => [k, s[k]?.length ? summary(s[k]) : null]),
        ),
      },
      path,
    };
    f.monitor = null;
  };
}
export function report(f) {
  if (!f?.result) throw Error('Finish a timed flight test first');
  download(new Blob([JSON.stringify(f.result, null, 2)], {type: 'application/json'}), `${RELEASE}-results.json`);
}
