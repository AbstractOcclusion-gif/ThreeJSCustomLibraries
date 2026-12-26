// The panels and the readout of the Sun page. Flying itself is the kit's (flight-controls.js).
import {createCameraPostPanel} from '../../src/camera/panel.js';
import {createFlightControls, showPanel} from '../kit/flight-controls.js';
import {EARTH_KM, PLACES, SUN} from './body.js';
import {latLon} from '../demo-moon/body.js';

const $ = id => document.getElementById(id);
const NEAR = .12;                              // radians: how close a named place has to be to show its name
const WHOLE = SUN.radius;                      // km up from which it is the whole Sun
const count = value => Math.round(value).toLocaleString('en');
// Of the kit's post panel: what this page's post effects have and no control of its own sets. step: fine enough for the look's own values.
const GRADE = {titles: ['Tone mapping', 'Exposure', 'Contrast', 'Saturation', 'Vignette'], step: .01};

// craft(): the UFO, or null before its first flight. toggle(): boards or leaves it. travel(place): how a chosen place is reached.
export function createControls(canvas, flight, view, post, budget, signal, {craft, toggle, travel}) {
  const on = (id, name, act) => $(id).addEventListener(name, act, {signal});
  const steer = createFlightControls(canvas, flight, signal, {craft}), {uniforms} = view.surface;
  on('ufo', 'click', () => { showPanel(); toggle(); });
  for (const place of PLACES) {
    const button = document.createElement('button'), note = document.createElement('small');
    note.textContent = place.note;
    button.append(place.name, note);
    button.addEventListener('click', () => { showPanel(); travel(place); }, {signal});
    $('placeList').append(button);
  }
  const pace = () => {
    view.options.pace = 10 ** $('pace').valueAsNumber;
    $('paceRead').textContent = `1 second here is ${view.options.pace < 10 ? view.options.pace.toFixed(1) : count(view.options.pace)} minutes on the Sun`;
  };
  on('pace', 'input', pace);
  pace();
  on('contrast', 'input', event => { uniforms.uContrast.value = event.target.valueAsNumber; });
  on('relief', 'input', event => { uniforms.uRelief.value = event.target.valueAsNumber; });
  on('fur', 'input', event => { uniforms.uFur.value = event.target.valueAsNumber; });
  on('swirl', 'input', event => { view.swirl = event.target.valueAsNumber; });
  on('activity', 'input', event => { uniforms.uActivity.value = event.target.valueAsNumber; });
  on('arches', 'input', event => { view.arches.strength = event.target.valueAsNumber; });
  on('eruptions', 'input', event => { view.eruptions.options.often = event.target.valueAsNumber; });
  on('exposure', 'input', event => { uniforms.uExposure.value = event.target.valueAsNumber; });
  on('shimmer', 'input', event => { view.options.shimmer = event.target.valueAsNumber; });
  on('haze', 'input', event => { uniforms.uHaze.value = event.target.valueAsNumber; });
  on('fringe', 'input', event => { uniforms.uFringe.value = event.target.valueAsNumber; });
  on('fringeHigh', 'input', event => { uniforms.uFringeHigh.value = event.target.valueAsNumber; });
  on('shade', 'input', event => { view.arches.shade.value = event.target.valueAsNumber; });
  on('drops', 'input', event => { view.arches.drops.value = event.target.valueAsNumber; });
  on('falls', 'input', event => { view.arches.falls.value = event.target.valueAsNumber; });
  on('lively', 'input', event => { view.arches.lively.value = event.target.valueAsNumber; });
  on('many', 'input', event => { view.arches.options.many = event.target.valueAsNumber; });
  // The kit's tone selector and grading sliders, as Flyby mounts them, in this page's rows.
  const kit = createCameraPostPanel({post, parent: document.createDocumentFragment()});
  $('grade').append(...GRADE.titles.map(title => {
    const input = kit.root.querySelector(`[aria-label="${title}"]`), label = input.closest('label');
    if (input.type === 'range') { label.className = 'wide'; input.step = GRADE.step; input.value = post.settings[title.toLowerCase()]; }
    return label;
  }));
  kit.dispose();
  for (const name of Object.keys(post.softGlow)) on('glow-' + name, 'input', event => { post.softGlow[name] = event.target.valueAsNumber; });
  on('cap', 'change', event => budget.limit(event.target.checked));
  return {
    read: steer.read,
    lens: steer.lens,
    label() {
      const [lat, lon] = latLon(flight.up), km = flight.clearance;
      let name = 'Quiet Sun', gap = NEAR;
      for (const place of PLACES.slice(1)) { const away = place.up.angleTo(flight.up); if (away < gap) [name, gap] = [place.name, away]; }
      $('where').textContent = km > WHOLE ? 'The Sun' : name;
      $('coords').textContent = `${Math.abs(lat).toFixed(1)}° ${lat < 0 ? 'S' : 'N'}  ${Math.abs(lon).toFixed(1)}° ${lon < 0 ? 'W' : 'E'}`;
      $('height').textContent = count(km) + ' km';
      $('mode').textContent = craft()?.active ? count(craft().speed / 1000) + ' km/s' : `up, ${(km / EARTH_KM).toFixed(km < 10 * EARTH_KM ? 1 : 0)} Earths`;
    },
    // The craft holds its own tilt, so that button leaves the screen.
    flew(on) {
      $('ufo').setAttribute('aria-pressed', on);
      if (steer.touch.active) steer.touch.show('tilt', !on);
    },
    dispose: steer.dispose,
  };
}
