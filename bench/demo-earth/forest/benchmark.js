import {measures} from '../flight/recorder.js';
import {skyAt} from '../sky.js';
import {download} from '../france/storage.js';
import {probePose} from '../horizon/route.js';
import {canopyLab} from './canopy.js';

const el = (id) => document.getElementById(id);
const frames = 144,
  warmup = 16,
  settle = 15,
  timeout = 240000;
const fields = [
  ['fps', 'Mean FPS', 1],
  ['p95', 'Frame p95 · ms', 1],
  ['selectionMs', 'Tree selection · ms', 3],
  ['over50', 'Frames over 50 ms', 0],
  ['crowns', 'Mean trees', 0],
  ['peak', 'Peak trees', 0],
  ['triangles', 'Scene triangles', 0],
];
function summary(rows) {
  const mean = (key) => rows.reduce((total, row) => total + row[key], 0) / rows.length;
  return {
    ...measures(rows),
    selectionMs: mean('selectionMs'),
    crowns: mean('crowns'),
    triangles: mean('triangles'),
    peak: Math.max(...rows.map((row) => row.crowns)),
  };
}
function pose(state, index) {
  const t = (2 * Math.PI * index) / frames;
  probePose(state, [
    450 + 85 * Math.sin(t),
    -350 + 60 * Math.cos(t),
    435 + 55 * (1 - Math.cos(t)),
    62 + 11 * Math.cos(t),
    250 + 70 * Math.sin(t),
  ]);
  state.roll = -0.13 * Math.sin(t);
  state.relocate = true;
  state.hold = false;
}

function present({matches, summary: stats, engine, size, density, tint, logs}, colour) {
  const delta = (row) => (100 * (row.fps / stats[0].fps - 1)).toFixed(1) + '%';
  el('forestColumns').innerHTML = colour
    ? '<th>Thoré</th><th>Original</th><th>Tinted</th>'
    : '<th>Thoré</th><th>Classic</th><th>Leafy</th><th>Bare</th>';
  el('forestDelta').textContent = matches
    ? (colour ? 'Tinted ' : 'Leafy ') + (stats[1].fps > stats[0].fps ? '+' : '') + delta(stats[1])
    : 'Counts differ · retry';
  el('forestConditions').textContent =
    engine +
    ' · ' +
    size +
    ' · Eco · ' +
    logs[0].length +
    ' frames each · ' +
    density +
    '% density · ' +
    Math.round(tint * 100) +
    '% tint';
  el('forestTable').innerHTML =
    fields
      .map(
        ([key, label, places]) =>
          '<tr><td>' +
          label +
          '</td>' +
          stats.map((row) => '<td>' + row[key].toFixed(places) + '</td>').join('') +
          '</tr>',
      )
      .join('') +
    '<tr><td>FPS vs ' +
    (colour ? 'original' : 'Classic') +
    '</td><td>—</td>' +
    stats
      .slice(1)
      .map((row) => '<td>' + (matches ? delta(row) : '—') + '</td>')
      .join('') +
    '</tr>';
  el('forestParity').textContent = matches
    ? 'Tree counts matched at every pose.'
    : 'The runs saw different tree counts.';
  el('forestReview').hidden = false;
  el('forestResults').showModal();
}

