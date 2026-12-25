import {createFlightControls, showPanel as show} from '../kit/flight-controls.js';
import {WHALE_PLACE} from './whale-place.js';
import {PLACES, latLon, whenSunAt, sunHeight} from './body.js';
import {MODELS} from './reflectance.js';
import {MOON_LOOKS} from './view.js';
import {MODES} from './light.js';

const $ = (id) => document.getElementById(id);
const DAY = 86400000,
  MORNING = 14, // sun height in degrees that shows relief best
  NEAR = 0.16; // radians: how close a named place has to be to show its name

// craft: the craft in flight, or null before its first flight. travel(place): how a chosen place is reached.
// away(): the page shows another world, so the surface camera is left alone. doors: places that lead to one, listed first.
export function createControls(canvas, flight, view, budget, signal, start, {craft, travel, toggle, away = () => false, doors = []}) {
  const on = (target, name, f) => target.addEventListener(name, f, {signal, passive: false});
  const clock = {ms: start, base: start};

  function setDate(ms, rebase = true) {
    clock.ms = ms;
    if (rebase) {
      clock.base = ms;
      $('day').value = 0;
    }
    view.setDate(ms);
    $('dateRead').textContent = new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  }
  for (const place of [...doors, ...PLACES, WHALE_PLACE]) {
    const button = document.createElement('button'),
      note = document.createElement('small');
    note.textContent = place.note;
    button.append(place.name, note);
    on(button, 'click', () => {
      show();
      if (place.date) setDate(place.date);
      else if (place.up && $('arrive').checked) setDate(whenSunAt(place.up, MORNING, true, clock.ms));
      travel(place);
    });
    $('placeList').append(button);
  }
  on($('day'), 'input', (e) => setDate(clock.base + e.target.valueAsNumber * DAY, false));
  for (const button of document.querySelectorAll('[data-sun]'))
    on(button, 'click', () => {
      const degrees = +button.dataset.sun;
      setDate(whenSunAt(flight.up, Math.abs(degrees), degrees > 0, clock.ms));
    });
  for (const button of document.querySelectorAll('[data-date]')) on(button, 'click', () => setDate(Date.parse(button.dataset.date)));
  on($('exposure'), 'input', (e) => (view.options.exposure = e.target.valueAsNumber));
  on($('shadowLight'), 'input', (e) => (view.options.shadows = +e.target.value));
  for (const name of Object.keys(MODES)) $('lightMode').add(new Option(name));
  on($('lightMode'), 'change', (e) => (view.options.mode = e.target.value));
  for (const name of Object.keys(MOON_LOOKS)) $('look').add(new Option(name));
  on($('look'), 'change', (e) => (view.options.look = e.target.value));
  MODELS.forEach((name, i) => $('model').add(new Option(name, i)));
  on($('model'), 'change', (e) => (view.uniforms.model.value = +e.target.value));
  const bind = (id, set) => on($(id), 'change', (e) => set(e.target.checked));
  bind('realOnly', (v) => (view.uniforms.inventedOn.value = !v));
  bind('shadows', (v) => (view.uniforms.shadowsOn.value = v));
  bind('colour', (v) => (view.uniforms.colourOn.value = v));
  bind('levels', (v) => (view.uniforms.levelsOn.value = v));
  bind('earthshine', (v) => (view.options.earthshine = +v));
  bind('stars', (v) => (view.options.stars = v));
  bind('bigSky', (v) => (view.options.bigSky = v));
  bind('cap', (v) => budget.limit(v));

  const flying = () => craft()?.active;
  on($('ufo'), 'click', () => {
    show();
    toggle();
  });
  const steer = createFlightControls(canvas, flight, signal, {craft, away}),
    {touch, input, read, lens} = steer;
  function label() {
    const [lat, lon] = latLon(flight.up);
    let best = null,
      gap = NEAR;
    for (const p of [...PLACES.slice(1), WHALE_PLACE]) {
      const d = p.up.angleTo(flight.up);
      if (d < gap) [best, gap] = [p, d];
    }
    $('where').textContent = flight.clearance > 3000 ? 'The Moon' : (best?.name ?? (Math.abs(lon) > 90 ? 'Far side' : 'Near side'));
    $('coords').textContent =
      `${Math.abs(lat).toFixed(2)}° ${lat < 0 ? 'S' : 'N'}  ${Math.abs(lon).toFixed(2)}° ${lon < 0 ? 'W' : 'E'}  ·  sun ${sunHeight(clock.ms, flight.up).toFixed(0)}°`;
    const h = flying() ? craft().height / 1000 : flight.clearance;
    $('mode').textContent = !flying() ? 'above ground' : craft().landed ? 'landed' : Math.round(craft().speed * 3.6).toLocaleString('en') + ' km/h';
    $('height').textContent = h < 1 ? Math.round(h * 1000) + ' m' : (h < 100 ? h.toFixed(1) : Math.round(h).toLocaleString('en')) + ' km';
  }
  setDate(start);
  return {
    input,
    setDate,
    label,
    show,
    // The craft holds its own tilt, so that button leaves the screen.
    flew(on) {
      $('ufo').setAttribute('aria-pressed', on);
      if (touch.active) touch.show('tilt', !on);
    },
    lens,
    read,
    dispose: steer.dispose,
  };
}
