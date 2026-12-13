// Steering for the page's critter: the arrow keys or WASD, E to dig, R to drop it again; on a touch screen the
// bench's stick and a Dig and a Drop button.
import {createTouchControls} from '../kit/touch-controls.js';

const KEYS = Object.freeze({left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS']});
const DROP = 'KeyR', DIG = 'KeyE';

// critter: {drive: {x, y, dig}, drop()}. Returns {update() (once per frame: writes critter.drive), dispose()}.
export function createCritterInput(critter,{jump=false}={}) {
  const held = new Set();
  const press = code => { if (code === DROP) critter.drop(); else held.add(code); };
  const release = code => held.delete(code);
  const down = event => { if(event.target?.matches?.('input,select,textarea,button,[contenteditable=true]'))return;if(jump&&event.code==='Space')event.preventDefault();if (!event.repeat) press(event.code); }, up = event => release(event.code), blur = () => held.clear();
  addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('blur', blur);
  const touch = createTouchControls({buttons: [{id: 'dig', label: 'Dig', code: DIG}, {id: 'drop', label: 'Drop', code: DROP},...(jump?[{id:'jump',label:'Jump',code:'Space'}]:[])], onPress: press, onRelease: release});
  const axis = (plus, minus) => Number(plus.some(code => held.has(code))) - Number(minus.some(code => held.has(code)));
  return {
    update() {
      // The stick's x grows to the left of the screen, its y up it.
      critter.drive.x = Math.max(-1, Math.min(1, axis(KEYS.right, KEYS.left) - touch.move.x));
      critter.drive.dig = held.has(DIG);
      critter.drive.jump=jump&&held.has('Space');
      critter.drive.y = Math.max(-1, Math.min(1, axis(KEYS.up, KEYS.down) + touch.move.y));
    },
    dispose() { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', blur); touch.dispose(); },
  };
}