export function forestComparison(state, ui, view, budget, canvas, signal) {
  const dialog = el('forestRun'),
    status = el('forestStatus'),
    mode = el('forestMode');
  let run, report;
  mode.onchange = () => {
    canopyLab.cards = mode.value === 'indexed';
    el('forestWinter').disabled = el('forestColour').disabled = !canopyLab.cards;
  };
  el('forestColour').onchange = () => {
    canopyLab.tint.value = +el('forestColour').value;
  };
  el('forestDensity').onchange = () => {
    canopyLab.density = +el('forestDensity').value;
  };
  el('forestWinter').onchange = () => {
    canopyLab.winter.value = +el('forestWinter').value;
  };
  el('forestReview').onclick = () => el('forestResults').showModal();
  el('forestDone').onclick = () => el('forestResults').close();
  el('forestSave').onclick = () =>
    download(new Blob([JSON.stringify(report)], {type: 'application/json'}), 'Earth-E54.3-Forest-FPS.json');

  function stop(message) {
    if (!run) return;
    const previous = run;
    run = null;
    state.pinForest = false;
    state.roll = 0;
    state.relocate = true;
    canopyLab.measuring = false;
    canopyLab.cards = previous.indexed;
    canopyLab.winter.value = previous.winter;
    canopyLab.tint.value = previous.tint;
    el('homeTrees').checked = previous.trees;
    budget.setMode(previous.mode, previous.level);
    budget.limit(previous.cap);
    dialog.close();
    if (message) {
      el('forestNote').textContent = message;
      el('settings').click();
    }
  }
  function finish() {
    const {logs, utc, size, engine, pages, colour, versions, order, amount} = run;
    const matches = logs[0].every((row, i) =>
      logs.every(
        (rows) => rows.length === 2 * frames && row.pose === rows[i].pose && row.crowns === rows[i].crowns,
      ),
    );
    report = {
      versions,
      renderer: 'E54.3 · satellite colour',
      density: canopyLab.density,
      tint: amount,
      modes: colour ? ['original', 'tinted'] : ['classic', 'leafy', 'bare'],
      warmupFrames: warmup,
      measuredPerPass: frames,
      order: order.map((i) => versions[i]),
      route: 'Thoré woodland',
      utc,
      size,
      engine,
      pages,
      quality: 'Eco',
      capped: false,
      matches,
      summary: logs.map(summary),
      logs,
    };
    stop();
    present(report, colour);
  }
  function start(colour) {
    if (run) return;
    const survey = view.survey,
      index = survey.destinations.findIndex((place) => place.horizon);
    if (index < 0) {
      el('forestNote').textContent = 'Wait for the built-in Thoré survey or restore the packs.';
      return;
    }
    const order = colour ? [0, 1, 1, 0] : [0, 1, 2, 2, 1, 0],
      versions = colour ? ['EZ Original', 'EZ Tinted'] : ['E54.0 Classic', 'E54.3 Leafy', 'E54.3 Bare'];
    state.cancelWeatherRead?.();
    if (view.living.active) view.living.leave();
    ui.cancel();
    survey.focus(index);
    const tint = canopyLab.tint.value;
    run = {
      colour,
      order,
      versions,
      tint,
      amount: colour ? tint || 0.7 : tint,
      level: budget.level,
      mode: budget.mode,
      cap: budget.limited,
      indexed: canopyLab.cards,
      winter: canopyLab.winter.value,
      trees: el('homeTrees').checked,
      logs: versions.map(() => []),
      pass: 0,
      i: -warmup,
      settled: 0,
      start: performance.now(),
      utc: ui.advanceUTC(0),
      engine: el('NASA').classList.contains('active') ? 'NASA' : 'Cube',
    };
    el('homeTrees').checked = true;
    budget.setMode('eco');
    budget.limit(false);
    canopyLab.measuring = true;
    el('forestProgress').value = 0;
    status.textContent = 'Loading woodland…';
    el('forestNote').textContent = colour
      ? 'Four passes compare original and tinted EZ leaves.'
      : 'Six passes compare Classic, Leafy and Bare at one density.';
    dialog.showModal();
  }
  el('testColour').onclick = () => start(true);
  el('forestStart').onclick = () => start(false);
  el('forestStop').onclick = () => stop('Stopped · original settings restored.');
  dialog.oncancel = (event) => {
    event.preventDefault();
    el('forestStop').onclick();
  };
  const interrupt = () => stop('Interrupted · run again with the screen held steady.');
  window.addEventListener('resize', interrupt, {signal});
  document.addEventListener('visibilitychange', interrupt, {signal});
  canvas.addEventListener('webglcontextlost', interrupt, {signal});

  // Attribute each frame interval to the pose actually submitted on the prior draw.
  function before(now) {
    if (run.pending) {
      run.pending.interval = now - run.last;
      run.pending = null;
    }
    if (run.i === frames) {
      if (++run.pass === run.order.length) return finish();
      run.i = -warmup;
    }
    if (!state.pinForest && now - run.start > timeout)
      return stop('Woodland unavailable · restore the built-in packs and retry.');
    run.last = now;
    canopyLab.selectionMs = 0;
    const current = run.order[run.pass];
    canopyLab.cards = run.colour || current !== 0;
    canopyLab.winter.value = +(current === 2);
    canopyLab.tint.value = run.colour && !current ? 0 : run.amount;
    pose(state, Math.max(0, run.i));
    return {sky: skyAt(run.utc, state.up, state.km), utc: run.utc, clouds: el('clouds').checked, motion: 0};
  }
  function after() {
    const {horizon, crowns, calls, triangles} = state.surveyStats;
    if (!state.pinForest) {
      const ready =
        horizon?.ready && !horizon.pending && !horizon.retiring && !horizon.uploadBytes && crowns > 0;
      run.settled = ready ? run.settled + 1 : 0;
      status.textContent = 'Preparing woodland · ' + (horizon?.pages ?? 0) + ' pages';
      if (run.settled < settle) return;
      run.pages = horizon.active.slice();
      run.size = canvas.width + ' × ' + canvas.height;
      state.pinForest = true;
      return;
    }
    const current = run.order[run.pass];
    if (run.i >= 0) {
      run.pending = {
        pass: run.pass,
        pose: run.i,
        crowns,
        calls,
        triangles,
        selectionMs: canopyLab.selectionMs,
      };
      run.logs[current].push(run.pending);
    }
    if (run.i === -warmup || run.i % 6 === 0) {
      el('forestProgress').value = (run.pass + Math.max(0, run.i) / frames) / run.order.length;
      status.textContent =
        run.versions[current] +
        '  ·  ' +
        (run.pass + 1) +
        ' / ' +
        run.order.length +
        '  ·  ' +
        (run.i < 0 ? 'Warming up' : crowns.toLocaleString() + ' trees');
    }
    run.i++;
    if (run.i === frames && run.pass === run.order.length - 1) el('forestProgress').value = 1;
  }
  return {
    before,
    after,
    get running() {
      return !!run;
    },
  };
}
