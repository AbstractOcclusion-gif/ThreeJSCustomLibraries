import {MathUtils} from 'three';

// Speeds are metres per second. Aircraft share the same lens but reach
// different parts of its range at their respective cruising speeds.
const profiles = {
  jet: [60, 500, 1, 150, 0.46],
  cessna: [21, 78, 0.96, 56, 0.68],
  helicopter: [9, 73, 0.55],
  drone: [4, 35, 0.42],
  ufo: [10, 145, 0.74],
};
export const lensSettings = {mode: 'speed', strength: 0.7};
const radians = Math.PI / 180;
const narrowDegrees = 12;
const extraDistance = 0.45;

export function createChase() {
  return {amount: 0, scale: 1, fov: 52, blur: 0, speed: 0};
}

// Each flight owns a separate easing state. Camera changes never write to sim.
// Compensate for lens magnification before adding distance.
export function updateChase(
  lens, kind, velocity, dt, enabled, baseFov = 52, settings = lensSettings, preview = false,
) {
  const [start, full, max, cruise, atCruise] = profiles[kind] ?? profiles.cessna;
  const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
  const target = cruise
    ? atCruise * MathUtils.smoothstep(speed, start, cruise) +
      (max - atCruise) * MathUtils.smoothstep(speed, cruise, full)
    : max * MathUtils.smoothstep(speed, start, full);
  const live = enabled && settings.mode !== 'classic';
  lens.speed = speed;
  if (!live) lens.amount = 0;
  else if (preview) lens.amount = target;
  else lens.amount = MathUtils.damp(
    lens.amount, target, target > lens.amount ? 3.8 : 4.2, MathUtils.clamp(dt, 0, 0.12),
  );
  const plane = kind === 'jet' || kind === 'cessna';
  lens.fov = baseFov - (plane ? narrowDegrees : 10) * lens.amount;
  const zoom = Math.tan(baseFov * radians / 2) / Math.tan(lens.fov * radians / 2);
  lens.scale = plane ? zoom * (1 + extraDistance * lens.amount) : 1 + 0.37 * lens.amount;
  lens.blur = settings.mode === 'speed' && speed > start && (dt > 0 || preview)
    ? settings.strength * lens.amount : 0;
  return lens;
}

// Preserve the aircraft's vertical screen position during the lens change.
export function frameTilt(aim, elevation, fov) {
  if (fov === 52) return aim;
  return (
    -elevation +
    Math.atan((Math.tan(aim + elevation) * Math.tan((fov * radians) / 2)) / Math.tan(26 * radians))
  );
}

export function bindChase(signal, refresh) {
  const select = document.getElementById('chaseMode');
  const strength = document.getElementById('edgeStrength');
  const shortcut = document.getElementById('chaseToggle');
  const readout = document.getElementById('edgeValue');
  let comparison = 'speed';
  function sync() {
    if (select.value !== 'classic') comparison = select.value;
    lensSettings.mode = select.value;
    lensSettings.strength = Number(strength.value) / 100;
    readout.textContent = strength.value + '%';
    strength.disabled = select.value !== 'speed';
    shortcut.textContent = {classic: 'Classic', chase: 'Chase', speed: 'Speed'}[select.value];
    shortcut.classList.toggle('on', select.value !== 'classic');
    shortcut.setAttribute('aria-label', 'Chase camera · ' + shortcut.textContent + ' · tap to compare');
    refresh?.();
  }
  select.addEventListener('change', sync, {signal});
  strength.addEventListener('input', sync, {signal});
  shortcut.addEventListener(
    'click',
    () => {
      select.value = select.value === 'classic' ? comparison : 'classic';
      sync();
    },
    {signal},
  );
  sync();
}
