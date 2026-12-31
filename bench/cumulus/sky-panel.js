import {PATTERNS} from '../../src/weather/three/cloud-patterns.js';
import {HIGH} from '../../src/weather/three/high-clouds.js';
import {hourLabel} from '../../src/weather/index.js';

const $ = (id) => document.getElementById(id);
const HEIGHTS = {'': 'Stay here', 200: '200 m', 3900: '3.9 km', 8000: '8 km', 12000: '12 km', 38000: '38 km'};
const fill = (select, entries) => select.replaceChildren(...entries.map(([value, text]) => new Option(text, value)));

// The library of clouds, their amount, the weather and the time of day. rise: takes a free flight to a height in metres.
export function bindSkyPanel({system, cumulus, openSky, highClouds, cover, rise}) {
  const {weather, day} = system;
  $('skyPanel').hidden = false;
  fill($('pattern'), [['auto', 'Auto'], ...Object.entries(PATTERNS).map(([key, {label}]) => [key, label])]);
  fill($('high'), [['auto', 'Auto'], ...Object.entries(HIGH).map(([key, {label}]) => [key, label])]);
  fill($('state'), weather.states.map(({name}) => [name, name]));
  fill($('height'), Object.entries(HEIGHTS).sort(([a], [b]) => a - b));
  $('state').value = weather.target;
  $('hour').value = day.hour;
  const showCover = () => ($('coverValue').textContent = cover.manual === null ? 'auto' : cover.manual + '%');
  const showHour = () => ($('hourValue').textContent = hourLabel(day.hour));
  function setCover(percent) {
    cover.manual = percent;
    if (percent !== null) $('cover').value = percent;
    showCover();
  }
  $('pattern').onchange = () => {
    openSky.patterns.name = $('pattern').value;
    setCover(PATTERNS[$('pattern').value]?.cover ?? null);
  };
  $('cover').oninput = () => setCover(Number($('cover').value));
  $('state').onchange = () => {
    weather.transitionTo($('state').value, {seconds: 3});
    openSky.patterns.name = $('pattern').value = 'auto';
    highClouds.name = $('high').value = 'auto';
    setCover(null);
  };
  $('hour').oninput = () => {
    day.setHour(Number($('hour').value));
    cumulus.resetHistory();
    showHour();
  };
  $('sunset').addEventListener('click', () => {
    $('hour').value = day.hour;
    showHour();
  });
  $('high').onchange = () => (highClouds.name = $('high').value);
  $('height').onchange = () => {
    if ($('height').value) rise(Number($('height').value));
    $('height').value = '';
  };
  showCover();
  showHour();
}
