import {sunHour} from './observer.js';
import {Color, MathUtils, Vector3} from 'three';
import {DayCycle, hourLabel} from '../../src/weather/index.js';
import {CUMULUS_LIGHTS} from '../../src/weather/three/cumulus.js';
import {DAY_FIELDS} from '../../src/weather/three/settings.js';

const {smoothstep, clamp} = MathUtils;
const {daylight, sunset} = CUMULUS_LIGHTS;
const stops = {sunrise: 24 - sunset.hour, daylight: daylight.hour, sunset: sunset.hour, midnight: 0};
const daySky = new Color(0.47, 0.697, 1.04),
  goldSky = new Color(0.96, 0.41, 0.26),
  blueHour = new Color(0.092, 0.135, 0.258),
  nightSky = new Color(0.012, 0.025, 0.065);
const direction = (preset) => new Vector3().copy(new DayCycle(preset).sunDir);
const afternoon = direction(daylight),
  evening = direction(sunset);

// Keep one continuous sun orbit. The cache has overhead, afternoon and
// sunset visibility. Use more overhead light when the sun faces away from
// both baked directions. Project these weights along the actual light ray.
export function updateFlightLight(day, volume) {
  const {sunDir} = day;
  const dusk = 1 - smoothstep(sunDir.y, evening.y, 0.5);
  // The horizon stays blue for a while after the direct beam disappears.
  const sun = smoothstep(sunDir.y, -0.105, evening.y);
  const twilight = 1 - smoothstep(sunDir.y, -0.072, 0.043);
  const night = 1 - smoothstep(sunDir.y, -0.18, -0.045);
  const low = dusk * smoothstep(evening.dot(sunDir), 0.55, 0.99);
  const high = (1 - dusk) * smoothstep(afternoon.dot(sunDir), 0.42, 0.97);
  volume.uniforms.flightLight.value.set(1 - high - low, high, low, sun);
  volume.uniforms.dusk.value = dusk;
  volume.horizon.value.copy(daySky).lerp(goldSky, dusk).lerp(blueHour, twilight).lerp(nightSky, night);
}

export function bindClock({day, volume, rays, view}) {
  const $ = (id) => document.getElementById(id);
  let times = stops;
  const hour = $('hour'),
    auto = $('run-day'),
    duration = $('cycleSeconds');
  const buttons = [...$('timeOfDay').children];
  const quick = [...$('durations').children];
  const {min, max, step, label} = DAY_FIELDS.cycleSeconds;
  Object.assign(duration, {min, max, step, value: day.settings.cycleSeconds});
  $('durationLabel').textContent = label;
  const fixedInterval = view.getConfig().sky.captureInterval;
  const stop = $('holdDawn');
  const endHour = 9;
  let previousDuration = null;
  function endPreview() {
    if (previousDuration === null) return;
    duration.value = previousDuration;
    previousDuration = null;
    stop.hidden = true;
    auto.checked = false;
    configure();
  }
  function watchDawn() {
    endPreview();
    select(5);
    previousDuration = duration.value;
    duration.value = 216;
    auto.checked = true;
    configure();
    stop.textContent = 'Hold · 05:00';
    stop.hidden = false;
  }
  stop.onclick = endPreview;
  let lastMinute = -1,
    lastHour;
  function refresh() {
    if (previousDuration !== null && day.hour >= endHour) {
      endPreview();
      day.setHour(endHour);
    }
    if (lastHour === day.hour) return;
    lastHour = day.hour;
    updateFlightLight(day, volume);
    const minute = Math.floor(day.hour * 60 + 1e-8);
    if (minute === lastMinute) return;
    lastMinute = minute;
    const time = hourLabel(day.hour);
    $('clock').textContent = $('hour-value').textContent = time;
    if (previousDuration !== null) stop.textContent = 'Hold · ' + time;
    hour.value = day.hour;
    hour.setAttribute('aria-valuetext', time);
    for (const button of buttons)
      button.classList.toggle('selected', Math.abs(day.hour - times[button.id]) < 0.001);
  }
  function configure() {
    const seconds = clamp(Math.round(Number(duration.value)) || day.settings.cycleSeconds, min, max);
    duration.value = seconds;
    day.configure({auto: auto.checked, cycleSeconds: seconds});
    for (const b of quick) b.classList.toggle('selected', Number(b.value) === seconds);
    // Refresh the atmosphere more often in motion. Keep the much heavier
    // environment lighting updates on the original tablet schedule.
    const interval = auto.checked ? clamp(seconds / 360, 0.35, 3) : fixedInterval;
    if (view.getConfig().sky.captureInterval !== interval) view.configure({sky: {captureInterval: interval}});
  }
  function select(time) {
    endPreview();
    if (auto.checked) {
      auto.checked = false;
      configure();
    }
    day.setHour(time);
    lastMinute = -1;
    lastHour = undefined;
    refresh();
    volume.resetHistory();
    rays.reset();
  }
  auto.onchange = () => {
    endPreview();
    configure();
  };
  function changeDuration(value) {
    if (previousDuration !== null) endPreview();
    duration.value = value;
    configure();
  }
  duration.onchange = () => changeDuration(duration.value);
  for (const b of quick)
    b.onclick = () => {
      changeDuration(b.value);
    };
  for (const b of buttons) b.onclick = () => select(times[b.id]);
  hour.oninput = () => select(Number(hour.value));
  configure();
  refresh();
  return {
    refresh,
    watchDawn,
    select,
    astronomy(date) {
      times =
        date === null
          ? stops
          : {...stops, daylight: 12, sunrise: sunHour(date, false), sunset: sunHour(date, true)};
      lastHour = undefined;
      lastMinute = -1;
    },
    previewing: () => previousDuration !== null,
  };
}
