import {createWeatherDevPanel} from '../../src/weather/three/dev-panel.js';
const $ = (id) => document.getElementById(id);
const CLOUD_FIELDS = [
  'density',
  'detail',
  'insideVisibility',
  'insideSunlight',
  'brightness',
  'ambient',
  'flySmoothing',
  'cloudDrift',
];

export function bindPanel({system, view, renderer, cumulus, scenery, setBuffer}) {
  const aside = document.querySelector('aside'),
    controls = $('labPanel');
  const devPanel = createWeatherDevPanel({system, view, renderer, container: document.createElement('div')});
  controls.appendChild(devPanel.element.querySelector('.wd-message'));
  for (const key of CLOUD_FIELDS) {
    const row = devPanel.element.querySelector('#dev-sky-' + key).closest('label');
    controls.appendChild(row);
  }
  const modes = ['auto', 'eco', 'fine'];
  function setMode(name) {
    cumulus.budget.setMode(name);
    setBuffer();
    for (const id of modes) $(id).setAttribute('aria-pressed', String(name === id));
  }
  for (const id of modes) $(id).onclick = () => setMode(id);
  setMode('auto');
  $('sunset').onclick = () => {
    const sunset = !cumulus.uniforms.dusk.value;
    cumulus.setLight(sunset ? 'sunset' : 'daylight', system.day);
    $('sunset').textContent = sunset ? 'Daylight' : 'Sunset';
  };
  $('settings').onclick = () => {
    const closed = aside.classList.toggle('closed');
    $('settings').setAttribute('aria-pressed', String(!closed));
    if (!closed) devPanel.refresh();
  };
  $('turb').onchange = () => {
    cumulus.turbulence = $('turb').checked;
  };
  $('guides').onchange = () => {
    scenery.guides.visible = $('guides').checked;
  };
  $('freeze').onchange = () => {
    system.paused = $('freeze').checked;
  };
  return devPanel;
}
