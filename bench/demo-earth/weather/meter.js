import {measures} from '../flight/recorder.js';

// One outstanding query, only while the user is measuring. Never wait for
// completion and drop samples after a GPU clock discontinuity.
export function cloudMeter(renderer, state, signal) {
  const button = document.getElementById('measure22');
  const output = document.getElementById('result22');
  const gl = renderer.getContext();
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
    output.textContent = message;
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
  button.onclick = () => {
    if (recording) return stop('Stopped');
    ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    first = last = nextLabel = 0;
    startHold = state.plane?.holds || 0;
    frames = [];
    gpu = [];
    tiers = {};
    recording = true;
    output.textContent = 'Measuring…';
    button.textContent = 'Stop cloud test';
  };
  return {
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
      if (now > last) frames.push({interval: now - last});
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
          (g ? 'cloud GPU ' + g.median.toFixed(2) + ' ms' : 'GPU timer unavailable'),
      );
    },
    reset() {
      if (recording) stop('Graphics interrupted');
    },
  };
}
