import {localLimit} from './flyby-field.js';
import {measures} from '../flight/recorder.js';

// One outstanding query, only while the user is measuring. Never wait for
// completion and drop samples after a GPU clock discontinuity.
export function cloudMeter(renderer, state, signal) {
  const button = document.getElementById('measure22');
  const output = document.getElementById('result22');
  const routeOutput = document.getElementById('routeResult57');
  const gl = renderer.getContext();
  let route = false, refreshes = 0, projected = 0;
  let bands;
  function report(message) {
    output.textContent = message;
    if (route && routeOutput) routeOutput.textContent = message;
  }
  let ext,
    query,
    recording = false,
    first,
    last,
    pending = false;
  let frames, gpu, startHold, tiers, nextLabel;
  function stop(message) {
    if (query && !gl.isContextLost()) gl.deleteQuery(query);
    query = null;
    recording = pending = false;
    report(message);
    route = false;
    button.textContent = '60 s cloud test';
  }
  signal.addEventListener('abort', () => stop(''));
  document.addEventListener(
    'visibilitychange',
    () => {
      if (recording && document.hidden) stop('Interrupted · keep the tab visible');
    },
    {signal},
  );
  function start(flight = false) {
    if (recording) stop('Restarted');
    route = flight;
    refreshes = projected = 0;
    bands = {Orbit: [], Approach: [], Hybrid: [], Low: []};
    state.cloudReport = null;
    ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    first = last = nextLabel = 0;
    startHold = state.plane?.holds || 0;
    frames = [];
    gpu = [];
    tiers = {};
    recording = true;
    report('Measuring…');
    button.textContent = 'Stop cloud test';
  }
  button.onclick = () => recording ? stop('Stopped') : start();
  return {
    startRoute() { start(true); },
    begin() {
      if (!recording || !ext) return;
      if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
        if (query) gl.deleteQuery(query);
        query = null;
        gpu.length = 0;
      }
      if (query && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
        const ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
        if (ms > 0) gpu.push({interval: ms});
        gl.deleteQuery(query);
        query = null;
      }
      if (!query && frames.length % 8 === 0) {
        query = gl.createQuery();
        if (query) {
          gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
          pending = true;
        }
      }
    },
    end() {
      if (!pending) return;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      pending = false;
    },
    tick(now, budget) {
      if (!recording) return;
      if (!first) first = last = now;
      if (route && !state.marine57) return stop('Route interrupted');
      if (now > last) {
        const sample = {interval: now - last};
        frames.push(sample);
        if (route) {
          const band = state.km >= 27 ? 'Orbit' : state.km >= localLimit ? 'Approach'
            : state.km >= 5 ? 'Hybrid' : 'Low';
          bands[band].push(sample);
          if (state.columnRefresh != null) {
            projected++;
            if (state.columnRefresh) refreshes++;
          }
        }
      }
      last = now;
      const p = state.cloudPass;
      const tier = p
        ? [
            p.model,
            p.width + '×' + p.height,
            p.localSteps ? p.localSteps + '+' + p.steps : p.steps,
            p.separateDepth ? 'depth' : 'standard',
            budget.mode,
          ].join(' · ')
        : 'Other';
      tiers[tier] = (tiers[tier] || 0) + 1;
      if (now >= nextLabel) {
        nextLabel = now + 1000;
        button.textContent = 'Stop · ' + Math.ceil(60 - (now - first) / 1000) + ' s';
      }
      if (now - first < 60000) return;
      const f = measures(frames),
        g = measures(gpu);
      const result = {
        medianFPS: 1000 / f.median,
        p95: f.p95,
        worst: f.worst,
        stalls: frames.filter((r) => r.interval > 250).length,
        holds: Math.max(0, (state.plane?.holds || 0) - startHold),
        gpuMedian: g?.median ?? null,
        gpuSamples: gpu.length,
        tiers,
      };
      let summary = '';
      if (route) {
        result.bands = Object.fromEntries(Object.entries(bands).map(([name, rows]) => [name, measures(rows)]));
        result.columns = {refreshes, projected};
        result.overBudget = f.over33;
        result.samples = f.frames;
        const sections = Object.entries(result.bands).filter(([, m]) => m)
          .map(([name, m]) => name + ' ' + m.fps.toFixed(1));
        summary = ' · FPS by altitude · ' + sections.join(' / ') +
          ' · Shadow updates ' + refreshes + '/' + projected +
          ' · Over 33.3 ms ' + f.over33 + '/' + f.frames;
      }
      state.cloudReport = result;
      stop(
        result.medianFPS.toFixed(1) +
          ' FPS median · p95 ' +
          f.p95.toFixed(1) +
          ' ms · ' +
          result.stalls +
          ' over 250 ms · holds ' +
          result.holds.toFixed(1) +
          ' s · ' +
          (g ? 'cloud GPU ' + g.median.toFixed(2) + ' ms' : 'GPU timer unavailable') + summary,
      );
    },
    reset() {
      if (recording) stop('Graphics interrupted');
    },
  };
}
