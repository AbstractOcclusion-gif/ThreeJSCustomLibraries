import {MathUtils} from 'three';
import {MIDNIGHT, WEATHER_DAYS} from './weather/source-time.js';

const phases = ['New Moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous',
  'Full Moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
const degrees = value => MathUtils.radToDeg(Math.asin(MathUtils.clamp(value, -1, 1)));
const angle = value => value.toFixed(1) + '°';
const $ = id => document.getElementById(id);

// Earth stays in its native Earth-fixed frame. Place the observer in the
// plane of its orbit, with the ecliptic pole at the top of the screen.
export function orbitFrame(state, sky) {
  const pole = sky.eclipticNorth;
  state.up.copy(sky.sun).applyAxisAngle(pole, Math.PI / 3).normalize();
  state.east.crossVectors(pole, state.up).normalize();
  state.north.crossVectors(state.up, state.east).normalize();
  state.tilt = 0;
}

export function phaseName(fraction) {
  return phases[Math.round(fraction * 8) % 8];
}

export function seasonDay(utc) {
  // The regional bake uses the non-leap June 21 reference, day 172.
  const date = new Date(utc);
  const m = date.getUTCMonth(), d = date.getUTCDate();
  if (m === 1 && d === 29) return 59.5;
  return 1 + (Date.UTC(2001, m, d) - Date.UTC(2001, 0, 1)) / 86400000;
}

export function showAlmanac(state, sky, utc) {
  if ($('timePane').hidden || !sky) return;
  const clock = state.calendar;
  const latitude = degrees(sky.sun.z);
  const light = (100 * sky.illuminated).toFixed(1);
  $('sunInfo').textContent = 'Sun altitude ' + angle(degrees(sky.sun.dot(state.up))) +
    ' · overhead at ' + angle(Math.abs(latitude)) + (latitude >= 0 ? ' N' : ' S');
  $('moonInfo').textContent = phaseName(sky.phase) + ' · ' + light + '% lit · ' +
    angle(degrees(sky.moon.dot(state.up))) + ' altitude';
  $('dateInfo').textContent = (state.sky.source === 'june' ? '' : 'Preset · ') +
    (Math.abs(clock.validUtcMs - utc) < 1 ? 'ERA5 weather' : clock.held ? 'Held weather' : 'Weather analogue') +
    ' · ' + new Date(clock.validUtcMs).toISOString().slice(0, 10);
  for (const button of $('calendarDays').children)
    button.classList.toggle('active', Number(button.dataset.day) === Math.floor(utc / 86400000) * 86400000);
}

export function archiveButtons(setDate) {
  const [jan, mar, sep, dec] = WEATHER_DAYS;
  for (const [day, title, minutes] of [
    [jan, '11 Jan · New Moon', 717], [mar, '20 Mar · Equinox', 720],
    [MIDNIGHT, '21 Jun · Solstice', 540], [sep, '18 Sep · Full Moon', 154],
    [dec, '21 Dec · Solstice', 720],
  ]) {
    const button = document.createElement('button');
    button.dataset.day = day;
    button.textContent = title;
    button.onclick = () => setDate(day + minutes*60000);
    $('calendarDays').append(button);
  }
}
