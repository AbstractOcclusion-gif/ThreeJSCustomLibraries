import './style.css';
import {beyond, Journey} from './flight.js';
import {xy, tile, source, RAD, heights} from './grid.js';
import {transfer, validate} from './source.js';
import {Stream, quantile} from './stream.js';
import {clear, inventory, exportArea, importArea} from './storage.js';
import {measure, report} from './bench.js';
import {setView} from '../aviation/aircraft.js';
import {VectorTile} from '@mapbox/vector-tile';
import Pbf from 'pbf';
const $ = (id) => document.getElementById(id);
const places = [
  ...beyond.filter((_, i) => [0, 5, 8].includes(i)),
  [43.602, 1.44, 'Toulouse'],
  [48.85, 2.35, 'Paris'],
  [45.923, 6.87, 'Chamonix'],
  [45.8326, 6.8652, 'Mont Blanc'],
  [43.45, 4.43, 'Camargue'],
  [48.39, -4.485, 'Brest'],
  [42.426, 3.16, 'Spanish border'],
  [42.306, 9.15, 'Corse · Corte'],
  [-20.882, 55.45, 'La Réunion'],
  [4.938, -52.333, 'Guyane'],
  [16.24, -61.54, 'Guadeloupe'],
  [14.61, -61.08, 'Martinique'],
  [-12.78, 45.23, 'Mayotte'],
  [46.78, -56.18, 'Saint-Pierre-et-Miquelon'],
  [18.07, -63.08, 'Saint-Martin'],
  [17.9, -62.85, 'Saint-Barthélemy'],
  [-22.27, 166.45, 'Nouvelle-Calédonie'],
  [-17.54, -149.57, 'Polynésie française'],
  [-13.28, -176.18, 'Wallis-et-Futuna'],
  [10.3, -109.22, 'Clipperton'],
  [-49.35, 70.22, 'TAAF · Kerguelen'],
  [-46.42, 51.86, 'TAAF · Crozet'],
  [-37.83, 77.55, 'TAAF · Amsterdam'],
  [-38.72, 77.53, 'TAAF · Saint-Paul'],
  [-22.35, 40.36, 'TAAF · Îles Éparses'],
  [-66.66, 140, 'TAAF · Terre Adélie'],
];
function pick() {
  const c = $('picker18'),
    ctx = c.getContext('2d');
  function show() {
    const lat = +$('lat18').value,
      lon = +$('lon18').value;
    const outside = lat < 40 || lat > 52 || lon < -7 || lon > 11;
    const x = (a) => 260 + (a - 2) * 16,
      y = (b) => 135 + (46.3 - b) * 22;
    ctx.fillStyle = '#061d2a';
    ctx.fillRect(0, 0, 520, 270);
    ctx.strokeStyle = '#153341';
    ctx.lineWidth = 1;
    for (let i = 0; i < 520; i += 34) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 270);
      ctx.moveTo(0, i);
      ctx.lineTo(520, i);
      ctx.stroke();
    }
    for (const outline of [
      [
        [-4.8, 48.5],
        [-3.4, 48.8],
        [-1.6, 48.6],
        [-1.9, 49.7],
        [0.1, 49.5],
        [1.6, 50.1],
        [1.85, 51.1],
        [3, 51],
        [4.3, 50],
        [5, 50.1],
        [6.3, 49.5],
        [8.2, 49],
        [7.4, 47.5],
        [6.1, 46.3],
        [6.8, 46.4],
        [7, 45.4],
        [6.9, 44.3],
        [7.5, 43.8],
        [5.7, 43],
        [4.5, 43.5],
        [3.1, 43],
        [3.1, 42.4],
        [1.6, 42.5],
        [-1.8, 43.35],
        [-1.2, 45.7],
        [-2.2, 47.3],
        [-4.6, 48],
      ],
      [
        [8.55, 42.3],
        [9.4, 43],
        [9.45, 41.7],
        [9.1, 41.4],
      ],
    ]) {
      ctx.beginPath();
      for (const [a, b] of outline) ctx.lineTo(x(a), y(b));
      ctx.closePath();
      ctx.fillStyle = '#1f5559';
      ctx.fill();
      ctx.strokeStyle = '#58a69d';
      ctx.stroke();
    }
    ctx.font = '18px system-ui';
    ctx.fillStyle = '#cee0e6';
    for (const [a, b, name] of [places[4], places[8], places[3], places[5], places[10]])
      ctx.fillText('· ' + name.split(' ·')[0], x(b), y(a));
    if (!outside) {
      ctx.beginPath();
      ctx.arc(x(lon), y(lat), 7, 0, Math.PI * 2);
      ctx.fillStyle = '#ffcb83';
      ctx.fill();
    }
    ctx.fillStyle = '#9ac1c9';
    ctx.font = '16px system-ui';
    ctx.fillText(outside ? 'Overseas · check coverage' : 'Tap mainland or Corsica', 12, 255);
  }
  const set = (a, b) => {
    $('lat18').value = a;
    $('lon18').value = b;
    show();
  };
  for (const [i, p] of places.entries()) $('place18').add(new Option(p[2], i));
  $('place18').add(new Option('Custom coordinates', ''));
  $('place18').onchange = () => {
    const v = $('place18').value;
    if (v !== '') set(...places[v]);
  };
  $('lat18').oninput = $('lon18').oninput = () => {
    $('place18').value = '';
    show();
  };
  c.onclick = (e) => {
    $('place18').value = '';
    set(
      (46.3 - ((270 * e.offsetY) / c.clientHeight - 135) / 22).toFixed(5),
      (2 + ((520 * e.offsetX) / c.clientWidth - 260) / 16).toFixed(5),
    );
  };
  set(...places[0]);
}
function inset(f) {
  const canvas = $('inset'),
    s = f.stream;
  canvas.hidden = false;
  const c = canvas.getContext('2d'),
    [x, y] = xy(f.lat, f.lon),
    size = 34;
  c.fillStyle = '#071e2b';
  c.fillRect(0, 0, 200, 165);
  for (const p of s.pages.values())
    if (p.z === 16) {
      c.fillStyle = p.texture ? '#327e70' : p.dem ? '#485d64' : '#955f35';
      c.fillRect(100 + size * (p.x - x), 82 + size * (p.y - y), size - 1, size - 1);
    }
  c.strokeStyle = '#ffcb83';
  c.beginPath();
  c.moveTo(100, 82);
  const k = (size * s.lead) / (611 * Math.cos(f.lat * RAD));
  c.lineTo(100 + k * Math.sin(f.heading), 82 - k * Math.cos(f.heading));
  c.stroke();
  c.fillStyle = 'white';
  c.beginPath();
  c.arc(100, 82, 4, 0, 7);
  c.fill();
  c.font = '11px monospace';
  c.fillText('N ↑  ' + f.lat.toFixed(4) + '  ' + f.lon.toFixed(4), 8, 15);
  c.fillText('IGN  ' + f.level + '  /  ' + s.pending.size + ' pending', 8, 156);
}
export function france(state, tour, aircraft, manual, show) {
  const panel = $('france'),
    text = $('note18'),
    status = $('signal18');
  pick();
  let generation = 0,
    paused = false;
  const active = () => (state.plane?.stream ? state.plane : null);
  function open() {
    show();
    const f = active();
    paused = !!f && !tour.paused;
    if (paused) tour.toggle();
    $('session18').hidden = !f;
    $('go18').textContent =
      (f ? 'Relocate' : 'Fly here') + ($('offline18').checked ? ' · cached →' : ' · online →');
    $('beyond18').textContent =
      'Beyond Lacabarède · ' + ($('offline18').checked ? 'cached' : 'online') + ' →';
    if (f) {
      $('stage18').textContent = f.orbitTarget ? 'Return to aircraft' : 'Camera to orbit';
      $('engine18').textContent = state.surveyStats.traversal.engine === 'NASA' ? 'Use Cube' : 'Use NASA';
      $('fallback18').textContent = f.high ? 'Return to DEM' : 'High fallback · 6,100 m';
    }
    panel.showModal();
    panel.scrollTop = 0;
    inventory()
      .then(
        (a) =>
          ($('check18').textContent =
            (a.reduce((s, r) => s + r.size, 0) / 1048576).toFixed(1) +
            ' MiB cached · ' +
            a.length +
            ' entries'),
      )
      .catch(() => ($('check18').textContent = 'Storage unavailable · RAM only'));
  }
  function close() {
    panel.close();
    if (paused && tour.paused) tour.toggle();
    paused = false;
  }
  panel.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  $('franceStart').onclick = $('franceView').onclick = status.onclick = open;
  $('close18').onclick = close;
  const run = (fn) => async () => {
    try {
      text.textContent = '';
      await fn();
    } catch (e) {
      text.textContent = e.message;
    }
  };
  const position = () => {
    const values = ['lat18', 'lon18', 'hdg18', 'agl18'].map((key) => {
      const input = $(key);
      if (!input.value || !input.validity.valid) throw Error('Check coordinates, heading and clearance');
      return input.valueAsNumber;
    });
    const [lat, lon, heading, agl] = values;
    return {lat, lon, heading, agl};
  };
  $('offline18').onchange = () => {
    const offline = $('offline18').checked;
    $('go18').textContent = (active() ? 'Relocate' : 'Fly here') + (offline ? ' · cached →' : ' · online →');
    $('beyond18').textContent = 'Beyond Lacabarède · ' + (offline ? 'cached' : 'online') + ' →';
    $('test18').disabled = offline;
    if (active()) active().stream.connect(!offline);
  };
  $('saver18').onchange = () => {
    const f = active();
    if (f) {
      f.options.saver = $('saver18').checked;
      f.stream.update(f);
    }
  };
  $('store18').onchange = () => {
    const f = active();
    if (f) f.options.store = $('store18').checked;
  };
  async function launch(route) {
    const options = {
      ...position(),
      online: !$('offline18').checked,
      store: $('store18').checked,
      saver: $('saver18').checked,
      manual: $('manual18').checked,
    };
    if (route)
      Object.assign(options, {
        lat: beyond[0][0],
        lon: beyond[0][1],
        heading: 92,
        route: beyond.slice(1),
        manual: false,
      });
    close();
    manual();
    show();
    const ticket = ++generation;
    $('depart').hidden = false;
    $('depart').textContent = 'Preparing Cessna…';
    let stream, f;
    try {
      await aircraft.load();
      if (ticket !== generation) return;
      stream = new Stream(options);
      f = new Journey(options, stream);
    } catch (error) {
      stream?.dispose();
      if (ticket === generation) {
        open();
        throw error;
      }
      return;
    } finally {
      if (ticket === generation) $('depart').hidden = true;
    }
    state.plane = f;
    state.relocate = true;
    setView(state, f, 0);
    if (route) {
      $('dusk').click();
      $('run').checked = true;
      $('duration').value = 24000;
    } else $('day').click();
    document.body.classList.add('flying');
    let last = 0;
    tour.start((s, t) => {
      const dt = t - last;
      last = t;
      const input = f.input || {x: 0, y: 0, throttle: 0};
      if (dt > 2) {
        f.interruptions = (f.interruptions || 0) + 1;
        f.holds += dt;
        f.block = 'Frame interruption';
      } else if (dt > 0) {
        const steps = Math.ceil(dt / 0.09);
        for (let i = 0; i < steps; i++) f.advance(dt / steps, input);
      }
      if (!f.drag) {
        f.look *= Math.exp(-dt * 4.5);
        f.lift *= Math.exp(-dt * 4.5);
      }
      setView(s, f, dt);
    }, Infinity);
  }
  $('go18').onclick = run(() => launch(false));
  $('beyond18').onclick = run(() => launch(true));
  $('legacy18').onclick = () => {
    close();
    $('flyPlane').click();
  };
  $('test18').onclick = run(async () => {
    if ($('offline18').checked) return;
    const {lat, lon} = position();
    const lines = [];
    $('test18').disabled = true;
    for (const k of ['dem', 'rgb', 'map']) {
      if ($('offline18').checked) break;
      const z = k === 'map' ? 15 : 16,
        t = tile(z, ...xy(lat, lon, z).map(Math.floor));
      text.textContent = 'Checking ' + k + '…';
      try {
        const {bytes} = await transfer(source(t, k), k, AbortSignal.timeout(18000));
        let msg;
        if (k === 'dem') {
          const d = heights(bytes);
          msg = Math.round(d.min) + '–' + Math.round(d.max) + ' m · ' + d.missing + ' gaps';
        }
        if (k === 'rgb') {
          const a = await createImageBitmap(new Blob([bytes]));
          const ctx = new OffscreenCanvas(8, 8).getContext('2d');
          ctx.drawImage(a, 0, 0, 8, 8);
          const pixels = ctx.getImageData(0, 0, 8, 8).data.filter((_, i) => i % 4 !== 3);
          msg = Math.min(...pixels) > 250 || Math.max(...pixels) < 5 ? 'Empty image' : a.width + ' px';
          a.close();
        }
        if (k === 'map')
          msg = (new VectorTile(new Pbf(new Uint8Array(bytes))).layers.batiment?.length || 0) + ' footprints';
        lines.push(t.key + ' · ' + msg);
      } catch (e) {
        lines.push(k + ' · ' + e.message);
      }
    }
    text.textContent = lines.join('\n');
    $('test18').disabled = $('offline18').checked;
  });
  $('clear18').onclick = run(async () => {
    await clear();
    $('check18').textContent = 'Cache cleared';
  });
  $('save18').onclick = run(async () => {
    const button = $('save18'),
      output = $('check18');
    button.disabled = true;
    output.textContent = 'Preparing saved tiles…';
    try {
      const data = await exportArea();
      const link = document.createElement('a');
      link.textContent = 'Download again · ' + (data.size / 1048576).toFixed(1) + ' MiB';
      link.style.color = '#abf8df';
      link.download = 'IGN-local.e18';
      const url = (link.href = URL.createObjectURL(data));
      output.replaceChildren(link);
      setTimeout(() => {
        URL.revokeObjectURL(url);
        link.remove();
      }, 60000);
    } catch (e) {
      output.textContent = e.message;
    } finally {
      button.disabled = false;
    }
  });
  $('open18').onclick = () => $('file18').click();
  $('file18').onchange = run(async () => {
    $('check18').textContent = (await importArea($('file18').files[0], validate)) + ' entries loaded';
    active()?.stream.retry();
  });
  const action = (key, fn) =>
    ($(key).onclick = run(() => {
      const f = active();
      if (!f) throw Error('Launch Fly France first');
      fn(f);
      close();
    }));
  action('stage18', (f) => {
    f.orbitTarget = !f.orbitTarget;
  });
  action('engine18', () => $(state.surveyStats.traversal.engine === 'NASA' ? 'Cube' : 'NASA').click());
  action('retry18', (f) => f.stream.retry());
  action('circle18', (f) => {
    f.auto = true;
    f.circle = !f.circle;
  });
  action('home18', (f) => {
    if (f.options.route && f.lon > beyond[5][1] + 0.01) {
      f.route = beyond.slice(0, 6).reverse();
      f.index = 0;
      f.rejoin();
    } else f.direct(f.lat0, f.lon0, 'Departure');
  });
  action('goto18', (f) => {
    const {lat, lon} = position();
    f.direct(lat, lon, 'Waypoint');
  });
  action('heading18', (f) => {
    f.route = [];
    f.rejoin();
    f.target = position().heading * RAD;
  });
  action('fallback18', (f) => {
    f.high = !f.high;
    if (f.high) {
      f.sim.pos.y = 6100;
      f.started = true;
      state.relocate = true;
    }
    f.stream.update(f);
  });
  for (const [btn, secs] of [
    ['short18', 60],
    ['long18', 1200],
  ])
    action(btn, (f) => {
      if (f.orbit || !f.started) throw Error('Return to active flight first');
      if (tour.paused) paused = true;
      measure(f, state, secs, $('trace18').checked);
    });
  $('report18').onclick = run(() => report(active()));
  return {
    stop() {
      generation++;
      active()?.stream.dispose();
      status.hidden = true;
      $('inset').hidden = true;
    },
    hud(f) {
      const s = f.stream,
        m = s.stats,
        p = s.sample(f.lat, f.lon)?.p;
      const phase =
        f.orbit > 0
          ? 'Orbital camera'
          : f.high
            ? 'High fallback'
            : !p
              ? 'DEM hold'
              : m.rendered
                ? (p.origins.rgb === 'Cache' ? 'Cache' : 'IGN') + ' · ' + (p.z === 16 ? 'detail' : 'parent')
                : 'Terrain only';
      status.hidden = false;
      status.classList.toggle('warn', !p || !!f.block);
      status.textContent =
        phase +
        '  ·  ' +
        (m.bytes / 1e6).toFixed(1) +
        ' MB' +
        (f.monitor ? '  ·  ' + (f.countdown ?? '…') + ' s' : f.result ? ' · Results' : '') +
        '  ☰';
      $('flightLabel').textContent =
        f.orbit > 0
          ? 'Camera · plane held'
          : (f.block === 'Loading terrain' && s.lastError ? 'Hold · tap status' : f.block) ||
            (f.circle
              ? 'Circle'
              : !f.auto
                ? 'Manual'
                : f.destination + (f.remaining ? ' · ' + (f.remaining / 1000).toFixed(1) + ' km' : ''));
      $('flyHeight').textContent = Number.isFinite(f.ground) ? Math.round(f.sim.pos.y - f.ground) : '–';
      $('data18').textContent = [
        state.surveyStats.traversal.engine +
          ' · ' +
          phase +
          ' · ' +
          (p?.key || 'No DEM') +
          ' · ' +
          Math.round(f.sim.pos.y) +
          ' m MSL',
        f.lat.toFixed(5) +
          ', ' +
          f.lon.toFixed(5) +
          ' · ' +
          (f.distance / 1000).toFixed(2) +
          ' km · ' +
          f.shifts +
          ' rebases',
        'DEM ' +
          (p?.origins.dem || '—') +
          ' · Photo ' +
          (p?.origins.rgb || '—') +
          ' · BD TOPO ' +
          (s.point(f.lat, f.lon, 15)[0]?.origins.map || '—'),
        $('measure').textContent,
        s.pending.size +
          ' pending · ' +
          m.requests +
          ' calls · ' +
          m.hits +
          ' cache hits · ' +
          Math.round(quantile(m.total, 0.95)) +
          ' ms p95',
        (m.town || 0) + ' buildings · ' + (m.crowns || 0) + ' trees · obstacles partial',
        'Live CPU ≈ ' +
          ((m.cpu || 0) / 1048576).toFixed(1) +
          ' / GPU ≈ ' +
          ((m.gpu || 0) / 1048576).toFixed(1) +
          ' MiB · holds ' +
          f.holds.toFixed(1) +
          ' s',
        s.storageError ? 'Storage denied' : s.lastError || '',
        f.result ? 'Test complete · ' + f.result.meanFPS.toFixed(1) + ' FPS · export below' : '',
      ]
        .filter(Boolean)
        .join('\n');
      if ($('homeDebug').checked) inset(f);
    },
  };
}
