import {limits} from '../aviation/jet.js';
import {direct} from '../aviation/free-flight.js';
import './style.css';
import {beyond, Journey} from './flight.js';
import {pick} from './picker.js';
import {crossing, explorers, itinerary} from './routes.js';
import {label, sources, url} from './world.js';
import {decodeRaster} from './raster.js';
import {xy, tile, RAD, heights} from './grid.js';
import {transfer, validate} from './source.js';
import {Stream, quantile} from './stream.js';
import {clear, inventory, exportArea, importArea} from './storage.js';
import {measure, report} from './bench.js';
import {crossing as arc} from './travel.js';
import {setView} from '../aviation/aircraft.js';
import {VectorTile} from '@mapbox/vector-tile';
import Pbf from 'pbf';
const $ = (id) => document.getElementById(id);
const places = [
  ...crossing,
  [42.55, 3.045, 'Argelès-sur-Mer · shore'],
  [41.6975, 2.848, 'Lloret de Mar · beach'],
  [48.622, -4.578, 'Brittany · Plouguerneau'],
  [41.557, 9.333, 'Corsica · Palombaggia'],
  [4.175, 73.509, 'Maldives · Malé'],
  [-16.49, -151.754, 'Bora Bora · lagoon'],
  [45.885, 6.158, 'Lac d’Annecy · lake'],
  [43.4888, 2.76306, 'Saint-Pons · Jaur'],
  ...explorers,
  beyond[0],
  beyond[8],
  [43.602, 1.44, 'Toulouse'],
  [48.85, 2.35, 'Paris'],
  [45.923, 6.87, 'Chamonix'],
  [45.8326, 6.8652, 'Mont Blanc'],
  [43.45, 4.43, 'Camargue'],
  [48.39, -4.485, 'Brest'],
  [42.4351, 3.16, 'Spanish border'],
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
function inset(f) {
  const canvas = $('inset'),
    s = f.stream;
  canvas.hidden = false;
  const c = canvas.getContext('2d'),
    level = f.level || 14,
    [x, y] = xy(f.lat, f.lon, level),
    size = 34;
  c.fillStyle = '#071e2b';
  c.fillRect(0, 0, 200, 165);
  for (const p of s.pages.values())
    if (p.z === level) {
      c.fillStyle = p.texture ? '#327e70' : p.dem ? '#485d64' : '#955f35';
      c.fillRect(100 + size * (p.x - x), 82 + size * (p.y - y), size - 1, size - 1);
    }
  c.strokeStyle = '#ffcb83';
  c.beginPath();
  c.moveTo(100, 82);
  const k = (size * s.lead) / (611 * 2 ** (16 - level) * Math.cos(f.lat * RAD));
  c.lineTo(100 + k * Math.sin(f.heading), 82 - k * Math.cos(f.heading));
  c.stroke();
  c.fillStyle = 'white';
  c.beginPath();
  c.arc(100, 82, 4, 0, 7);
  c.fill();
  c.font = '11px monospace';
  c.fillText('N ↑  ' + f.lat.toFixed(4) + '  ' + f.lon.toFixed(4), 8, 15);
  c.fillText('Zoom  ' + f.level + '  /  ' + s.pending.size + ' pending', 8, 156);
}
export function france(state, tour, aircraft, manual, show) {
  const panel = $('france'),
    text = $('note18'),
    status = $('signal18');
  pick(places);
  if (aircraft.helicopter) {
    $('air20').add(new Option('Helicopter', 'helicopter'));
    $('travelHelicopter').hidden = false;
  }
  const fixedWingHelp = $('flightNote').textContent;
  $('air20').onchange = () => {
    $('flightNote').textContent = $('air20').value === 'helicopter'
      ? 'Helicopter · Push the stick to fly, left or right to turn. Hold + to climb or − to descend. Release in Manual to hover. Tap Manual to resume Auto.'
      : fixedWingHelp;
    $('speed20').disabled = $('adapt20').disabled = $('air20').value !== 'jet';
  };
  const jetSpeed = () => Number($('speed20').value) / 3.6;
  const adaptive = () => $('adapt20').value === 'auto';
  let generation = 0,
    paused = false;
  const active = () => (state.plane?.stream ? state.plane : null);
  function open() {
    show();
    const f = active();
    paused = !!f && !tour.paused;
    if (paused) tour.toggle();
    $('session18').hidden = !f;
    $('test20').hidden = !f?.jet;
    $('go18').textContent =
      (f ? 'Relocate' : 'Fly here') + ($('offline18').checked ? ' · cached →' : ' · online →');
    $('beyond18').textContent =
      'Beyond Lacabarède · ' + ($('offline18').checked ? 'cached' : 'online') + ' →';
    if (f) {
      $('jetCommands').hidden = !f.jet;
      $('cruise21').textContent = f.cruise ? 'Descend to terrain' : 'Jump to 16 km';
      $('cruise21').disabled = !!(f.orbit || f.orbitTarget);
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
  $('franceStart').onclick = status.onclick = open;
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
    if (active()) {
      active().stream.connect(!offline);
      active().stream.update(active());
    }
  };
  $('osm20').onchange = () => {
    const f = active();
    if (f) {
      f.options.overlays = $('osm20').checked;
      f.stream.update(f);
    }
  };
  $('far21').onchange = () => {
    const f = active();
    if (f) {
      f.options.horizon = $('far21').checked;
      f.stream.update(f);
    }
  };
  $('saver18').onchange = () => {
    $('far21').disabled = $('saver18').checked;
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
  async function launch(route, preview = false) {
    const options = {
      ...position(),
      jet: $('air20').value === 'jet',
      helicopter: $('air20').value === 'helicopter',
      jetSpeed: jetSpeed(),
      adapt: adaptive(),
      overlays: $('osm20').checked,
      online: !$('offline18').checked,
      store: $('store18').checked,
      horizon: $('far21').checked,
      saver: $('saver18').checked,
    };
    const zone = route?.name ? route : null;
    if (zone) Object.assign(options, zone);
    else if (route === 'border' || route === 'full')
      Object.assign(options, itinerary(route === 'border' ? 3 : 0));
    else if (route)
      Object.assign(options, {
        lat: beyond[0][0],
        lon: beyond[0][1],
        heading: 92,
        route: beyond.slice(1),
      });
    options.manual = $('manual18').checked;
    close();
    manual();
    show();
    const ticket = ++generation;
    $('depart').hidden = false;
    $('depart').textContent = zone
      ? 'To ' + zone.name + '…'
      : options.jet
        ? 'Preparing F-14…'
        : options.helicopter ? 'Preparing helicopter…' : 'Preparing Cessna…';
    let stream, f;
    try {
      if (!options.helicopter) await aircraft.load(options.jet);
      if (ticket !== generation) return;
      stream = new Stream(options);
      f = new Journey(options, stream, options.helicopter ? aircraft.helicopter : null);
      f.freeFlight = !f.hover && $('handlingMode').value === 'free';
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
    const from = zone && {
      up: state.up.clone(),
      east: state.east.clone(),
      north: state.north.clone(),
      km: state.km,
      tilt: state.tilt,
      roll: state.roll,
    };
    if (preview) {
      f.high = true;
      f.begin(null);
      f.stream.update(f);
    }
    state.plane = f;
    state.relocate = true;
    setView(state, f, 0);
    const trip = zone && arc(from, state);
    if (zone) {
      f.orbit = 1;
      f.apex = trip.apex;
    }
    // Departure defaults must not override a weather file opened on the globe.
    if (!state.sky?.replaying && route === true) {
      $('dusk').click();
      $('run').checked = true;
      $('duration').value = 24000;
    } else if (!state.sky?.replaying && Number.isFinite(zone?.hour)) {
      $('hour').value = zone.hour;
      $('hour').dispatchEvent(new Event('input'));
    } else if (!state.sky?.replaying) $('day').click();
    document.body.classList.add('flying');
    let last = 0;
    tour.start((s, t) => {
      const dt = t - last;
      last = t;
      if (trip && t < trip.seconds) {
        trip.pose(s, t);
        return;
      }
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
  $('full19').onclick = run(() => launch('full'));
  $('border19').onclick = run(() => launch('border'));
  $('go18').onclick = run(() => launch(false));
  $('jetPreview').onclick = async () => {
    const button = $('jetPreview'), note = $('previewNote');
    button.disabled = true;
    try {
      $('offline18').checked = true;
      $('offline18').onchange();
      $('air20').value = 'jet';
      $('air20').onchange();
      $('speed20').value = '1800';
      $('adapt20').value = 'full';
      $('manual18').checked = false;
      await launch(false, true);
    } catch (error) {
      note.textContent = text.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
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
      const z = k === 'map' ? 15 : 14,
        t = tile(z, ...xy(lat, lon, z).map(Math.floor));
      const kind = sources(t, k)[0];
      if (!kind) continue;
      text.textContent = 'Checking ' + label[kind] + ' · ' + k + '…';
      try {
        const {bytes} = await transfer(url(t, kind), kind, AbortSignal.timeout(18000));
        let msg;
        if (k === 'dem') {
          const d = kind === 'dem' ? heights(bytes) : await decodeRaster(t, kind, bytes);
          msg = Math.round(d.min) + '–' + Math.round(d.max) + ' m · ' + d.missing + ' gaps';
        }
        if (k === 'rgb') {
          const {image} = await decodeRaster(t, kind, bytes);
          msg = image.width + ' px';
          image.close();
        }
        if (k === 'map')
          msg = (new VectorTile(new Pbf(new Uint8Array(bytes))).layers.batiment?.length || 0) + ' footprints';
        lines.push(label[kind] + ' · ' + t.key + ' · ' + msg);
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
      link.download = data.name;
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
      if (!f) throw Error('Launch Fly World first');
      fn(f);
      close();
    }));
  action('apply20', (f) => {
    if (!f.jet || $('air20').value !== 'jet') throw Error('Choose F-14 or relocate to change aircraft');
    f.aim = jetSpeed();
    if (direct(f)) {
      const min = f.contactEnabled ? limits.approach : limits.min;
      f.lever = (f.aim - min) / (limits.max - min);
    }
    f.options.adapt = adaptive();
    f.stream.update(f);
  });
  action('test20', (f) => {
    if (!f.started || f.orbit || f.monitor) throw Error('Resume a flight without an active timer first');
    if (tour.paused) paused = true;
    measure(f, state, 60, $('trace18').checked);
  });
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
    if (!f.options.crossing && f.options.route && f.lon > beyond[5][1] + 0.01) {
      f.route = beyond.slice(0, 6).reverse();
      f.index = 0;
      f.rejoin();
    } else f.direct(f.lat0, f.lon0, 'Departure');
  });
  action('goto18', (f) => {
    const {lat, lon} = position();
    f.direct(lat, lon, places[$('place18').value]?.[2] || 'Waypoint');
  });
  action('heading18', (f) => {
    f.route = [];
    f.rejoin();
    f.target = position().heading * RAD;
  });
  action('cruise21', (f) => {
    f.toggleCruise();
    state.relocate = true;
  });
  action('fallback18', (f) => {
    f.cruise = false;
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
      if (f.monitor) throw Error('A test is already running');
      if (f.orbit || !f.started) throw Error('Return to active flight first');
      if (tour.paused) paused = true;
      measure(f, state, secs, $('trace18').checked);
    });
  $('report18').onclick = run(() => report(active()));
  return {
    travel: (zone) => run(() => launch(zone))(),
    stop() {
      generation++;
      active()?.stream.dispose();
      status.hidden = true;
      $('eox19').hidden = true;
      $('jet20').hidden = true;
      $('world20').hidden = true;
      $('inset').hidden = true;
    },
    hud(f) {
      const s = f.stream,
        m = s.stats,
        p = s.sample(f.lat, f.lon)?.p;
      const phase =
        f.orbit > 0
          ? 'Orbital camera'
          : f.cruise && f.auto
            ? 'Cruise · 16 km'
            : f.high
              ? 'High fallback'
              : !p
                ? 'DEM hold'
                : m.rendered
                  ? p.origins.rgb + ' · ' + (p.z === 16 ? 'detail' : 'regional')
                  : m.backdrop
                    ? m.backdrop + ' · regional'
                    : 'Loading imagery';
      status.hidden = false;
      $('world20').hidden = !m.osm || f.orbit > 0 || !$('attribution').hidden;
      $('jet20').hidden = !f.jet || f.orbit > 0;
      if (f.jet) {
        $('target20').textContent = direct(f) && f.lever != null
          ? 'PWR ' + Math.round(100 * f.lever) + '%' : 'SET ' + Math.round(f.aim * 3.6);
        $('burn20').textContent = f.sim.burn > 0.45 ? 'AFTERBURNER' : s.regional ? 'REGIONAL' : 'CRUISE';
        $('burn20').classList.toggle('hot', f.sim.burn > 0.45);
      }
      $('eox19').hidden = !m.eox || f.orbit > 0;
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
              : !f.auto && f.hover
                ? 'Helicopter · ± lift'
                : !f.auto
                ? f.contactEnabled
                  ? 'Manual · Contact'
                  : direct(f) ? 'Free Flight' : 'Manual · Assist'
                : f.destination + (f.remaining ? ' · ' + (f.remaining / 1000).toFixed(1) + ' km' : ''));
      $('flyHeight').textContent = Number.isFinite(f.ground) ? Math.round(f.sim.pos.y - f.ground) : '–';
      $('data18').textContent = [
        f.jet
          ? 'F-14 · ' +
            Math.round(f.sim.speed * 3.6) +
            ' km/h · ' +
            (s.regional ? 'Regional' : f.options.adapt ? 'Auto detail' : 'Keep detail')
          : f.hover ? 'Helicopter' : 'Cessna',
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
        m.shelves ? 'Coast · ' + m.shelves + ' tiles · ' +
          (m.shelfSamples ? m.shelfSamples + ' colour samples' : 'elevation only') +
          ($('worldBed').checked ? ' · seabed view' : '') : '',
        $('measure').textContent,
        s.pending.size +
          ' pending · ' +
          m.requests +
          ' calls · ' +
          m.hits +
          ' cache hits · ' +
          Math.round(quantile(m.total, 0.95)) +
          ' ms p95',
        (f.options.horizon && !f.options.saver
          ? 'Outer terrain · ' + (m.outer || 0) + '/18 tiles'
          : 'Local terrain') + ($('depth21').checked ? ' · Terrain-aware clouds' : ' · Legacy clouds'),
        (m.town || 0) + ' buildings · ' + (m.crowns || 0) + ' trees · obstacles partial',
        'Live CPU ≈ ' +
          ((m.cpu || 0) / 1048576).toFixed(1) +
          ' / GPU ≈ ' +
          ((m.gpu || 0) / 1048576).toFixed(1) +
          ' MiB · holds ' +
          f.holds.toFixed(1) +
          ' s',
        s.storageError ? 'Storage denied' : s.lastError || '',
        f.result
          ? f.result.meanKmh.toFixed(0) +
            ' km/h · ' +
            f.result.meanFPS.toFixed(1) +
            ' FPS · ' +
            f.result.holdSeconds.toFixed(1) +
            ' s held · ' +
            f.result.imageryPct.toFixed(0) +
            '% imagery · ' +
            f.result.detailPct.toFixed(0) +
            '% fine'
          : '',
      ]
        .filter(Boolean)
        .join('\n');
      if ($('homeDebug').checked) inset(f);
    },
  };
}
