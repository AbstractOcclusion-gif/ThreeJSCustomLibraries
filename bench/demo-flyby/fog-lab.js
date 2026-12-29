const $ = (id) => document.getElementById(id);
const order = ['Off', 'A', 'B', 'C', 'D', 'E', 'E', 'D', 'C', 'B', 'A', 'Off'];
const paths = order.slice(0, 6);
export const percentile = (list, q) =>
  list.length ? [...list].sort((a, b) => a - b)[Math.ceil(list.length * q) - 1] : null;
export function summary(data, period) {
  const values = data.frames;
  return {
    n: values.length,
    ms: [0.5, 0.9, 0.95].map((q) => percentile(values, q)),
    missed: values.filter((t) => t > period + 2).length,
    stalls: values.filter((t) => t >= 100).length,
    draws: percentile(data.draws, 0.5),
    gpu: percentile(data.gpu, 0.5),
    gpuSamples: data.gpu.length,
    sizes: [...data.sizes],
  };
}
function gpuClock(gl) {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const pending = [];
  let current;
  function clear() {
    for (const job of pending) gl.deleteQuery(job.query);
    pending.length = 0;
  }
  return {
    begin(list) {
      if (!ext) return;
      if (gl.getParameter(ext.GPU_DISJOINT_EXT)) clear();
      while (pending.length && gl.getQueryParameter(pending[0].query, gl.QUERY_RESULT_AVAILABLE)) {
        const job = pending.shift();
        const ms = gl.getQueryParameter(job.query, gl.QUERY_RESULT) * 1e-6;
        if (ms > 0) job.list.push(ms);
        gl.deleteQuery(job.query);
      }
      if (!list || pending.length >= 12) return;
      const query = gl.createQuery();
      if (!query) return;
      current = {query, list};
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
    },
    end() {
      if (current) {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        pending.push(current);
        current = null;
      }
    },
    clear,
  };
}
function dimensions(renderer, budget, volume, fog) {
  const {width: w, height: h} = renderer.domElement;
  const scale = budget.tier.sea;
  const scene = Math.ceil(w * scale) + '×' + Math.ceil(h * scale);
  const clouds = volume.size.x + '×' + volume.size.y;
  return {
    scene,
    clouds,
    description:
      'L' +
      (budget.level + 1) +
      ' · ' +
      w +
      '×' +
      h +
      ' / ' +
      scene +
      ' / ' +
      clouds +
      (fog.active === 'D' || fog.active === 'E'
        ? ' · ' + fog.zones.zoneSteps.value + ' steps'
        : fog.active === 'C'
          ? ' · ' + fog.detail + (fog.detail === 1 ? ' site' : ' sites')
          : ''),
  };
}

