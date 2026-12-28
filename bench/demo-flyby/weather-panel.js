import {bindGlow} from './city-glow.js';
import {bindClock} from './clock.js';
import {MathUtils} from 'three';
const {clamp, lerp} = MathUtils;
const $ = (id) => document.getElementById(id);
// Percent coverage to isosurface distance, measured on the ranked cloud volume.
const curve = [
  434.0, 259.36, 253.63, 249.32, 244.89, 240.96, 236.3, 230.58, 223.54, 212.56, 201.28, 189.89, 179.4, 170.41, 161.9,
  153.82, 146.12, 138.47, 130.94, 124.26, 117.61, 110.59, 103.76, 100.35, 93.53, 86.71, 83.29, 76.47, 69.65, 66.24,
  59.41, 56.0, 49.18, 42.35, 35.53, 28.71, 21.88, 15.06, 8.24, 1.41, -5.41, -15.65, -22.47, -29.29, -36.12, -42.94,
  -49.76, -56.59, -63.41, -66.82, -71.46, -75.01, -78.9, -82.45, -85.67, -89.62, -94.12, -97.53, -100.94, -104.84,
  -111.18, -114.59, -120.21, -124.82, -128.24, -132.58, -135.67, -141.26, -145.29, -149.43, -155.17, -158.94, -162.78,
  -167.02, -172.38, -176.0, -181.63, -186.49, -190.91, -196.47, -203.25, -209.03, -214.19, -221.15, -227.18, -234.0,
  -240.82, -247.65, -254.71, -262.14, -270.17, -277.92, -285.72, -295.41, -307.98, -322.59, -339.77, -359.26, -377.09,
  -403.68, -562.0,
];
// Low cloud amount of each preset, in percent of the sky.
export const COVER_BY_STATE = Object.freeze({
  clear: 0,
  'cloudy 1': 17,
  'cloudy 2': 40,
  'cloudy 3': 69,
  overcast: 100,
  rainy: 87,
  stormy: 96,
  foggy: 58,
  snowy: 84,
});
export function bindWeather({system, weather, volume, view, air, rays, close, choose, isRunning, followWind, onFront}) {
  let wanted = weather.target;
  const fronts = [...$('front').children];
  let manual = null,
    coverPercent = 40,
    skyChanged = true,
    fadeFrom = 40;
  const tabs = {
    presets: 'conditions',
    timeTab: 'clockPanel',
    optics: 'lighting',
    oceanTab: 'water',
    fogTab: 'fogPanel',
    fxTab: 'fx',
  };
  bindGlow($,volume);
  const clock = bindClock({day: system.day, volume, view, rays});
  for (const name in tabs)
    $(name).onclick = () => {
      for (const id in tabs) {
        $(tabs[id]).hidden = id !== name;
        $(id).classList.toggle('selected', id === name);
      }
      $('coverBlock').hidden = name !== 'presets' && name !== 'optics';
      $('automation').hidden = name !== 'presets' && name !== 'timeTab';
      $('sky').scrollTop = 0;
    };
  $('dismiss').onclick = close;
  function presetUI(name) {
    wanted = name;
    onFront();
    choose('front', (b) => b.dataset.w === name);
    $('label').textContent = fronts.find((b) => b.dataset.w === name).textContent;
  }
  function setWeather(name) {
    followWind();
    manual = null;
    fadeFrom = coverPercent;
    weather.transitionTo(name, {seconds: isRunning() ? 3 : 0});
    if (!isRunning() && weather.transitioning) weather.advance(weather.duration - weather.elapsed);
    presetUI(name);
    skyChanged = true;
  }
  function skyControls(w) {
    clock.refresh();
    if (wanted !== weather.target) {
      presetUI(weather.target);
      fadeFrom = coverPercent;
      skyChanged = true;
    }
    let preset = 0;
    for (const name in w) preset += w[name] * COVER_BY_STATE[name];
    if (manual === null && weather.transitioning) {
      const blend = clamp(weather.elapsed / weather.duration, 0, 1);
      const target = COVER_BY_STATE[weather.target];
      preset = lerp(fadeFrom, target, blend * blend * (3 - 2 * blend));
    }
    const next = clamp(manual ?? preset, 0, 100);
    if (skyChanged || Math.abs(coverPercent - next) > 1.5) {
      volume.resetHistory();
      rays.reset();
    }
    if (skyChanged || coverPercent !== next) {
      coverPercent = next;
      const i = Math.floor(next);
      const threshold = lerp(curve[i], curve[Math.min(100, i + 1)], next - i);
      air.cut = volume.uniforms.cut.value = threshold;
      air.amount = volume.uniforms.amount.value = next * 0.01;
      $('pctSky').textContent = Math.round(next) + '%';
      $('label').textContent =
        manual === null ? fronts.find((b) => b.dataset.w === wanted).textContent : Math.round(next) + '% cover';
      $('coverage').value = Math.round(next);
      $('follow').classList.toggle('selected', manual === null);
      if (skyChanged) air.last = -1;
      skyChanged = false;
    }
  }
  $('coverage').oninput = (e) => {
    manual = Number(e.target.value);
    skyChanged = true;
  };
  $('follow').onclick = () => {
    manual = null;
    skyChanged = true;
  };
  fronts.forEach(
    (b) =>
      (b.onclick = () => {
        setWeather(b.dataset.w);
        close();
      }),
  );
  setWeather('cloudy 2');
  $('cycle').onchange = () => {
    if ($('cycle').checked) followWind();
    manual = null;
    skyChanged = true;
    weather.setAuto($('cycle').checked, {holdSeconds: [22, 42], transitionSeconds: [8, 14]});
  };
  $('rays').oninput = () => {
    $('rayValue').textContent = $('rays').value + '%';
    rays.reset();
  };
  $('windScale').oninput = () => {
    const v = $('windScale').value * 0.01;
    followWind();
    weather.setScales({wind: v});
    $('windValue').textContent = v.toFixed(1) + '×';
  };
  $('bow').onchange = () => view.configure({appearance: {rainbow: $('bow').checked}});

  return {skyControls, clock};
}
