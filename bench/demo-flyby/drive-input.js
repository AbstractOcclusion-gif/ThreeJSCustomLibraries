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
    command = {steer: 0, throttle: 0, handBrake: false};
  let axis = 0;
  return {
    held,
    clear() {
      held.clear();
      axis = 0;
    },
    axis(v) {
      axis = Math.max(-1, Math.min(1, v));
    },
    read() {
      let go = false,
        back = false,
        left = false,
        right = false,
        park = false;
      for (const value of held.values()) {
        go ||= value === 'go';
        back ||= value === 'brake';
        left ||= value === 'left';
        right ||= value === 'right';
        park ||= value === 'park';
      }
      command.steer = left || right ? Number(right) - Number(left) : axis;
      command.handBrake = park || (go && back);
      command.throttle = command.handBrake ? 0 : Number(go) - Number(back);
      return command;
    },
  };
}
export function bindDriver($, actions, signal) {
  const input = driveInput(),
    stick = $('steering'),
    knob = $('steerKnob');
  let pointer = null,
    center = 0,
    radius = 1;
  const listen = (el, event, handler) => el.addEventListener(event, handler, {signal});
  function move(e) {
    if (e.pointerId !== pointer) return;
    const deflection = Math.max(-1, Math.min(1, (e.clientX - center) / radius));
    input.axis(Math.abs(deflection) < 0.06 ? 0 : deflection);
    knob.style.transform = `translateX(${deflection * radius}px)`;
  }
  function release(e) {
    input.held.delete(e.pointerId);
    if (pointer === e.pointerId) {
      pointer = null;
      input.axis(0);
      knob.style.transform = '';
    }
  }
  function clear() {
    input.clear();
    pointer = null;
    knob.style.transform = '';
    actions.endLook();
  }
  for (const id of ['steering', 'go', 'brake', 'park']) {
    const el = $(id);
    listen(el, 'pointerdown', (e) => {
      e.preventDefault();
      if (el === stick && pointer !== null) return;
      el.setPointerCapture(e.pointerId);
      if (el !== stick) input.held.set(e.pointerId, id);
      else {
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
    } else if (!e.repeat) actions[e.code]?.();
  });
  listen(window, 'keyup', (e) => input.held.delete(e.code));
  return {read: input.read, clear};
}
