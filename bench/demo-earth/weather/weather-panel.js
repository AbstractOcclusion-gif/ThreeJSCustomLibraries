import {replayPanel} from './replay-panel.js';
import GUI from 'lil-gui';
import {APPEARANCE_FIELDS} from '../../../src/weather/three/settings.js';
import {BANKS} from '../../demo-flyby/fog.js';
import {JUNE} from './sky-state.js';
import {RULES, RULE_CONTROLS} from './regime.js';
import {why} from './instruments.js';
import {EARTH_LOOKS} from '../post.js';
import {TONE_MAPS} from '../../demo-flyby/looks.js';

const $ = (id) => document.getElementById(id);
const BANK_FIELDS = Object.keys(BANKS['Valley dawn']);
const REFRESH_MS = 300;
// The menu of the Weather pane owns the names, so both always agree.
const labels = () => Object.fromEntries([...$('homeSky').options].map((o) => [o.text, o.value]));

export function weatherPanel(state, view, signal, ui) {
  const {sky, fog, sea, harmony, season, detail, light, order, cloudLight, air: model, atlas, post, banks} = view;
  const ab = $('groundAB');
  state.airSettings = () => ({
    light: {...light}, cityGlow:view.cityGlow.value, trueColours:view.trueColours.value, rays: post.settings.shafts, gain: post.settings.rayGain,
    adaptation: post.daylight.adapt, exposure: post.settings.exposure, source: sky.source,
    baseMetres: sky.base, cloudsAfter: order.after, post: post.enabled,
  });
  state.groundRun = () => ({match: {...harmony.tweaks}, detail: {...detail.tweaks}, waves: sea.tweaks.on, cloudsAfter: order.after});
  state.groundCounters = harmony.counters;
  ab.onchange = () => {
    if (!ab.value) return;
    harmony.tweaks.on = ab.value[0] === '1';
    detail.tweaks.on = ab.value[1] === '1';
    gui?.controllersRecursive().forEach(c => c.updateDisplay());
  };
  const menu = $('homeSky'),
    pick = {weather: sky.source, bank: 'Valley dawn', look: 'Original'},
    note = document.createElement('p');
  let gui = null,
    source = null,
    next = 0;
  const replay = replayPanel(state,view,ui,signal,()=>{
    pick.weather = menu.value = sky.source;
    gui?.controllersRecursive().forEach(c => c.updateDisplay());
    next = 0;
  });
  state.cancelWeatherRead = () => replay.cancel();
  function choose(name) {
    replay.cancel();
    state.homeTime = 0;
    sky.choose(name);
    menu.value = name;
  }
  menu.onchange = () => choose(menu.value);

  function build() {
    gui = new GUI({title: 'Weather lab'});
    gui.domElement.id = 'weatherLab';
    const top = gui.addFolder('Weather');
    source = top.add(pick, 'weather', labels()).name('Source').onChange(choose);
    top.add(sky.tweaks, 'manual').name('Set cloud amount');
    top.add(sky.tweaks, 'cover', 0, 100, 1).name('Cloud amount · %');
    top.add(sky.tweaks, 'rain', 0, 2, 0.05).name('Rain ×');
    top.add(sky.tweaks, 'rainLock').name('Lock rain intensity');
    top.add(sky.tweaks, 'rainValue', 0, 1, 0.01).name('Rain intensity');
    top.add(sky.tweaks, 'gloom', 0, 1.5, 0.05).name('Dark clouds ×');
    top.add(sky.tweaks, 'realBase').name('Real cloud base');
    top.add(sky.tweaks, 'base', 200, 3000, 10).name('Or base at · m');
    top
      .add(RULES, 'realDepth')
      .name('Real cloud depth')
      .onChange(() => atlas.rebake());
    note.style.cssText = 'margin: 6px 8px; font-size: 12px; line-height: 1.4';
    top.$children.append(note);

    const mist = gui.addFolder('Height fog and mist');
    const mode = mist.add(fog.tweaks, 'mode', ['Off', 'Auto', 'Manual']).name('Banks');
    mist.add(fog.tweaks, 'amount', 0, 4, 0.05).name('Auto density ×');
    mist.add(fog.tweaks, 'lift', -100, 400, 5).name('Raise · m');
    mist.add(fog.tweaks, 'haze', 0, 3, 0.05).name('Blue haze ×');
    const manual = mist.addFolder('Manual bank').close();
    const refresh = () => manual.controllers.forEach((c) => c.updateDisplay());
    manual
      .add(pick, 'bank', Object.keys(BANKS))
      .name('Preset')
      .onChange((name) => {
        Object.assign(fog.tweaks, BANKS[name]);
        mode.setValue('Manual');
        refresh();
      });
    for (const key of BANK_FIELDS) {
      const {min, max, step, label} = APPEARANCE_FIELDS[key];
      manual
        .add(fog.tweaks, key, min, max, step)
        .name(label.replace('Bank ', ''))
        .onChange(() => mode.setValue('Manual'));
    }

    // Collioure keeps its own copy of the same banks.
    mist.onChange(() => {
      banks.mode = fog.tweaks.mode;
      for (const key of BANK_FIELDS) banks.manual[key] = fog.tweaks[key];
    });

    const air = gui.addFolder('Volumetric light');
    air.add($('beams'), 'checked').name('Light shafts').listen();
    air.add(light, 'terrainAir').name('Terrain-aware shafts');
    air.add(model.tweaks, 'full').name('Ozone and light scattered often');
    air.add(light, 'density', 0, 0.3, 0.001).name('Air density · 1/km');
    air.add(light, 'baseKm', 0, 3, 0.01).name('Even up to · km');
    air.add(light, 'scaleKm', 0.1, 4, 0.05).name('Fades over · km');
    air.add(light, 'day', 0, 30, 0.1).name('Strength · day');
    air.add(light, 'dusk', 0, 30, 0.1).name('Strength · dusk');
    air.add(light, 'anisotropy', 0, 0.9, 0.01).name('Glow around the sun');
    air.add(light, 'forward', 0, 0.4, 0.01).name('Beam towards the sun');
    air.add(light, 'lowSunRays', 0, 1.5, 0.05).name('Rays at low sun');
    air.add(light, 'shade', 0, 1, 0.01).name('Shadow depth');

    const clouds = gui.addFolder('Cloud light');
    clouds.add($('bayLens'),'checked').name('Windscreen drops').listen();
    clouds.add($('bayLightning'),'checked').name('Lightning flashes').listen();
    clouds.add(view.cityGlow,'value',0,2,.05).name('City glow ×');
    clouds.add(cloudLight.tweaks, 'on').name('Several light lobes');
    clouds.add(cloudLight.tweaks, 'edges', 0, 2, 0.05).name('Silver edges ×');
    clouds.add(cloudLight.tweaks, 'back', 0, 2, 0.05).name('Sun behind you ×');
    clouds.add(cloudLight.tweaks, 'sky', 0, 2, 0.05).name('Light of the sky ×');
    clouds.add(cloudLight.tweaks, 'ground', 0, 3, 0.05).name('Light from the ground ×');
    clouds.add(cloudLight.tweaks, 'warm', 0, 2, 0.05).name('Warmth at low sun ×');

    const ocean = gui.addFolder('Ocean');
    ocean.add(sea.tweaks, 'on').name('Waves and reflections');
    ocean.add(sea.tweaks, 'waves', 0, 2, 0.05).name('Wave steepness ×');
    ocean.add(sea.tweaks, 'glitter', 0, 3, 0.05).name('Sun glitter ×');
    ocean.add(sea.tweaks, 'foam', 0, 3, 0.05).name('Whitecaps ×');

    const ground = gui.addFolder('Ground');
    ground.add(view.trueColours,'value').name('True Colours').listen().onChange(on=>{
      $('paint').textContent=on?'True Colours':'Original';
    });
    ground.add(harmony.tweaks, 'on').name('Match map colours');
    ground.add(harmony.tweaks, 'strength', 0, 1, 0.05).name('Matching');
    ground.add(season.tweaks, 'on').name('Season colours · France');
    ground.add(season.tweaks, 'day', 1, 365, 1).name('Day of the year').listen();
    ground.add(season.tweaks, 'strength', 0, 1.5, 0.05).name('Season strength ×');
    ground.add(detail.tweaks, 'on').name('Close-up detail');
    ground.add(detail.tweaks, 'strength', 0, 2, 0.05).name('Detail strength ×');

    const fx = gui.addFolder('Post effects'),
      looks = post.settings;
    fx.add(pick, 'look', Object.keys(EARTH_LOOKS))
      .name('Look')
      .onChange((name) => {
        Object.assign(looks, EARTH_LOOKS[name]);
        fx.controllers.forEach((c) => c.updateDisplay());
      });
    fx.add(post.daylight, 'enabled').name('Sunlight and bounce');
    fx.add(post.daylight, 'adapt').name('Eye adaptation');
    fx.add(post, 'enabled').name('Bloom and rays pass');
    fx.add(post, 'antialias').name('FXAA').listen().onChange(value => { $('fxaa').checked = value; });
    fx.add(order, 'after').name('Clouds after the ground');
    fx.add(looks, 'toneMap', Object.keys(TONE_MAPS)).name('Tone mapping');
    for (const [key, name, min, max, step] of [
      ['exposure', 'Exposure', 0.2, 2.5, 0.01],
      ['contrast', 'Contrast', 0.5, 1.6, 0.005],
      ['saturation', 'Saturation', 0, 2, 0.005],
      ['vignette', 'Vignette', 0, 1, 0.01],
      ['bloom', 'Bloom', 0, 1.5, 0.01],
      ['threshold', 'Bloom threshold', 0.15, 2.5, 0.05],
      ['radius', 'Bloom spread', 0.25, 2, 0.05],
      ['nightGlow', 'Night lamps', 0, 2, 0.05],
    ])
      fx.add(looks, key, min, max, step).name(name);
    fx.add(looks, 'shafts').name('God rays').listen().onChange(value => { $('shafts').checked = value; });
    fx.add(looks, 'rayGain', 0, 2, 0.05).name('Ray strength');

    // Thresholds of the June rules. The whole planet is classified again.
    const rules = gui.addFolder('June rules').close();
    for (const [key, name, max, step] of RULE_CONTROLS)
      ['from', 'full'].forEach((word, i) =>
        rules
          .add(RULES[key], i, 0, max, step)
          .name(name + ' · ' + word)
          .onFinishChange(() => atlas.rebake()),
      );

    gui
      .add({copy: () => navigator.clipboard?.writeText(JSON.stringify(settings(), null, 2))}, 'copy')
      .name('Copy settings');
    gui
      .add(
        {
          reset() {
            gui.reset();
            atlas.rebake();
          },
        },
        'reset',
      )
      .name('Reset all');
    gui.add({hide: () => gui.hide()}, 'hide').name('Close');
  }
  const settings = () => ({
    weather: {source: sky.source, ...sky.tweaks},
    fog: fog.tweaks,
    sea: sea.tweaks,
    ground: {harmony: harmony.tweaks, season: season.tweaks, detail: detail.tweaks},
    light,
    cloudLight: cloudLight.tweaks,
    air: model.tweaks,
    post: {...post.settings, daylight: {...post.daylight}, antialias: post.antialias},
    order,
    rules: RULES,
  });
  $('weatherLabOpen').onclick = () => {
    if (!gui) build();
    else gui.show(gui._hidden);
  };
  signal.addEventListener('abort', () => gui?.destroy(), {once: true});
  return function refresh(now) {
    if (menu.value !== sky.source) menu.value = sky.source;
    const visible = gui && !gui._hidden;
    if (now < next || (!visible && $('weatherPane').hidden)) return;
    next = now + REFRESH_MS;
    const time = atlas.clock.describe() + (sky.restoring ? ' · blending' : '') +
      (sky.source === JUNE ? '' : ' · preset') + (sky.tweaks.rainLock ? ' · rain locked' : '');
    $('saveWeather').disabled = sky.restoring;
    $('weatherTime').textContent = time;
    if (!visible) return;
    if (pick.weather !== sky.source) {
      pick.weather = sky.source;
      source.updateDisplay();
    }
    const c = atlas.explain(state.up);
    note.textContent = time + ' · ' +
      (sky.source === JUNE ? why(c).replaceAll('\n', ' · ') : 'Preset') +
      ' · fog floor ' +
      Math.round(fog.floor) +
      ' m';
  };
}
