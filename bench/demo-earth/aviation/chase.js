import {MathUtils} from 'three';

// Speeds are metres per second. Aircraft share the same lens but reach
// different parts of its range at their respective cruising speeds.
const profiles = {
  jet: [65, 500, 1],
  cessna: [20, 77, 0.62],
  helicopter: [9, 73, 0.55],
  drone: [4, 35, 0.42],
  ufo: [10, 145, 0.74],
};
export const lensSettings = {mode: 'speed', strength: 0.7};
const radians = Math.PI / 180;
const pullback = 0.37;
const narrowDegrees = 10;

export function createChase() {
  return {amount: 0, scale: 1, fov: 52, blur: 0, speed: 0};
}

// Each flight owns a separate easing state. Camera changes never write to sim.
// Ease the angle and boom together so the subject stays close to its original size.
export function updateChase(lens, kind, velocity, dt, enabled, baseFov = 52, settings = lensSettings) {
  const [start, full, max] = profiles[kind] ?? profiles.cessna;
  const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
  const target = max * MathUtils.smoothstep(speed, start, full);
  const live = enabled && settings.mode !== 'classic';
  lens.speed = speed;
  lens.amount = live
    ? MathUtils.damp(lens.amount, target, target > lens.amount ? 2.8 : 4.2, MathUtils.clamp(dt, 0, 0.12))
    : 0;
  lens.scale = 1 + pullback * lens.amount;
  lens.fov = baseFov - narrowDegrees * lens.amount;
  lens.blur = settings.mode === 'speed' && speed > start && dt > 0 ? settings.strength * lens.amount : 0;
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

export function bindChase(signal) {
  const select = document.getElementById('chaseMode');
  const strength = document.getElementById('edgeStrength');
  const shortcut = document.getElementById('chaseToggle');
  const readout = document.getElementById('edgeValue');
  function sync() {
    lensSettings.mode = select.value;
    lensSettings.strength = Number(strength.value) / 100;
    readout.textContent = strength.value + '%';
    strength.disabled = select.value !== 'speed';
    shortcut.textContent = {classic: 'Classic', chase: 'Chase', speed: 'Speed'}[select.value];
    shortcut.classList.toggle('on', select.value !== 'classic');
    shortcut.setAttribute('aria-label', 'Chase camera · ' + shortcut.textContent + ' · tap to change');
  }
  select.addEventListener('change', sync, {signal});
  strength.addEventListener('input', sync, {signal});
  shortcut.addEventListener(
    'click',
    () => {
      select.selectedIndex = (select.selectedIndex + 1) % select.options.length;
      sync();
    },
    {signal},
  );
  sync();
}
