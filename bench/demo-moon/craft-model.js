import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {prepareVehicle, sources} from '../demo-flyby/fleet.js';
import {finishHull, standInHull} from './hull.js';

const TRIM_GLOW = 3.2;   // its running lights outshine sunlit ground, so the post effects give them their glow

// The UFO where its private model is on hand, a plain saucer of the same size otherwise.
// One craft, finished, for both worlds of the page: each puts it in its own scene when it draws it.
let once = null;
export const loadCraft = () => (once ??= load().then(({craft, original}) => {
  finishHull(craft.model);
  craft.model.traverse((m) => m.userData.trim && m.material.color.multiplyScalar(TRIM_GLOW));
  return {craft, original};
}));
async function load() {
  if (sources.ufo)
    try {
      const response = await fetch(sources.ufo);
      // The development server answers a missing file with a page.
      if (response.ok && !response.headers.get('content-type')?.includes('html'))
        return {craft: prepareVehicle('ufo', await new GLTFLoader().parseAsync(await response.arrayBuffer(), '')), original: true};
    } catch (error) {
      console.warn('UFO model: ' + error.message);
    }
  return {craft: prepareVehicle('ufo', standInHull()), original: false};
}
