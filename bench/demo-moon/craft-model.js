import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {prepareVehicle, sources} from '../demo-flyby/fleet.js';
import {standInHull} from './hull.js';

// The UFO where its private model is on hand, a plain saucer of the same size otherwise.
export async function loadCraft() {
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
