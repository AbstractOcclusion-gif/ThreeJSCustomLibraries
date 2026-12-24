import {yearTour} from './flight/year.js';
import {SITE_LAT, SITE_LON} from './weather/atlantic.js';
import {marinePose} from './flight/mediterranean.js';
import {archiveButtons, orbitFrame, showAlmanac} from './almanac.js';
import {bindFullscreen} from '../demo-flyby/fullscreen.js';
import {pilotHome} from './inland/pilot.js';
import {here} from './inland/tour.js';
import {travelPanel} from './france/travel.js';
import {excursion} from './flight/regions.js';
import {vermeille, duration, inspection, border, borderDuration} from './flight/vermeille.js';
import {stormPanel} from './storm/panel.js';
import {descentPhase} from './weather/profile.js';
import {
  vistas,
  cloudCrossing,
  flybyPass,
  visitOpening,
  VISIT,
  cloudRun,
  orbitToBank,
  alongShadows,
  alongSun,
  positionView,
} from './flight/atlantic.js';
import {cities, nearby} from './terrain/cities.js';
import {MathUtils} from 'three';
import {createTouchControls} from '../kit/touch-controls.js';
import {DAY_FIELDS} from '../../src/weather/three/settings.js';
import {direction, HOME, ORBIT, MIN_KM, MAX_KM, RADIUS, eastAt, northAt, projectHome} from './navigation.js';
import {atSite, pilot, track, SKIM, LENGTH, zone} from './flight/track.js';
import {skyAt} from './sky.js';

const $ = (id) => document.getElementById(id);
const DAY = 86400000,
  HOUR = DAY / 24,
  epoch = Date.UTC(2020, 5, 21, 9);
