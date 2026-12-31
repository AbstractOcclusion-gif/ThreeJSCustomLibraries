// The player's hands and feet: the keyboard, or on a touch screen the kit's stick and buttons, turned into the
// vehicle tool's input. A held key turns the wheel progressively; the stick steers by how far it is pushed.
import {createTouchControls} from '../kit/touch-controls.js';
import {STEER_RATE} from './settings.js';

const KEYS = {KeyW: ['throttle', 1], ArrowUp: ['throttle', 1], KeyS: ['throttle', -1], ArrowDown: ['throttle', -1],
 KeyA: ['steer', -1], ArrowLeft: ['steer', -1], KeyD: ['steer', 1], ArrowRight: ['steer', 1]};
const HANDBRAKE = 'Space', RESCUE = 'KeyR';
const BUTTONS = [{id: 'gas', label: 'Gas', code: 'KeyW'}, {id: 'brake', label: 'Brake', code: 'KeyS'},
 {id: 'drift', label: 'Drift', code: HANDBRAKE}, {id: 'rescue', label: '↺', code: RESCUE, row: 'top'}];

// onRescue(): the player asks to be put back on the road.
export function createPlayerControls({onRescue}) {
 const keys = new Set(), input = {throttle: 0, steer: 0, handBrake: false};
 const press = code => { if (!keys.has(code) && code === RESCUE) onRescue(); keys.add(code); };
 const release = code => keys.delete(code);
 const touch = createTouchControls({buttons: BUTTONS, onPress: press, onRelease: release});
 function keydown(event) {
  if (!KEYS[event.code] && event.code !== HANDBRAKE && event.code !== RESCUE) return;
  if (event.target.closest?.('button, input, textarea, select, [contenteditable]')) return;
  event.preventDefault();
  press(event.code);
 }
 const keyup = event => release(event.code), blur = () => keys.clear();
 addEventListener('keydown', keydown); addEventListener('keyup', keyup); addEventListener('blur', blur);
 return {
  touch: touch.active,
  // The input for a step of `dt` s.
  read(dt) {
   let throttle = 0, wheel = 0;
   for (const key of keys) { const axis = KEYS[key]; if (axis?.[0] === 'throttle') throttle += axis[1]; else if (axis) wheel += axis[1]; }
   input.throttle = Math.max(-1, Math.min(1, throttle));
   // The stick's x points to the left; the vehicle steers right with a positive input.
   if (touch.active && touch.move.x) input.steer = -touch.move.x;
   else input.steer += Math.max(-STEER_RATE * dt, Math.min(STEER_RATE * dt, Math.max(-1, Math.min(1, wheel)) - input.steer));
   input.handBrake = keys.has(HANDBRAKE);
   return input;
  },
  dispose() { removeEventListener('keydown', keydown); removeEventListener('keyup', keyup); removeEventListener('blur', blur); touch.dispose(); },
 };
}
