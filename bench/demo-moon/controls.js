import {createTouchControls} from '../kit/touch-controls.js';
import {WHALE_PLACE} from './whale-place.js';
import {PLACES, latLon, whenSunAt, sunHeight} from './body.js';
import {MODELS} from './reflectance.js';
import {MOON_LOOKS} from './view.js';
import {MODES} from './light.js';

const $ = (id) => document.getElementById(id);
const DAY = 86400000,
  MORNING = 14, // sun height in degrees that shows relief best
  LOOK = 0.0042,
  NEAR = 0.16; // radians: how close a named place has to be to show its name
const KEYS = {KeyW: [0, 1, 0], ArrowUp: [0, 1, 0], KeyS: [0, -1, 0], ArrowDown: [0, -1, 0], KeyA: [-1, 0, 0], ArrowLeft: [-1, 0, 0], KeyD: [1, 0, 0], ArrowRight: [1, 0, 0], KeyE: [0, 0, 1], KeyQ: [0, 0, -1]};

// craft: the craft in flight, or null before its first flight. travel(place): how a chosen place is reached.
// away(): the page shows another world, so the surface camera is left alone. doors: places that lead to one, listed first.
export function createControls(canvas, flight, view, budget, signal, start, {craft, travel, toggle, away = () => false, doors = []}) {
  const on = (target, name, f) => target.addEventListener(name, f, {signal, passive: false});
  const keys = new Set(),
    pointers = new Map(),
    input = {x: 0, y: 0, lift: 0};
  const clock = {ms: start, base: start};
  let half = 0.47;

  function setDate(ms, rebase = true) {
    clock.ms = ms;
    if (rebase) {
      clock.base = ms;
      $('day').value = 0;
    }
    view.setDate(ms);
    $('dateRead').textContent = new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  }
  function show(name) {
    for (const button of document.querySelectorAll('[data-panel]')) {
      const id = button.dataset.panel,
        open = id === name && $(id).hidden;
      $(id).hidden = !open;
      button.setAttribute('aria-pressed', open);
    }
  }
  for (const button of document.querySelectorAll('[data-panel]')) on(button, 'click', () => show(button.dataset.panel));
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
  on($('full'), 'click', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()));

  const flying = () => craft()?.active;
  on($('ufo'), 'click', () => {
    show();
    toggle();
  });
  on(canvas, 'pointerdown', (e) => {
    show();
    if (!away()) flight.stop();
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
  });
  on(canvas, 'pointermove', (e) => {
    const old = pointers.get(e.pointerId);
    if (!old) return;
    const dx = e.clientX - old.clientX,
      dy = e.clientY - old.clientY;
    if (pointers.size === 2) {
      const other = [...pointers.values()].find((p) => p.pointerId !== e.pointerId),
        x0 = old.clientX - other.clientX,
        y0 = old.clientY - other.clientY,
        x1 = e.clientX - other.clientX,
        y1 = e.clientY - other.clientY;
      const change = Math.log(Math.max(20, Math.hypot(x0, y0)) / Math.max(20, Math.hypot(x1, y1))) * 1.5;
      if (flying()) craft().zoom(change);
      else if (!away()) {
        flight.zoom(change);
      const twist = Math.atan2(y1, x1) - Math.atan2(y0, x0);
      flight.turn(Math.atan2(Math.sin(twist), Math.cos(twist)));
      }
    } else if (pointers.size === 1) {
      // As over Earth: straight down, a finger drags the ground. Tilted, it looks around.
      if (flying()) craft().look(dx * LOOK, dy * LOOK);
      else if (away()) {
        // The other world turns its own view.
      } else if (flight.tilt < 0.02 && !(e.buttons & 2)) flight.drag(dx / innerHeight, dy / innerHeight, half);
      else flight.look(dx * LOOK, dy * LOOK);
    }
    pointers.set(e.pointerId, e);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) on(canvas, name, (e) => pointers.delete(e.pointerId));
  on(canvas, 'contextmenu', (e) => e.preventDefault());
  on(canvas, 'wheel', (e) => {
    e.preventDefault();
    const change = Math.max(-0.5, Math.min(0.5, e.deltaY * 0.0016));
    if (flying()) return craft().zoom(change);
    if (away()) return;
    flight.stop();
    flight.zoom(change);
  });
  const press = (code) => {
    if (!KEYS[code]) return;
    flight.stop();
    keys.add(code);
  };
  on(window, 'keydown', (e) => e.target.matches('input,select') || press(e.code));
  on(window, 'keyup', (e) => keys.delete(e.code));
  on(window, 'blur', () => {
    keys.clear();
    pointers.clear();
  });
  const tilt = () => {
    if (flying() || away()) return;
    flight.stop();
    flight.tilt = flight.tilt < 0.02 ? 1.15 : 0;
  };
  const touch = createTouchControls({
    buttons: [
      {id: 'up', label: 'Up', code: 'KeyE'},
      {id: 'down', label: 'Down', code: 'KeyQ'},
      {id: 'tilt', label: 'Tilt', code: 'Tilt'},
    ],
    onPress: (code) => (code === 'Tilt' ? tilt() : press(code)),
    onRelease: (code) => keys.delete(code),
  });
  on(window, 'keydown', (e) => e.code === 'KeyT' && !e.repeat && tilt());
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
    lens: (value) => (half = value),
    read() {
      input.x = input.y = input.lift = 0;
      for (const code of keys) {
        input.x += KEYS[code][0];
        input.y += KEYS[code][1];
        input.lift += KEYS[code][2];
      }
      if (touch.move.x || touch.move.y) {
        flight.stop();
        input.x -= touch.move.x;
        input.y += touch.move.y;
      }
      return input;
    },
    dispose: () => touch.dispose(),
  };
}
