// Fingers, mouse and keys of a page that flies round a ball (demo-moon/flight.js), and the panels of its header. Shared by
// the Moon and the Sun. One finger drags the ground seen from straight above, or looks around; two zoom and turn; the
// stick and the keys fly.
import {createTouchControls} from './touch-controls.js';

const LOOK = 0.0042; // radians a pixel
const TILTED = 1.15; // radians: what the Tilt button leans to
const KEYS = {KeyW: [0, 1, 0], ArrowUp: [0, 1, 0], KeyS: [0, -1, 0], ArrowDown: [0, -1, 0], KeyA: [-1, 0, 0], ArrowLeft: [-1, 0, 0], KeyD: [1, 0, 0], ArrowRight: [1, 0, 0], KeyE: [0, 0, 1], KeyQ: [0, 0, -1]};
const $ = (id) => document.getElementById(id);

// Opens the panel of this name, or shuts it, and shuts the others. Without a name: shuts all. A button with data-panel
// names its panel.
export function showPanel(name) {
  for (const button of document.querySelectorAll('[data-panel]')) {
    const id = button.dataset.panel,
      open = id === name && $(id).hidden;
    $(id).hidden = !open;
    button.setAttribute('aria-pressed', open);
  }
}
// craft(): a craft in flight that takes over looking and zooming, or null. away(): the page shows something else, so the
// flight is left alone.
export function createFlightControls(canvas, flight, signal, {craft = () => null, away = () => false} = {}) {
  const on = (target, name, f) => target.addEventListener(name, f, {signal, passive: false});
  const keys = new Set(),
    pointers = new Map(),
    input = {x: 0, y: 0, lift: 0};
  let half = 0.47;
  const flying = () => craft()?.active;
  for (const button of document.querySelectorAll('[data-panel]')) on(button, 'click', () => showPanel(button.dataset.panel));
  on($('full'), 'click', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()));
  on(canvas, 'pointerdown', (e) => {
    showPanel();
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
    flight.tilt = flight.tilt < 0.02 ? TILTED : 0;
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
  return {
    input,
    touch,
    // Tangent of half the lens, so that the ground stays under the finger.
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