const ratio = Math.log(MAX_KM / SKIM);
const limit = (km) => MathUtils.clamp(km, SKIM, MAX_KM);
const coord = (deg, letters) => Math.abs(deg).toFixed(2) + '°' + letters[Number(deg < 0)];
export function controls(canvas, state, budget, signal, survey, aircraft) {
  const guide = pilot(state),
    tour = cloudRun(state);
  state.decks = [1, 1, 1];
  let transfer = false;
  const keys = new Set(),
    pointers = new Map();
  let endAtlantic = 0;
  let marineAdvance = 0, lastMarineTime = 0;
  let utc = epoch,
    panel = '',
    tracking = '',
    nextHUD = 0;
  const touch = createTouchControls({
    force: true,
    deadZone: 0.11,
    buttons: [
      {id: 'descend', label: '−', code: 'Minus'},
      {id: 'ascend', label: '+', code: 'Equal'},
    ],
    onPress: (k) => keys.add(k),
    onRelease: (k) => keys.delete(k),
  });
  const on = (target, type, fn) => target.addEventListener(type, fn, {signal});
  const press = (id, fn) => ($(id).onclick = fn);
  const panes = [
    ['departures', 'flyPane', 'FLIGHT DECK'],
    ['views', 'viewPane', 'EXPLORE EARTH'],
    ['labBtn', 'labPane', 'EXPERIMENTS'],
    ['weatherBtn', 'weatherPane', 'WEATHER · UTC'],
    ['clock', 'timePane', 'UTC CLOCK'],
    ['travel', 'travelPane', 'FAST TRAVEL'],
    ['settings', 'setupPane', 'SETTINGS'],
  ];
  function show(id = '') {
    if (id && state.year) $('yearExit').click();
    panel = id === panel ? '' : id;
    $('panel').hidden = !panel;
    $('panel').scrollTop = 0;
    $('flights').setAttribute('aria-expanded', String(Boolean(panel)));
    if (panel === 'travelPane') travel.refresh();
    for (const [button, pane, name] of panes) {
      $(button).classList.toggle('active', panel === pane);
      $(button).setAttribute('aria-pressed', String(panel === pane));
      $(pane).hidden = panel !== pane;
      if (panel === pane) $('name').textContent = name;
    }
  }
  for (const [id, pane] of panes) press(id, () => show(pane));
  press('flights', () => show('flyPane'));
  for (const button of document.querySelectorAll('[data-route]'))
    button.onclick = () => $(button.dataset.route).click();
  // Close the sheet before the local HUD takes over Android touch input.
  for (const id of ['coastStart', 'harbourStart', 'weatherLabOpen'])
    on($(id), 'click', () => show());
  press('close', () => show());
  press('clean', () => {
    show();
    document.body.classList.add('clean');
  });
  if (!document.fullscreenEnabled) $('full').hidden = true;
  const glyph = $('full').querySelector('path'), expand = glyph.getAttribute('d');
  bindFullscreen($('full'), () => {
    glyph.setAttribute('d', document.fullscreenElement ? 'M3 9h6V3m6 0v6h6M3 15h6v6m6 0v-6h6' : expand);
    window.dispatchEvent(new Event('resize'));
  },
    message => { $('full').title = message; }, signal);
  let home, beforeYear;
  function endYear() {
    if (!state.year) return;
    annual.stop();
    utc = beforeYear.utc;
    $('clouds').checked = beforeYear.clouds;
    $('run').checked = beforeYear.running;
    selectFlow(beforeYear.flow,beforeYear.zones);
    $('freeze22').checked = beforeYear.frozen;
    state.restartClouds = true;
    nextHUD = 0;
  }
  const annual = yearTour(state, () => {
    manual();
    beforeYear = {utc, clouds:$('clouds').checked, flow:state.flow, zones:state.zones,
      running:$('run').checked, frozen:$('freeze22').checked,
      up:state.up.clone(), east:state.east.clone(), north:state.north.clone(),
      km:state.km, tilt:state.tilt, roll:state.roll};
    show();
    cycle.reset();
    dawnEnd = 0;
    selectFlow(-1);
    state.cancelWeatherRead?.();
    $('clouds').checked = true;
    $('storm').checked = $('freeze22').checked = $('run').checked = false;
    state.restartClouds = true;
  }, () => {
    endYear();
    const saved=beforeYear;
    for (const key of ['up','east','north']) state[key].copy(saved[key]);
    for (const key of ['km','tilt','roll']) state[key]=saved[key];
  });
  function manual(keepPass = false) {
    endYear();
    home?.cancel();
    guide.cancel();
    tour.stop();
    if (state.atlanticView) {
      state.atlanticView = null;
      state.restartClouds = true;
      endAtlantic = 0;
    }
    if (state.marine57) { state.marine57 = null; state.restartClouds = true; $('freeze22').checked = false; }
    if (keepPass !== true) state.flybyPass = false;
    state.formationCover = null;
    state.roll = 0;
    transfer = false;
    document.body.classList.remove('guiding');
    state.goal = null;
    tracking = '';
  }
  function dive() {
    show();
    if (tour.active) {
      tour.toggle();
      return;
    }
    if (here(state)) return home.vertical(-1);
    state.roll = 0;
    tracking = '';
    if (transfer) {
      manual();
      return;
    }
    if (!guide.active && zone(state) < 1) {
      transfer = true;
      state.fly(ORBIT);
      return;
    }
    guide.begin(1);
  }
  for (const [id, time] of [
    ['deck', 23.8],
    ['surf', LENGTH],
  ]) {
    press(id, () => {
      manual();
      show();
      track(state, time);
    });
  }
  const flowButtons = [...$('flows').querySelectorAll('button:not(#zones)')];
  const layerButtons = [...$('layers').children];
  function toggle(button, enabled) {
    button.classList.toggle('active', enabled);
    button.setAttribute('aria-pressed', String(enabled));
  }
  function selectFlow(level, zones = false) {
    state.flow = level;
    state.zones = zones;
    state.flowStart = performance.now();
    toggle($('zones'), zones);
    flowButtons.forEach((b, i) => toggle(b, i - 1 === level));
  }
  flowButtons.forEach((b, i) => press(b.id, () => selectFlow(i - 1, state.zones)));
  press('zones', () => selectFlow(state.flow, !state.zones));
  function layer(i, on) {
    state.decks[i] = Number(on);
    toggle(layerButtons[i], on);
  }
  layerButtons.forEach((b, i) =>
    press(b.id, () => {
      if (!$('clouds').checked) state.decks.fill(0);
      $('clouds').checked = true;
      layer(i, !state.decks[i]);
      if (!state.decks[0]) $('storm').checked = false;
      layerButtons.forEach((el, k) => toggle(el, Boolean(state.decks[k])));
    }),
  );
  const cycle = stormPanel(state, tour, {
    manual,
    show,
    june,
    atHour: (hour) => hold(epoch + (hour - 9) * HOUR),
  });
  function june(level = -1, zones = false) {
    cycle.reset();
    selectFlow(level, zones);
    layerButtons.forEach((b, i) => layer(i, true));
    $('clouds').checked = true;
    $('storm').checked = false;
    hold(epoch);
  }
  selectFlow(-1);
  layerButtons.forEach((b, i) => layer(i, true));
  for (const [id, view] of Object.entries(vistas))
    press(id, () => {
      manual();
      show();
      june();
      positionView(state, view);
      hold(epoch + (view[5] - 9) * HOUR);
      $('clouds').checked = id !== 'peaks8';
    });
  function coastLight() {
    manual();
    show();
    june();
    hold(epoch - 3 * HOUR);
    $('clouds').checked = false;
  }
  press('borderRun', () => {
    coastLight();
    tour.start(border, borderDuration);
  });
  function destinations() {
    const list = $('destinations');
    list.replaceChildren();
    survey.destinations.forEach((m, index) => {
      const trip = excursion(m.name);
      const button = document.createElement('button');
      button.textContent = 'Visit · ' + m.name;
      button.onclick = () => {
        if (m.inland || m.horizon) {
          home.restoreWeather();
          manual();
          show();
        } else coastLight();
        survey.focus(index);
        if (trip) {
          positionView(state, trip.view);
          if (!m.inland && !m.horizon) hold(epoch + trip.hours * HOUR);
        } else if (m.name === 'Cape Town') positionView(state, [-33.934, 18.384, 2.2, 14, 30]);
        else if (m.name.startsWith('Côte Vermeille')) atSite(state, ...inspection);
        else {
          const [w, s, e, n] = m.wgs84;
          positionView(state, [(s + n) / 2, (w + e) / 2, Math.max(3, m.rect[2] * 0.00032), 18, 0]);
          hold(epoch + (3 - (w + e) / 30) * HOUR);
        }
      };
      list.append(button);
      if (trip) {
        const orbit = document.createElement('button');
        orbit.textContent = trip.title + ' · ' + trip.seconds + ' s';
        orbit.onclick = () => {
          if (m.inland || m.horizon) {
            home.restoreWeather();
            manual();
            show();
          } else coastLight();
          survey.focus(index);
          if (!m.inland && !m.horizon) hold(epoch + trip.hours * HOUR);
          tour.start(trip.sample, trip.seconds);
        };
        list.append(orbit);
      }
    });
  }
  survey.onList = destinations;
  destinations();
  $('mount').append($('importZip'), $('restorePacks'));
  press('coastalRun', () => {
    coastLight();
    tour.start(vermeille, duration);
  });
  for (const [id, pose] of Object.entries({
    banyuls: inspection,
    portbou: [7170, 11450, 0.6, 0.98, 4.59],
    creus: [20350, 24500, 2.25, 0.78, 5.25],
    cadaques: [17100, 27130, 2.14, 0.68, 5.51],
    cerbere: [7240, 8280, 0.31, 1.14, 4.46],
    capBear: [4850, 1920, 0.245, 1.11, 4.94],
  }))
    press(id, () => {
      coastLight();
      atSite(state, ...pose);
    });
  press('shadeRun', () => {
    manual();
    show();
    june();
    hold(epoch + (vistas.shoreLight[5] - 9) * HOUR);
    $('puffs').checked = true;
    tour.start(alongShadows);
  });
  press('sunRun', () => {
    manual();
    show();
    june();
    hold(epoch + (vistas.morningLight[5] - 9) * HOUR);
    $('puffs').checked = true;
    tour.start(alongSun);
  });
  function crossing(seconds) {
    $('replay22').click();
    hold(epoch + (vistas.sunEdge[5] - 9) * HOUR);
    state.replayOffset = seconds;
    tour.start((s, t) => cloudCrossing(s, seconds + t), 36 - seconds);
    $('freeze22').checked = seconds > 0;
  }
  function nativePass(seconds) {
    $('replay22').click();
    hold(epoch + (vistas.sunEdge[5] - 9) * HOUR);
    state.replayOffset = seconds;
    tour.start((s, t) => flybyPass(s, seconds + t), 36 - seconds);
    $('freeze22').checked = seconds > 0;
  }
  $('formation').onchange = () => state.formations.choose($('formation').value, state.up);
  function visit(seconds) {
    $('replay22').click();
    hold(epoch + (vistas.puffTop[5] - 9) * HOUR);
    positionView(state, vistas.puffTop);
    const {formations} = state;
    formations.choose($('formation').value, state.up);
    const opening = formations.opening(state.up);
    const path = visitOpening(opening, formations.wind(opening));
    state.formationCover = VISIT.cover;
    state.replayOffset = seconds;
    tour.start((s, t) => path(s, seconds + t), VISIT.seconds - seconds);
    $('freeze22').checked = seconds > 0;
  }
  for (const id of ['trace57', 'cells57', 'beams57']) {
    $(id).onchange = () => {
      state[id] = $(id).checked;
      if (state.marine57) state.restartClouds = true;
      state.cloudReplay = (state.cloudReplay || 0) + 1;
    };
  }
  state.smoothOrbit = $('smoothOrbit').checked;
  $('smoothOrbit').onchange = () => { state.smoothOrbit = $('smoothOrbit').checked; };
  state.atlanticEnabled = $('atlanticEnabled').checked;
  $('atlanticEnabled').onchange = () => {
    state.atlanticEnabled = $('atlanticEnabled').checked;
    state.restartClouds = true;
  };
  const views = {
    atlEarth: [42.5256, 3.0848, ORBIT, 0, 0],
    atlOrbit: [56, -26, 3500, 0, 0],
    atlMid: [SITE_LAT, SITE_LON, 6.6, 68, 110],
    atlSea: [SITE_LAT, SITE_LON, .35, 104, 110],
  };
  function atlanticView(id, play = false) {
    const keep = state.atlanticView && !play && utc >= epoch && utc <= epoch + 6*HOUR;
    const running = keep && $('run').checked, stop = endAtlantic;
    manual();
    show();
    selectFlow(-1);
    if (!keep) calendarDate(epoch, true);
    for (const name of ['puffs','banks','beams','shadows']) $(name).checked = true;
    $('cloud22').value = 'hybrid';
    $('fastWind').checked = $('freeze22').checked = false;
    state.sky.tweaks.manual = false;
    state.sky.tweaks.realBase = true;
    state.replayOffset = 0;
    state.restartClouds = true;
    state.atlanticView = id;
    positionView(state, views[id]);
    if (play) $('duration').value = 180;
    endAtlantic = play ? epoch + 6*HOUR : keep ? stop : 0;
    $('run').checked = play || running;
  }
  for (const id of Object.keys(views)) press(id, () => atlanticView(id));
  press('atlPlay', () => atlanticView(state.atlanticView || 'atlEarth', true));
  press('atlPause', () => {
    if (!state.atlanticView || utc >= epoch + 6*HOUR) return atlanticView(state.atlanticView || 'atlEarth', true);
    $('run').checked = !$('run').checked;
    if ($('run').checked) endAtlantic = epoch + 6*HOUR;
    show();
  });
  function marineFlight(start, still, sunset = false, fixed = false) {
    manual();
    show();
    selectFlow(-1);
    calendarDate(Date.UTC(2024, 0, 11, sunset ? 16 : 15), true);
    for (const id of ['trace57','cells57','beams57']) state[id] = $(id).checked = true;
    for (const id of ['puffs','banks','beams','shadows']) $(id).checked = true;
    $('cloud22').value = 'hybrid';
    $('fastWind').checked = false;
    $('freeze22').checked = still;
    state.sky.tweaks.manual = false;
    state.sky.tweaks.realBase = true;
    state.replayOffset = 0;
    state.restartClouds = true;
    const anchor = direction(43,5.25);
    // Keep an explicit UTC advance after pausing or resuming this route.
    // The normal and still flights start with their exact E57.1 phases.
    marineAdvance = lastMarineTime = 0;
    tour.start((camera, elapsed) => {
      const t = start + elapsed;
      // If the tour moved too, count each elapsed second only once.
      if ($('run').checked && !fixed) marineAdvance -= elapsed - lastMarineTime;
      lastMarineTime = elapsed;
      camera.marine57 = t >= 72 ? null : {anchor, seconds: (fixed ? 0 : t) + marineAdvance};
      positionView(camera, sunset ? [43,5.25,85,66,235+elapsed*.45] : marinePose(t));
    }, 72-start);
  }
  press('dive57', () => marineFlight(0, false));
  press('time57', () => {
    marineFlight(0, false);
    state.cloudMeter.startRoute();
  });
  press('still57', () => marineFlight(0, false, false, true));
  press('orbit57', () => marineFlight(0, true));
  press('rim57', () => marineFlight(30, true));
  press('inside57', () => marineFlight(34, true));
  press('gap57', () => marineFlight(54, true));
  press('sea57', () => marineFlight(46, true));
  press('rays57', () => marineFlight(0, true, true));
  press('resume57', () => { $('freeze22').checked = false; show(); });
  press('visit26', () => visit(0));
  press('above26', () => visit(9));
  press('inside26', () => visit(34));
  press('back26', () => visit(58));
  press('native24', () => nativePass(0));
  press('rim24', () => nativePass(6));
  press('cross23', () => crossing(0));
  press('edge23', () => crossing(5));
  press('core23', () => crossing(18));
  press('exit23', () => crossing(30));
  press('orbit22', () => {
    $('replay22').click();
    hold(epoch + (vistas.morningLight[5] - 9) * HOUR);
    tour.start(orbitToBank, 60);
  });
  press('replay22', () => {
    $('freeze22').checked = false;
    $('fastWind').checked = false;
    $('banks').checked = true;
    $('cloudRun').click();
  });
  press('cloudRun', () => {
    manual();
    show();
    june();
    $('puffs').checked = true;
    state.replayOffset = 0;
    state.restartClouds = true;
    tour.start();
  });
  press('juneDive', () => {
    reset(HOME, ORBIT);
    june();
    $('run').checked = true;
    guide.begin(1);
  });
  press('ice', () => {
    manual();
    show();
    june();
    track(state, 16.56);
    state.tilt = 0.71;
  });
  for (const [id, lat, lon, height, level] of [
    ['atlantic', 58, -24.5, 3000, 0],
    ['coastalFlow', 42.59, 3.8, 148, 4],
    ['winter', -52, 75, 4400, 3],
    ['seam', 44.96, 3.08, 1640, 1],
  ])
    press(id, () => {
      reset(direction(lat, lon), height);
      june(level, id === 'seam');
    });
  press('marker', dive);
  $('storm').onchange = () => {
    if (state.cellTime != null) {
      manual();
      cycle.reset();
    }
    if ($('storm').checked) {
      $('clouds').checked = true;
      layer(0, true);
    }
  };
  for (const [id, seconds] of [
    ['cyclone', 8.4],
    ['check13', 16.83],
    ['crown', 19.6],
    ['core', 24],
    ['rainBay', 33.7],
  ]) {
    press(id, () => {
      manual();
      show();
      june();
      $('storm').checked = true;
      track(state, seconds);
      if (id === 'check13') state.km = 13;
    });
  }
  press('dive', dive);
  press('orbit', () => {
    show();
    if (here(state)) return home.vertical(1);
    if (tour.active) manual();
    tracking = '';
    transfer = false;
    if (guide.active || (zone(state) === 1 && state.km < ORBIT)) guide.begin(-1);
    else {
      manual();
      state.fly(ORBIT);
    }
  });
  function reset(up, km) {
    manual();
    show();
    state.up.copy(up);
    state.east.copy(eastAt(up));
    state.north.copy(northAt(up));
    state.tilt = 0;
    state.km = km;
  }
  press('pattern', () => {
    reset(HOME, 16);
    hold(epoch);
    $('clouds').checked = true;
  });
  const dawnStart = Date.UTC(2020, 5, 21, 5);
  let dawnEnd = 0;
  function localView(args) {
    manual();
    show();
    atSite(state, ...args);
  }
  const ridge = [-2600, 3560, 0.42, 1.3, 0.095];
  for (const [id, args] of Object.entries({
    basin: [-3010, 1800, 0.365, 1.28, 2.56],
    valleys: ridge,
    overlook: [-325, -625, 0.32, 1.3, 2.63],
  }))
    press(id, () => localView(args));
  for (const [id, args] of Object.entries({
    river: [-3320, -2060, 0.097, 1.0, 2.5],
    viaduct: [-1086, 1915, 0.152, 1.26, 0.68],
    power: [-3110, 3507, 0.39, 1.21, -0.19],
    stream: [-1555, -237, 0.054, 1.12, 1.33],
    roads: [-1280, 1285, 0.36, 0.83, 2.5],
    breakers: [2280, 1230, 0.048, 0.96, -0.83],
  })) {
    press(id, () => {
      localView(args);
      hold(epoch + HOUR);
      $('clouds').checked = false;
      if (id === 'breakers') document.querySelector('[data-mode="rough"]').click();
    });
  }
  for (const c of cities)
    press(c.key, () => {
      reset(c.up, c.key === 'sfo' ? 3.06 : 2.2);
      hold(midnight() + c.hour * HOUR);
      $('clouds').checked = false;
    });
  press('dawnMist', () => {
    $('storm').checked = false;
    $('clouds').checked = true;
    localView(ridge);
    hold(dawnStart + HOUR);
    $('fogPaths').lastElementChild.click();
    $('fogModes').children[1].click();
    $('localWeather').click();
    $('humidity').value = 94;
    $('humidity').dispatchEvent(new Event('input'));
  });
  press('watchDawn', () => {
    localView(ridge);
    hold(dawnStart);
    dawnEnd = dawnStart + 4 * HOUR;
  });
  press('home', () => reset(HOME, ORBIT));
  press('bay', () => reset(HOME, MIN_KM));
  press('down', () => {
    manual();
    state.tilt = 0;
    show();
  });
  press('rim', () => {
    manual();
    state.tilt = Math.asin(RADIUS / (RADIUS + state.km));
    show();
  });
  for (const name of ['sun', 'moon'])
    press(name, () => {
      const body = skyAt(utc, state.up, state.km)[name];
      reset(eastAt(body), 650);
      tracking = name;
    });
  function zoom(logChange) {
    manual();
    state.km = limit(state.km * Math.exp(logChange));
  }
  $('range').oninput = (e) => {
    manual();
    state.km = SKIM * Math.exp(ratio * e.target.valueAsNumber);
  };
  on(canvas, 'wheel', (e) => {
    e.preventDefault();
    if (state.plane || state.year) return;
    zoom(MathUtils.clamp(e.deltaY * 0.0018, -1, 1));
  });
  on(canvas, 'pointerdown', (e) => {
    if (document.body.classList.contains('clean')) {
      document.body.classList.remove('clean');
      return;
    }
    if (panel) {
      show();
      return;
    }
    if (state.plane) state.plane.drag = true;
    else if (state.year) annual.down(e);
    else manual(true);
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
  });
  on(canvas, 'pointermove', (e) => {
    const old = pointers.get(e.pointerId);
    if (!old) return;
    if (state.year) {
      if (pointers.size===1) annual.drag(e.clientX-old.clientX,e.clientY-old.clientY,e);
    }
    else if (state.plane) home.deck.drag(e.clientX - old.clientX, e.clientY - old.clientY);
    else if (pointers.size === 2) {
      const other = [...pointers.values()].find((p) => p.pointerId !== e.pointerId);
      const distance = (p) => Math.max(3, Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY));
      zoom(Math.log(distance(old) / distance(e)) * 1.6);
    } else {
      const dx = e.clientX - old.clientX,
        dy = e.clientY - old.clientY;
      if (state.tilt === 0) {
        const scale = Math.min(0.006, (1.4 * state.km) / RADIUS / Math.min(innerHeight, innerWidth));
        state.move(-dx * scale, dy * scale);
      } else {
        state.east.applyAxisAngle(state.up, dx * 0.005);
        state.north.crossVectors(state.up, state.east);
        state.tilt = MathUtils.clamp(state.tilt + dy * 0.005, 0, Math.PI);
      }
    }
    pointers.set(e.pointerId, e);
  });
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'])
    on(canvas, k, (e) => {
      if (state.year && pointers.has(e.pointerId)) annual.up(e,canvas);
      pointers.delete(e.pointerId);
      if (state.plane) state.plane.drag = false;
    });
  on(window, 'blur', () => {
    keys.clear();
    pointers.clear();
    if (state.plane) state.plane.drag = false;
  });
  on(window, 'keydown', (e) => {
    if (e.code === 'Escape') {
      show();
      document.body.classList.remove('clean');
    }
    if (e.target.tagName !== 'INPUT' || !panel) keys.add(e.code);
  });
  on(window, 'keyup', (e) => keys.delete(e.code));
  for (const [id, field] of [
    ['hour', DAY_FIELDS.hour],
    ['duration', DAY_FIELDS.cycleSeconds],
  ]) {
    const {min, max, step} = field;
    Object.assign($(id), {min, max, step});
  }
  function hold(value) {
    endYear();
    dawnEnd = endAtlantic = 0;
    utc = value;
    if (state.atlanticView && (utc < epoch - HOUR || utc > epoch + 7*HOUR)) manual();
    $('run').checked = false;
    nextHUD = 0;
  }
  function calendarDate(value, archived = false) {
    state.calendar.follow();
    state.cancelWeatherRead?.();
    if (archived) {
      cycle.reset();
      state.sky.choose('june');
      $('clouds').checked = true;
      $('storm').checked = false;
      layerButtons.forEach((b,i) => layer(i,true));
      $('formation').value = 'weather';
      state.formations.choose('weather',state.up);
      state.formationCover = null;
    }
    hold(value);
  }
  archiveButtons(value => calendarDate(value, true));
  press('tiltedOrbit', () => {
    reset(HOME, ORBIT);
    tracking = 'orbit';
  });
  press('trackMoon', () => $('moon').click());
  let chart;
  const midnight = () => Math.floor(utc / DAY) * DAY;
  $('hour').oninput = (e) => hold(midnight() + Math.min(23.9999, e.target.valueAsNumber) * HOUR);
  $('date').onchange = (e) => {
    if (e.target.validity.valid && e.target.value) calendarDate(e.target.valueAsNumber + utc - midnight());
  };
  press('weatherLapse', () => {
    $('duration').value = 120;
    $('run').checked = true;
    show();
  });
  press('now', () => {
    calendarDate(Date.now());
    $('duration').value = 86400;
    $('run').checked = true;
  });
  for (const [id, h] of [
    ['day', 12],
    ['dusk', 18],
    ['night', 0],
  ])
    press(id, () => {
      // Locate solar noon / midnight / descending horizon for the current subpoint.
      let best = Infinity,
        when = midnight();
      for (let i = 0; i < 480; i++) {
        const at = midnight() + i * 180000,
          s = skyAt(at, state.up, state.km).sun;
        const mu = s.dot(state.up);
        const score = h === 18 ? Math.abs(mu) + (s.dot(eastAt(state.up)) > 0 ? 2 : 0) : h === 12 ? -mu : mu;
        if (score < best) {
          best = score;
          when = at;
        }
      }
      hold(when);
    });
  $('pace').onchange = (e) => budget.limit(e.target.checked);
  for (const button of $('quality').children)
    button.onclick = () => {
      budget.setMode(button.textContent.toLowerCase());
      for (const other of $('quality').children) other.classList.toggle('active', other === button);
    };
  home = pilotHome(state, survey, tour, {
    aircraft,
    manual,
    show,
    hold,
    epoch,
    HOUR,
    june,
    currentUTC: () => utc,
  });
  const travel = travelPanel(canvas, state, show, home.deck.travel);
  function advanceUTC(dt) {
    if (state.year) return state.weatherUTC = utc = annual.advance(dt);
    if ($('run').checked) dawnEnd = 0;
    if (dawnEnd) {
      utc = Math.min(dawnEnd, utc + (dt * 4 * HOUR) / 36);
      if (utc === dawnEnd) dawnEnd = 0;
    }
    if ($('run').checked) {
      const elapsed = (dt * DAY) / MathUtils.clamp($('duration').valueAsNumber || 720, 1, 86400);
      utc += elapsed;
      if (endAtlantic && utc >= endAtlantic) hold(endAtlantic);
      if (state.atlanticView && utc > epoch + 7*HOUR) manual();
      // The moving route already adds its own real seconds. A held
      // viewpoint gets only the elapsed archive time. Date selections
      // do not inject years of travel into the regional wind.
      if (state.marine57) marineAdvance += elapsed / 1000;
    }
    state.weatherUTC = utc;
    return utc;
  }
  function update(dt) {
    home.update(dt);
    advanceUTC(dt);
    const held = (...codes) => Number(codes.some((code) => keys.has(code)));
    const x = -touch.move.x + held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft');
    const y = touch.move.y + held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown');
    const climb = held('Equal', 'NumpadAdd', 'KeyE') - held('Minus', 'NumpadSubtract', 'KeyQ');
    const rudder = state.plane?.freeFlight && !state.plane.hover;
    const power = held('Equal', 'NumpadAdd') - held('Minus', 'NumpadSubtract');
    home.deck.steer(x, y, rudder ? power : climb, rudder ? held('KeyQ') - held('KeyE') : 0);
    if (state.year && (x || y)) annual.drag(-x*dt*240,y*dt*240);
    if (!state.year && !state.plane && (x || y || climb)) {
      manual();
      const arc =
        (dt *
          Math.min(
            0.8,
            (state.clearance
              ? Math.min(0.106, 0.015 + 0.00023 * state.clearance.agl)
              : Math.max(0.038, 0.68 * state.km)) / RADIUS,
          )) /
        Math.max(1, Math.hypot(x, y));
      state.move(x * arc, y * arc);
      if (climb) zoom(dt * climb * (state.clearance?.agl < 200 ? 0.08 : 0.88));
    }
    state.advance(dt);
    if (transfer && !state.goal) {
      transfer = false;
      guide.begin(1);
    }
    guide.advance(dt);
    tour.advance(dt);
    state.hold = guide.paused || tour.paused;
    document.body.classList.toggle('guiding', (tour.active || Boolean(guide.active)) && !state.hold);
    state.storm = $('clouds').checked && $('storm').checked;
    cycle.step(dt);
    if (tracking === 'orbit') orbitFrame(state, skyAt(utc, state.up, state.km));
    const sky = skyAt(utc, state.up, state.km);
    chart = sky;
    if (tracking && tracking !== 'orbit') state.aim(sky[tracking]);
    state.magnification = state.plane
      ? Math.tan((25 * Math.PI) / 180) /
        Math.min(1, innerWidth / innerHeight) /
        Math.tan((state.plane.fov * Math.PI) / 360)
      : tracking === 'moon'
        ? 14
        : 1;
    return {
      sky,
      utc,
      clouds: $('clouds').checked,
      motion: Math.min(1, Math.hypot(x, y, climb) + Number(!!state.goal || (state.guided && !state.hold))),
    };
  }
  function hud(now, frame, count, stats) {
    const point = projectHome(state, frame, innerWidth / innerHeight);
    const marker = $('marker');
    marker.hidden =
      here(state) ||
      !$('pin').checked ||
      state.km < 24 ||
      !point ||
      point.some((x) => x < 0.045 || x > 0.955);
    if (!marker.hidden) {
      marker.style.left = point[0] * 100 + '%';
      marker.style.top = point[1] * 100 + '%';
    }
    if (now < nextHUD) return;
    home.hud(budget);
    home.deck.hud();
    nextHUD = now + 100;
    const label = state.storm ? 'COLLIOURE · STORM' : 'COLLIOURE';
    if ($('targetName').textContent !== label) $('targetName').textContent = label;
    const iso = new Date(utc).toISOString();
    showAlmanac(state, chart, utc);
    if (state.year) {
      const status=state.year.profile || 'Simulated';
      if ($('yearStatus').textContent!==status) $('yearStatus').textContent=status;
    }
    $('utc').textContent = state.year ? state.year.date : iso.slice(11, 16) + ' UTC';
    $('time').textContent = iso.slice(11, 19);
    if (document.activeElement !== $('date')) $('date').value = iso.slice(0, 10);
    if (!$('hour').matches(':active')) $('hour').value = (utc - midnight()) / HOUR;
    $('stats').textContent =
      (state.year ? (state.year.pin
        ? coord(state.year.pin.lat,'NS')+' '+coord(state.year.pin.lon,'EW')
        : 'TAP OR DRAG EARTH') : $('freeze22').checked ? (state.marine57 && $('run').checked ? 'TIME-LAPSE' : 'FROZEN') : state.cloudPass?.model || 'E57.6') +
      '  /  ' +
      (budget.fps ? budget.fps.toFixed(0) + ' FPS' : 'WARMING UP');
    $('measure').textContent =
      canvas.width +
      ' × ' +
      canvas.height +
      '  ·  Tier ' +
      (budget.level + 1) +
      '/7  ·  p90 ' +
      budget.p90.toFixed(1) +
      ' ms  ·  Maps ' +
      count +
      '/4';
    const city = nearby(state.up);
    $('attribution').hidden = (!city && !state.surveyStats?.roads) || state.km > 28;
    $('cityName').textContent = state.clearance
      ? '© IGN · LiDAR HD / BD TOPO / BD ORTHO'
      : (city?.title ?? 'Routes');
    $('coords').textContent =
      coord((Math.asin(MathUtils.clamp(state.up.z, -1, 1)) * 180) / Math.PI, 'NS') +
      '  ' +
      coord((Math.atan2(state.up.y, state.up.x) * 180) / Math.PI, 'EW');
    if (state.guided && state.storm && !transfer) {
      const phase = descentPhase(state.eyeKm ?? state.km, stats.inside, stats.rain);
      $('coords').textContent = phase + '  ·  STORM';
    }
    cycle.hud();
    const altitude = state.eyeKm ?? state.km;
    if (state.clearance) $('coords').textContent = 'THORÉ  ·  MSL';
    const metres = altitude < 1;
    $('units').textContent = metres ? 'm' : 'km';
    $('altitude').textContent = (metres ? altitude * 1000 : altitude).toLocaleString('en-US', {
      maximumFractionDigits: metres ? (altitude < 0.01 ? 1 : 0) : altitude < 100 ? 2 : 0,
    });
    $('range').value = Math.log(state.km / SKIM) / ratio;
    $('dive').textContent = tour.active
      ? tour.paused
        ? 'Resume'
        : 'Pause'
      : transfer
        ? 'Cancel'
        : guide.active === 1
          ? guide.paused
            ? 'Resume'
            : 'Pause'
          : state.km < 0.003
            ? 'Sea'
            : 'Dive';
    $('orbit').textContent = guide.active === -1 ? (guide.paused ? 'Resume' : 'Pause') : 'Orbit';
  }
  return {
    touch,
    update,
    advanceUTC,
    hud,
    restoreWeatherTime(r) {
      hold(r.sunUtcMs);
      state.weatherUTC = utc;
      $('duration').value = r.daySeconds;
      $('run').checked = r.advance;
      $('fastWind').checked = r.fastWind;
      $('clouds').checked = r.clouds;
      $('storm').checked = state.storm = false;
      r.layers.forEach((on,i) => layer(i,Boolean(on)));
    },
    cancel() {
      manual();
      show();
      keys.clear();
      pointers.clear();
      if (state.plane) state.plane.drag = false;
    },
  };
}
