import {track, createShower} from './shower.js';
import {sites} from './buildings.js';
import {attachShower} from './shower-shader.js';
import {createPrecipitation} from '../../src/weather/three/precipitation.js';

const $ = (id) => document.getElementById(id);
export function createHarbourWeather(foreground) {
  const field = createShower(sites.find((s) => s.code === '01'));
  const local = {rain: 0, gust: 0, shade: 0};
  let precipitation;
  const slider = $('passTime');
  slider.max = track.duration;
  let enabled = false,
    sliding = false,
    dirty = true,
    clock,
    invalidate;
  function show(on) {
    enabled = on;
    dirty = true;
    $('showerCheck').checked = on;
    $('before').setAttribute('aria-pressed', String(!on));
    $('after').setAttribute('aria-pressed', String(on));
    field.advance(0, on);
    invalidate();
  }
  function bind(reset) {
    invalidate = reset;
    $('showerCheck').onchange = () => show($('showerCheck').checked);
    $('before').onclick = () => show(false);
    $('after').onclick = () => show(true);
    slider.onpointerdown = (e) => {
      sliding = true;
      slider.setPointerCapture(e.pointerId);
    };
    slider.onlostpointercapture =
      slider.onpointerup =
      slider.onpointercancel =
        () => {
          sliding = false;
        };
    slider.oninput = () => {
      field.place(+slider.value);
      show(true);
    };
  }
  function refresh() {
    if (!sliding) slider.value = field.time;
    const pass = field.time - track.duration / 2;
    const stage = !enabled
      ? 'C05 · Base sky'
      : local.rain > 0.7
        ? 'Downpour'
        : local.rain > 0.01
          ? 'Shower'
          : local.gust > 1
            ? 'Gust front'
            : pass < 0
              ? 'Approaching'
              : 'Clearing';
    $('passStage').textContent = stage;
    $('passLocal').textContent = Math.round(local.rain * 100) + '% rain · ' + Math.round(local.wind) + ' m/s';
  }
  return {
    bind,
    field,
    local,
    attachSky(volume) {
      clock = attachShower(volume, field.cell);
    },
    attachDrops(drops) {
      precipitation = createPrecipitation(foreground, drops);
    },
    get meshes() {
      return foreground.children.filter((m) => m.material?.uniforms?.uSnow);
    },
    precipitate(dt, position, day) {
      precipitation.update(dt, local, day, position);
    },
    dispose() {
      precipitation.dispose();
    },
    toggle() {
      show(!enabled);
    },
    start() {
      field.place(track.start);
      show(true);
    },
    leave() {
      if (enabled) show(false);
    },
    update(dt, p, weather, hud) {
      field.advance(sliding ? 0 : dt, enabled);
      clock.value = field.time;
      field.sample(p, local);
      // Never write the local sample into the preset. The base weather adapter
      // remembers wet air for 90 s, even after pausing or switching to Before.
      local.showerRain = local.rain * (1 - weather.snow);
      local.rain = Math.max(weather.rain, local.showerRain);
      local.snow = weather.snow;
      local.gust *= weather.scales.wind;
      local.wind = weather.wind + local.gust;
      local.windHeading = weather.windHeading;
      if ((dirty || hud) && !$('comparison').hidden) {
        refresh();
        dirty = false;
      }
    },
  };
}
