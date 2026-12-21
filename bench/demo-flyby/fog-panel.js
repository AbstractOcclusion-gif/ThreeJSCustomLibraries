import {APPEARANCE_FIELDS} from '../../src/weather/three/settings.js';
import {ZONES} from './fog-zones.js';
import {BANKS} from './fog.js';
const $ = (id) => document.getElementById(id);
export function bindFog(fog, {volume, choose}) {
  const mask = fog.zones.zoneMask.value;
  ZONES.forEach(({name}, i) => {
    const b = document.createElement('button');
    b.textContent = name;
    b.onclick = () => {
      mask.setComponent(i, 1 - mask.getComponent(i));
      refresh();
    };
    $('zoneKeys').append(b);
  });
  const c = fog.climate;
  function readings() {
    if ($('climatePanel').hidden || c.air == null) return;
    $('thermometer').textContent =
      c.air.toFixed(1) + ' °C air · ' + c.dew.toFixed(1) + ' °C dew point · ' + Math.round(c.rh) + '% RH';
    if (c.humidity === null) $('humidity').value = Math.round(c.referenceRH);
    $('humidityOut').value = Math.round(c.referenceRH) + '%';
    $('tempOut').value = (c.offset > 0 ? '+' : '') + c.offset + ' °C';
    $('climateState').textContent = c.possible ? 'Mist possible' : 'Below saturation';
    $('localWeather').classList.toggle('selected', c.humidity === null && c.offset === 0);
  }
  $('humidity').oninput = (e) => {
    c.humidity = e.target.valueAsNumber;
  };
  $('tempDelta').oninput = (e) => {
    c.offset = e.target.valueAsNumber;
  };
  $('localWeather').onclick = () => {
    c.humidity = null;
    c.offset = 0;
    $('tempDelta').value = 0;
    volume.resetHistory();
  };
  let previous = 'Auto';
  const refresh = () => {
    $('climatePanel').hidden = fog.path !== 'E' || fog.mode === 'Off';
    $('pockets').hidden = fog.path !== 'D' || fog.mode === 'Off';
    [...$('zoneKeys').children].forEach((b, i) => {
      b.classList.toggle('selected', !!mask.getComponent(i));
      b.setAttribute('aria-pressed', String(!!mask.getComponent(i)));
    });
    choose('fogModes', (b) => b.textContent === fog.mode);
    choose('fogPaths', (b) => b.textContent[0] === fog.path);
    choose('fogPresets', (b) => fog.mode === 'Manual' && b.textContent === fog.preset);
    if (fog.mode !== 'Off') previous = fog.mode;
    $('mistKey').classList.toggle('on', fog.mode !== 'Off');
    $('mistKey').setAttribute('aria-pressed', String(fog.mode !== 'Off'));
    for (const k of Object.keys(fog.manual)) {
      $(k).value = fog.manual[k];
      $(k + 'Value').value = +$(k).value;
    }
    $('fogState').textContent =
      fog.mode === 'Off'
        ? 'Flight 14 · Original haze'
        : fog.mode === 'Auto'
          ? fog.path === 'E'
            ? 'Terrain · Weather · Daylight'
            : 'Following weather and daylight'
          : fog.preset || 'Custom bank';
    volume.resetHistory();
  };
  $('mistKey').onclick = () => {
    fog.mode = fog.mode === 'Off' ? previous : 'Off';
    refresh();
  };
  for (const b of $('fogModes').children)
    b.onclick = () => {
      fog.mode = b.textContent;
      refresh();
    };
  for (const b of $('fogPaths').children)
    b.onclick = () => {
      fog.path = b.textContent[0];
      if (fog.mode === 'Off') fog.mode = previous;
      refresh();
    };
  for (const [name, settings] of Object.entries(BANKS)) {
    const b = document.createElement('button');
    b.textContent = name;
    b.onclick = () => {
      fog.manual = {...settings};
      fog.mode = 'Manual';
      fog.preset = name;
      refresh();
    };
    $('fogPresets').append(b);
  }
  for (const k of Object.keys(fog.manual)) {
    const {min, max, step, label} = APPEARANCE_FIELDS[k];
    const row = document.createElement('div');
    row.className = 'fx-slider';
    const input = Object.assign(document.createElement('input'), {
      id: k,
      type: 'range',
      min,
      max,
      step,
      className: 'slider',
    });
    const caption = Object.assign(document.createElement('label'), {
      htmlFor: k,
      textContent: label.replace('Bank ', ''),
    });
    const output = Object.assign(document.createElement('output'), {id: k + 'Value'});
    row.append(caption, input, output);
    $('fogSliders').append(row);
    input.oninput = () => {
      fog.manual[k] = input.valueAsNumber;
      fog.mode = 'Manual';
      fog.preset = '';
      refresh();
    };
  }
  refresh();
  return readings;
}
