import {Vector3, MathUtils} from 'three';
import {starField, figures} from './star-field.js';
import {localSky, observerAt, illuminateDay} from './observer.js';
import {updateFlightLight} from './clock.js';

const dayMs = 86400000;
export async function bindSky({scene, view, day, clock, volume, rays, inspect, close, moonBeam}) {
  const field = await starField(scene, view);
  const $ = (id) => document.getElementById(id);
  const date = $('skyDate'),
    mode = $('universeSky'),
    figure = $('figure'),
    lines = $('figureLines'),
    glow = $('galaxy'),
    power = $('starGain');
  const aim = new Vector3(),
    target = new Vector3();
  for (const f of figures) figure.add(new Option(f.name, f.id));
  figure.value = 'Ori';
  let instant,
    sky,
    oldPhase = day.moonPhase;
  const standardLight = view.getConfig().sky.nightLight;
  const midnight = () =>
    date.validity.valid && Number.isFinite(date.valueAsNumber)
      ? date.valueAsNumber
      : Date.parse(date.defaultValue);
  const active = () => mode.checked;
  function reset() {
    instant = undefined;
    $('skyControls').hidden = !active();
    $('hourTitle').textContent = active() ? 'Time of day · UTC' : 'Time of day';
    clock.astronomy(active() ? midnight() : null);
    view.configure({sky: {nightLight: active() ? 0.032 : standardLight}});
    volume.resetHistory();
    rays.reset();
  }
  mode.onchange = reset;
  date.onchange = () => {
    if (!date.validity.valid || !Number.isFinite(date.valueAsNumber)) date.value = date.defaultValue;
    reset();
  };
  const look = {};
  const sliders = [power, $('starSize'), $('galaxyGain'), $('lineGain')];
  for (const slider of sliders) {
    const output = slider === power ? $('gainLabel') : $(slider.id + 'Label');
    slider.oninput = () => {
      look[slider.id] = slider.valueAsNumber;
      output.value = look[slider.id].toFixed(1) + '×';
    };
    slider.oninput();
  }
  $('skyDefaults').onclick = () => {
    for (const slider of sliders) {
      slider.value = slider.defaultValue;
      slider.oninput();
    }
    glow.checked = true;
  };
  function resolve() {
    const ms = midnight() + day.hour * 3600000;
    if (ms !== instant) {
      instant = ms;
      sky = localSky(ms, observerAt(ms, field.axes));
    }
    field.target(figure.value, target);
    const alt = (Math.asin(MathUtils.clamp(target.y, -1, 1)) * 180) / Math.PI;
    const az = MathUtils.euclideanModulo((Math.atan2(target.x, -target.z) * 180) / Math.PI, 360);
    const status =
      (figure.value === 'all' ? 'North sky' : figure.selectedOptions[0].textContent) +
      ' · ' +
      Math.round(az) +
      '° az · ' +
      Math.round(alt) +
      '° alt' +
      (alt < 0 ? ' · below horizon' : sky.sun.y > -0.055 ? ' · daylight' : '');
    if ($('skyStatus').textContent !== status) $('skyStatus').textContent = status;
    $('aimSky').disabled = alt <= 0;
  }
  function point() {
    resolve();
    if (target.y > 0) aim.copy(target);
    else return;
    inspect('stars');
    close();
  }
  function preset(north) {
    mode.checked = true;
    date.value = '2026-12-28';
    figure.value = north ? 'all' : 'Ori';
    lines.checked = true;
    reset();
    clock.select(22);
    if ($('cycle').checked) $('cycle').click();
    document.querySelector('[data-w="clear"]').click();
    point();
  }
  $('orion').onclick = () => preset(false);
  $('pole').onclick = () => preset(true);
  $('aimSky').onclick = () => point();
  figure.onchange = () => {
    lines.checked = true;
    resolve();
  };
  reset();
  return {
    before(dt) {
      if (!active()) return;
      // Keep the kit's phase clock separate from the astronomical display.
      day.settings.moonPhase = oldPhase;
      if (day.settings.auto && day.hour + (dt * 24) / day.settings.cycleSeconds >= 24) {
        date.valueAsNumber = midnight() + dayMs;
        if (!date.validity.valid) date.value = date.defaultValue;
        clock.astronomy(midnight());
      }
    },
    sync() {
      if (active()) {
        oldPhase = day.moonPhase;
        if (instant !== midnight() + day.hour * 3600000) resolve();
        illuminateDay(day, sky);
        updateFlightLight(day, volume);
      } else if (sky) {
        day.settings.moonPhase = oldPhase;
        day.update(0);
        sky = null;
        updateFlightLight(day, volume);
      }
    },
    show() {
      moonBeam.value = active() ? (1 - sky.sun.dot(sky.moon)) * 0.5 : 1;
      if (active()) view.uniforms.uMoonRadius.value = sky.radius;
      field.update(active(), figure.value, lines.checked, glow.checked, look, day, sky);
    },
    look(camera) {
      camera.position.set(260, 42, 515);
      camera.up.set(0, 1, 0);
      camera.lookAt(camera.position.x + aim.x, camera.position.y + aim.y, camera.position.z + aim.z);
    },
    dispose: field.dispose,
  };
}
