// The light both levels share: the kit's cascaded sun shadows on every lit surface that takes them (the road, the
// cars, the ground), found again now and then as the scene grows, with the weather's cloud shadows where it has them.
import {createSunShadows} from '../../src/lighting/index.js';
import {createShadowReceivers} from '../kit/shadow-receivers.js';
import {SHADOW_SCAN_SECONDS} from './settings.js';

// distance: m from the camera the shadows reach. weatherView: optional, the weather's Three view.
export function createRaceLight({renderer, scene, weatherView, distance}) {
 const sunShadows = createSunShadows({renderer, distance}), receivers = createShadowReceivers(scene, sunShadows, weatherView);
 let sinceScan = Infinity, reach = distance;
 return {
  sunShadows,
  // How far the shadows reach now (m); 0 draws none, for a frame that cannot afford them.
  setDistance(metres) {
   reach = metres;
   sunShadows.set('strength', metres > 0 ? 1 : 0);
   if (metres > 0) sunShadows.set('distance', metres);
  },
  // Before the frame is drawn. sunDirection: toward the sun.
  render(dt, camera, sunDirection) {
   if ((sinceScan += dt) >= SHADOW_SCAN_SECONDS) { sinceScan = 0; receivers.update(); }
   if (reach > 0) sunShadows.render(scene, camera, sunDirection);
  },
  dispose() { receivers.dispose(); sunShadows.dispose(); },
 };
}
