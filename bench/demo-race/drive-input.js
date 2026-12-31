// The driver's hands and feet: a steering strip, two pedals and a handbrake on a touch screen, or the keyboard. Taken as
// it is from Flyby's drive mode (Flyby-project, bench/demo-flyby/drive-input.js): the strip steers by how far the knob
// is pushed, progressively (a fine middle, coarse ends), and a pedal presses harder the further a finger slides up it.
const pedals = {
  KeyW: 'go',
  ArrowUp: 'go',
  KeyS: 'brake',
  ArrowDown: 'brake',
  Space: 'park',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
};
export function driveInput() {
  const held = new Map(),
    pressure = new Map(),
    command = {steer: 0, throttle: 0, handBrake: false};
  let axis = 0;
  return {
    held,
    pressure,
    clear() {
      held.clear();
      pressure.clear();
      axis = 0;
    },
    axis(v) {
      axis = Math.max(-1, Math.min(1, v));
    },
    read() {
      let go = 0,
        back = 0,
        left = false,
        right = false,
        park = false;
      for (const [pointer, value] of held) {
        if (value === 'go') go = Math.max(go, pressure.get(pointer) ?? 1);
        if (value === 'brake') back = Math.max(back, pressure.get(pointer) ?? 1);
        left ||= value === 'left';
        right ||= value === 'right';
        park ||= value === 'park';
      }
      command.steer = left || right ? Number(right) - Number(left) : axis;
      command.handBrake = park || !!(go && back);
      command.throttle = command.handBrake ? 0 : Number(go) - Number(back);
      return command;
    },
  };
}
export function bindDriver($, actions, signal, progressive = false) {
  const input = driveInput(),
    stick = $('steering'),
    knob = $('steerKnob');
  const pedalsDown = new Map();
  let pointer = null,
    center = 0,
    radius = 1;
  const listen = (el, event, handler) => el.addEventListener(event, handler, {signal});
  function move(e) {
    if (e.pointerId !== pointer) return;
    const deflection = Math.max(-1, Math.min(1, (e.clientX - center) / radius));
    const t = Math.max(0, (Math.abs(deflection) - 0.06) / 0.94);
    input.axis(
      progressive
        ? Math.sign(deflection) * t * (0.55 + 0.45 * t)
        : Math.abs(deflection) < 0.06
          ? 0
          : deflection,
    );
    knob.style.transform = `translateX(${deflection * radius}px)`;
  }
  function ease(e) {
    const pedal = pedalsDown.get(e.pointerId);
    if (!pedal) return;
    const value = Math.max(0.08, Math.min(1, 1 - (e.clientY - pedal.start) / pedal.height));
    input.pressure.set(e.pointerId, value);
    pedal.el.style.setProperty('--pedal', Math.round(value * 100) + '%');
  }
  function release(e) {
    pedalsDown.get(e.pointerId)?.el.style.removeProperty('--pedal');
    pedalsDown.delete(e.pointerId);
    input.pressure.delete(e.pointerId);
    input.held.delete(e.pointerId);
    if (pointer === e.pointerId) {
      pointer = null;
      input.axis(0);
      knob.style.transform = '';
    }
  }
  function clear() {
    for (const {el} of pedalsDown.values()) el.style.removeProperty('--pedal');
    pedalsDown.clear();
    input.clear();
    pointer = null;
    knob.style.transform = '';
    actions.endLook();
  }
  for (const id of ['steering', 'go', 'brake', 'park']) {
    const el = $(id);
    if (progressive && el !== stick && id !== 'park') listen(el, 'pointermove', ease);
    listen(el, 'pointerdown', (e) => {
      e.preventDefault();
      if (el === stick && pointer !== null) return;
      el.setPointerCapture(e.pointerId);
      if (el !== stick) {
        input.held.set(e.pointerId, id);
        if (progressive && id !== 'park') {
          pedalsDown.set(e.pointerId, {start: e.clientY, height: el.offsetHeight * 0.8, el});
          ease(e);
        }
      } else {
        pointer = e.pointerId;
        const rect = el.getBoundingClientRect();
        center = rect.left + rect.width / 2;
        radius = (rect.width - knob.offsetWidth) / 2 - 5;
        move(e);
      }
    });
    for (const name of ['pointerup', 'lostpointercapture']) listen(el, name, release);
    listen(el, 'pointercancel', clear);
  }
  listen(stick, 'pointermove', move);
  listen(window, 'blur', clear);
  listen(document, 'visibilitychange', clear);
  listen(window, 'keydown', (e) => {
    if (e.target.matches?.('input,select') && e.code !== 'Escape') return;
    if (pedals[e.code]) {
      e.preventDefault();
      input.held.set(e.code, pedals[e.code]);
    } else if (!e.repeat && actions[e.code]) {
      e.preventDefault();
      actions[e.code]();
    }
  });
  listen(window, 'keyup', (e) => input.held.delete(e.code));
  return {read: input.read, clear};
}