export function createLab(fog, {renderer, budget, volume, resize, reset}) {
  let run = null,
    last = 0;
  const timer = gpuClock(renderer.getContext());
  const output = $('fogResults'),
    progress = $('fogProgress');
  const fmt = (v) => (v == null ? '—' : v.toFixed(1));
  function show() {
    const report = {};
    const sizes = new Set();
    const rows = paths.map((key) => {
      const a = (report[key] = summary(run.data[key], run.paced ? 1000 / 30 : 1000 / 60));
      for (const size of a.sizes) sizes.add(size);
      return (
        '<tr><th>' +
        key +
        '</th>' +
        [...a.ms.map(fmt), a.missed + '/' + a.stalls, a.draws ?? '—', fmt(a.gpu)]
          .map((v) => '<td>' + v + '</td>')
          .join('') +
        '</tr>'
      );
    });
    output.dataset.report = JSON.stringify(report);
    output.innerHTML =
      '<strong>' +
      (run.paced ? 'Auto · 30 FPS' : 'Locked L4 · uncapped') +
      ' · ' +
      run.count * 2 +
      ' frames each</strong>' +
      '<table><tr><th></th><th>P50</th><th>P90</th><th>P95</th><th>Late</th><th>Draw</th><th>GPU</th></tr>' +
      rows.join('') +
      '</table>' +
      '<small>Frame ms · Late / ≥100 ms · Median draws &amp; GPU ms (— unavailable)<br>Display / scene / clouds<br>' +
      [...sizes].join('<br>') +
      '</small>';
  }
  function finish(ok) {
    if (!run) return;
    if (ok) show();
    const {saved} = run;
    run = null;
    timer.clear();
    renderer.info.autoReset = saved.auto;
    fog.mode = saved.mode;
    fog.path = saved.path;
    fog.detail = saved.detail;
    fog.headroom = saved.headroom;
    budget.setMode(saved.quality, saved.level);
    budget.limit(saved.pace);
    resize();
    reset();
    document.body.classList.remove('measuring');
    progress.textContent = ok ? 'Complete · Camera released' : 'Stopped';
    $('stopBench').hidden = true;
    if (ok) output.scrollIntoView({block: 'nearest'});
  }
  function leg(i) {
    if (i === order.length) {
      finish(true);
      return;
    }
    const name = order[i];
    run.i = i;
    run.index = -run.warm;
    run.prev = null;
    fog.mode = name === 'Off' ? 'Off' : run.saved.mode === 'Off' ? 'Manual' : run.saved.mode;
    fog.path = name;
    fog.detail = 2;
    budget.setMode('auto');
    budget.limit(run.paced ? 30 : 0);
    resize();
    reset();
    progress.textContent = i + 1 + '/' + order.length + ' · ' + name + ' · View held';
  }
  function start(paced) {
    if (run) return;
    const short = $('quickBench').checked;
    const saved = {
      headroom: fog.headroom,
      mode: fog.mode,
      path: fog.path,
      detail: fog.detail,
      auto: renderer.info.autoReset,
      quality: budget.mode,
      level: budget.level,
      pace: budget.limited,
    };
    const data = Object.fromEntries(paths.map((key) => [key, {frames: [], draws: [], gpu: [], sizes: new Set()}]));
    run = {saved, paced, data, count: short ? 12 : 90, warm: short ? 6 : 30};
    output.replaceChildren();
    delete output.dataset.report;
    renderer.info.autoReset = false;
    $('stopBench').hidden = false;
    document.body.classList.add('measuring');
    $('stopBench').scrollIntoView({block: 'nearest'});
    leg(0);
  }
  $('lockBench').onclick = () => start(false);
  $('paceBench').onclick = () => start(true);
  $('stopBench').onclick = () => finish(false);
  return {
    get active() {
      return !!run;
    },
    get locked() {
      return !!run && !run.paced;
    },
    stop: () => finish(false),
    begin() {
      if (!run) return;
      renderer.info.reset();
      timer.begin(run.index >= 0 ? run.data[order[run.i]].gpu : null);
    },
    end(now) {
      if (run) {
        timer.end();
        const data = run.data[order[run.i]];
        if (run.index >= 0) {
          data.frames.push(now - run.prev);
          data.draws.push(renderer.info.render.calls);
          data.sizes.add(dimensions(renderer, budget, volume, fog).description);
        }
        run.prev = now;
        if (++run.index >= run.count) leg(run.i + 1);
        return;
      }
      if (now - last < 400 || $('sky').hidden || $('fogPanel').hidden || !$('fogLab').open) return;
      last = now;
      const {scene, clouds} = dimensions(renderer, budget, volume, fog);
      const path = fog.active;
      $('fogStats').textContent =
        path === 'E'
          ? 'E · ' + clouds + ' · ' + fog.zones.zoneSteps.value + ' max samples · 1 MiB terrain field'
          : path === 'D'
            ? 'D · ' + clouds + ' · up to ' + fog.zones.zoneSteps.value + ' samples · 256 KiB terrain mask'
            : path === 'Off'
              ? 'Flight 14 · No bank draws or updates'
              : path === 'A'
                ? 'A · ' + scene + ' · up to 16 steps · 650 m'
                : path +
                  ' · ' +
                  scene +
                  ' + clouds ' +
                  clouds +
                  ' · ' +
                  (path === 'B'
                    ? 'analytic · 0 samples'
                    : fog.detail + (fog.detail === 1 ? ' site' : ' sites') + ' · 256² · 341 KiB · baked once');
    },
  };
}
