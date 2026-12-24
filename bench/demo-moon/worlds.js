// The Moon page shows one world at a time: the surface, or the inside of the hollow Moon (bench/demo-core/part.js).
// Until Tycho opens the real way in, a door in Places leads from one to the other, under a black veil.
import GUI from 'lil-gui';
import {PLACES as ROOMS} from '../demo-core/part.js';

const FADE_MS = 400;
export const DOOR = {name: 'Inside the Moon', note: 'A door, until Tycho opens the real way in', door: true};
const BACK = {name: 'Back outside', note: 'To the surface, where you left it'};
const QUALITY_STEPS = 7;   // of demo-flyby/performance.js

// Which world is on show, and the switch. veil: an element that hides the picture while it has the class `shut`.
// enter(), leave(): the page changes world, hidden by the veil. Returns {inside, busy, enter(), leave(), drawn()}.
export function createWorlds({veil, enter, leave, fade = FADE_MS}) {
  let inside = false, busy = false, shown = null;
  veil.style.transitionDuration = fade + 'ms';
  const turn = shut => new Promise(done => { veil.classList.toggle('shut', shut); setTimeout(done, fade); });
  async function go(to) {
    if (busy || to === inside) return;
    busy = true;
    try {
      await turn(true);
      inside = to;
      (to ? enter : leave)();
      // The first picture of a world may take seconds, for its shaders: the veil lifts once it is drawn.
      await new Promise(done => { shown = done; });
      await turn(false);
    } catch (error) {
      veil.classList.remove('shut');
      throw error;
    } finally {
      busy = false;
    }
  }
  return {
    get inside() { return inside; },
    get busy() { return busy; },
    enter: () => go(true),
    leave: () => go(false),
    // The page calls this after every frame it draws.
    drawn() {
      if (!shown) return;
      const done = shown;
      shown = null;
      done();
    },
  };
}

const $ = id => document.getElementById(id);
// What the page shows of the inside: its places in Places, its controls in a panel of their own, its lines of the
// readout. inside: createInside(). controls: createControls(). visit(place), leave(): what a chosen place does.
export function mountInside({inside, controls, budget, signal, visit, leave}) {
  const list = $('insideList'), tab = document.querySelector('[data-panel=inside]');
  const add = ({name, note}, act) => {
    const button = document.createElement('button'), text = document.createElement('small');
    text.textContent = note ?? '';
    button.append(name, text);
    button.addEventListener('click', () => { controls.show(); act(); }, {signal});
    list.append(button);
  };
  for (const [name, place] of Object.entries(ROOMS)) add({name}, () => visit(place));
  add(BACK, leave);
  const gui = inside.controls(new GUI({title: 'Inside the Moon', container: $('inside')}));
  return {
    // on: the inside is the world on show.
    show(on) {
      $('placeList').hidden = on;
      list.hidden = tab.hidden = !on;
      if (!on) $('inside').hidden = true;
      document.body.classList.toggle('inside', on);
    },
    // The readout while inside. The status line also tells what the inside cost to make, for the tablet.
    label() {
      const {built, first, parallel} = inside.load;
      $('stats').textContent = `${budget.fps ? budget.fps.toFixed(0) : '–'} FPS · quality step ${budget.level + 1} of ${QUALITY_STEPS} · built in ${built.toFixed(0)} ms · first picture ${first === null ? '–' : first.toFixed(0)} ms · parallel compile ${parallel ? 'yes' : 'no'}`;
      $('where').textContent = DOOR.name;
      $('coords').textContent = inside.readout();
      $('height').textContent = Math.round(inside.height).toLocaleString('en') + ' km';
      $('mode').textContent = 'above the metal';
    },
    dispose: () => gui.destroy(),
  };
}
