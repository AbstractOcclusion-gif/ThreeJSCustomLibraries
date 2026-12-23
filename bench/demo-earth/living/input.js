import {createTouchControls} from '../../kit/touch-controls.js';
import {makePowerStick} from '../../demo-flyby/twin.js';
import {MathUtils} from 'three';
const $ = (id) => document.getElementById(id);
export function deckInput(canvas, signal, active, shower) {
  const right = createTouchControls({force: true, onPress() {}, onRelease() {}, deadZone: 0.11});
  const base = [...document.querySelectorAll('body > .touch-controls')].at(-1);
  base.classList.add('rightPower');
  base.hidden = true;
  const stick = makePowerStick(),
    keys = new Set(),
    power = $('bayPower');
  const view = {orbit: 0.92, lift: 0.215, cockpit: false};
  let drag = null;
  const held = new Map();
  const on = (el, type, fn) => el.addEventListener(type, fn, {capture: true, signal});
  on(window, 'pointerdown', (e) => {
    const node = e.target.closest?.('.touch-stick');
    if (node) held.set(e.pointerId, node);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
    on(window, name, (e) => held.delete(e.pointerId));
  on(window, 'keydown', (e) => {
    if (!active()) return;
    e.stopImmediatePropagation();
    if (e.code === 'Escape') $('hangar').hidden = true;
    if (e.target.tagName === 'INPUT') return;
    if (e.code === 'KeyB' && !e.repeat && !$('comparison').hidden) shower.toggle();
    keys.add(e.code);
  });
  on(window, 'keyup', (e) => keys.delete(e.code));
  on(canvas, 'pointerdown', (e) => {
    if (!active()) return;
    e.stopImmediatePropagation();
    if (drag) return;
    canvas.setPointerCapture(e.pointerId);
    drag = e;
  });
  on(canvas, 'pointermove', (e) => {
    if (!active() || drag?.pointerId !== e.pointerId) return;
    e.stopImmediatePropagation();
    view.orbit -= (e.clientX - drag.clientX) * 0.007;
    view.lift = MathUtils.clamp(view.lift + (e.clientY - drag.clientY) * 0.006, -1.15, 1.4);
    drag = e;
  });
  on(canvas, 'lostpointercapture', (e) => {
    if (e.pointerId === drag?.pointerId) drag = null;
  });
  on(canvas, 'wheel', (e) => {
    if (active()) e.stopImmediatePropagation();
  });
  function reset() {
    keys.clear();
    drag = null;
    stick.reset();
    base.hidden = !active() || !$('twinBay').checked;
    for (const [pointerId, node] of held) {
      if (node.hasPointerCapture(pointerId)) node.releasePointerCapture(pointerId);
      node.dispatchEvent(new PointerEvent('pointercancel', {pointerId}));
    }
    held.clear();
  }
  $('twinBay').onchange = reset;
  on(window, 'blur', reset);
  on(window, 'resize', reset);
  const axis = (a, b, c, d) => Number(keys.has(a) || keys.has(c)) - Number(keys.has(b) || keys.has(d));
  function read(left, vertical, dt) {
    const twin = $('twinBay').checked;
    let yaw = axis('KeyQ', 'KeyE');
    if (twin) {
      const command = stick.read(right.move, vertical, +power.value, dt);
      power.value = command.power;
      yaw += command.yaw;
    }
    if (keys.has('Equal') || keys.has('Minus')) power.value = +power.value + axis('Equal', 'Minus');
    if (view.cockpit && !drag) {
      view.orbit = MathUtils.damp(view.orbit, 0, 7, dt);
      view.lift = MathUtils.damp(view.lift, 0, 7, dt);
    }
    return {
      roll: MathUtils.clamp(-left.x + axis('KeyD', 'KeyA', 'ArrowRight', 'ArrowLeft'), -1, 1),
      pitch: MathUtils.clamp(left.y + axis('KeyW', 'KeyS', 'ArrowUp', 'ArrowDown'), -1, 1),
      yaw: MathUtils.clamp(yaw, -1, 1),
      strafe: twin && vertical,
      power: power.value / 100,
    };
  }
  return {view, read, reset, power, dispose: right.dispose};
}
