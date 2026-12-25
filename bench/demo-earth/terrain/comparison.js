import {RELEASE} from '../release.js';
import {coast, replay, summarize, FRAMES} from './route.js';
import {skyAt} from '../sky.js';
const $ = (id) => document.getElementById(id);
const names = ['Cube', 'NASA'];
const labels = [
  ['fps', 'Mean FPS', 1],
  ['p90', 'Frame p90 · ms', 1],
  ['cpu', 'Traversal p90 · ms', 2],
  ['full', 'Full detail · % of frames', 0],
  ['blank', 'Globe-only frames', 0],
  ['draws', 'Mean visible tiles', 1],
  ['built', 'Meshes built', 0],
  ['evictions', 'Evicted', 0],
  ['peak', 'Peak mesh data · MiB', 1],
];
export function comparison(state, ui, terrain, budget, signal) {
  let current = 'NASA',
    test = null,
    lastHUD = 0,
    lastTime = 0,
    nextFirst = 'Cube',
    report = null;
  const panel = $('results');
  function select(name, reset = false) {
    terrain.choose(name, reset);
    current = name;
    for (const n of names) $(n).classList.toggle('active', n === name);
  }
  select(current);
  for (const name of names) $(name).onclick = () => select(name);
  $('gridToggle').onclick = () => $('gridToggle').classList.toggle('active');
  $('coast').onclick = () => {
    ui.cancel();
    coast(state);
  };
  $('endResults').onclick = () => panel.close();
  $('review').onclick = () => panel.showModal();
  $('export').onclick = () => {
    if (!report) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], {type: 'application/json'}));
    const a = document.createElement('a');
    a.href = url;
    a.download = `Earth-${RELEASE}-results.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  function finish(message = '') {
    const keep = test;
    test = null;
    document.body.classList.remove('testing');
    $('terrainTools').append($('lab'));
    state.preload = false;
    budget.limit(keep.limited);
    budget.reset();
    select(keep.previous);
    ui.cancel();
    coast(state);
    $('progress').value = 0;
    $('runAB').textContent = 'Run A/B';
    $('readout').textContent = message;
  }
  function showReport() {
    const {summary, order, resolution} = report;
    $('table').innerHTML = labels
      .map(
        ([key, label, digits]) =>
          '<tr><td>' +
          label +
          '</td>' +
          names.map((n) => '<td>' + summary[n][key].toFixed(digits) + '</td>').join('') +
          '</tr>',
      )
      .join('');
    $('conditions').textContent = order.join(' → ') + '  ·  ' + resolution + '  ·  ' + FRAMES + ' frames each';
    $('review').hidden = false;
    panel.showModal();
  }
  function start() {
    if (test) {
      finish('Stopped');
      return;
    }
    ui.cancel();
    const order = nextFirst === 'Cube' ? names.slice() : names.slice().reverse();
    test = {
      order,
      limited: budget.limited,
      previous: current,
      index: 0,
      i: -1,
      prime: 0,
      log: {Cube: [], NASA: []},
      summary: {},
      started: performance.now(),
    };
    budget.limit(false);
    state.preload = true;
    // Keep Stop and progress reachable while the sheet is closed.
    document.body.append($('lab'));
    document.body.classList.add('testing');
    $('runAB').textContent = 'Stop';
    $('readout').textContent = 'Preparing both runs…';
  }
  $('runAB').onclick = start;
  for (const event of ['resize', 'visibilitychange']) {
    (event === 'resize' ? window : document).addEventListener(
      event,
      () => {
        if (test) finish('Interrupted · run again');
      },
      {signal},
    );
  }
  window.addEventListener(
    'keydown',
    (e) => {
      if (test && e.code === 'Escape') finish();
    },
    {signal},
  );
  function before(now, dt) {
    if (!test) return ui.update(dt);
    if (test.i >= 0) {
      const name = test.order[test.index];
      if (test.i === 0) select(name, true);
      if (test.i > 0) test.log[name].at(-1).interval = now - lastTime;
      if (test.i === FRAMES) {
        test.summary[name] = summarize(test.log[name]);
        if (test.index === 1) {
          report = {
            version: RELEASE,
            route: 'E02',
            order: test.order,
            resolution: test.resolution,
            summary: test.summary,
            frames: test.log,
          };
          nextFirst = test.order[1];
          finish();
          showReport();
          return ui.update(dt);
        }
        test.index++;
        test.i = 0;
        select(test.order[1], true);
      }
    }
    lastTime = now;
    replay(state, Math.max(0, test.i));
    const utc = Date.UTC(2026, 8, 22, 9);
    return {utc, sky: skyAt(utc, state.up, state.km), clouds: true, motion: 0};
  }
  function after(now, stats, resident, canvas) {
    if (test) {
      if (test.i === -1) {
        if (resident === 4 && ++test.prime >= 24) {
          test.i = 0;
          test.resolution = canvas.width + ' × ' + canvas.height;
        } else if (now - test.started > 30000) finish('Maps unavailable · retry');
        return;
      }
      const {draw, ...values} = stats;
      test.log[test.order[test.index]].push(values);
      test.i++;
      $('progress').value = (test.index * FRAMES + test.i) / (2 * FRAMES);
      $('readout').textContent = current + ' · ' + test.i + ' / ' + FRAMES + ' · ' + stats.visible + ' tiles';
    } else if (now >= lastHUD + 200) {
      lastHUD = now;
      $('readout').textContent = stats.local
        ? 'Flyby  ·  ' +
          (stats.inside > 0.1
            ? 'In cloud'
            : stats.rain > 0.05
              ? 'Rain ' + Math.round(stats.rain * 100) + '%'
              : 'Collioure') +
          '  ·  Hs ' +
          stats.waves.toFixed(1) +
          ' m'
        : stats.visible +
          ' visible  ·  L' +
          stats.level +
          '  ·  ' +
          stats.queue +
          ' pending  ·  ' +
          (stats.bytes / 1048576).toFixed(1) +
          ' MiB';
    }
  }
  return {
    before,
    after,
    get running() {
      return Boolean(test);
    },
    get grid() {
      return !test && $('gridToggle').classList.contains('active');
    },
  };
}
