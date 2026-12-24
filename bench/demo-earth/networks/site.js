import {attachShelf, carveShelf} from '../coast/relief.js';
import {portbou} from '../survey/portbou.js';
import * as T from 'three';
import {loadPacked} from '../../demo-flyby/coast.js';
import {createStructures} from './structures.js';
import {networkGLSL} from './surface.js';

export const loadCuts = () => loadPacked(new URL('../maps/cuts.gz', import.meta.url));
export async function collioureNetworks(survey) {
  const [field, packed, cuts, relief, strip] = await Promise.all([
    loadPacked(new URL('../maps/networks.gz', import.meta.url)),
    loadPacked(new URL('../maps/structures.gz', import.meta.url)),
    loadCuts(),
    loadPacked(new URL('../maps/shallows.gz', import.meta.url)),
    loadPacked(new URL('../maps/portbou.gz', import.meta.url)),
  ]);
  const depth = new Uint8Array(relief);
  let shelf;
  const port = portbou(strip);
  const features = JSON.parse(new TextDecoder().decode(packed));
  const data = new Uint8Array(field),
    size = 2048;
  if (data.length !== size * size * 4) throw Error('Incorrect Collioure field');
  const atlas = new T.DataTexture(data, size, size);
  atlas.magFilter = T.LinearFilter;
  atlas.minFilter = T.LinearMipmapLinearFilter;
  atlas.generateMipmaps = true;
  atlas.needsUpdate = true;
  const uniforms = {
    corridors: {value: atlas},
    routeTime: {value: 0},
    visibleNetworks: {value: new T.Vector3(1, 1, 1)},
  };
  const options = ['showRoads', 'showRivers', 'rainBeds', 'showSpans', 'showPower'].map((k) =>
    document.getElementById(k),
  );
  const sync = () =>
    uniforms.visibleNetworks.value.set(+options[0].checked, +options[1].checked, +options[2].checked);
  // Share each map layer between the globe, local practice and streamed flights.
  const bindings = [
    ['bayRoads', options[0]],
    ['bayRivers', options[1]],
    ['bayBridges', options[3]],
    ['worldRoads', options[0]],
    ['worldRivers', options[1]],
    ['routes', options[0]],
    ['homeWater', options[1]],
  ].map(([key, primary]) => {
    const alias = document.getElementById(key);
    const change = () => {
      // Notify the coast buttons as well as the other checkboxes.
      primary.checked = alias.checked;
      primary.dispatchEvent(new Event('change'));
    };
    alias.addEventListener('change', change);
    return {primary, alias, change};
  });
  const apply = () => {
    for (const {primary, alias} of bindings) alias.checked = primary.checked;
    sync();
  };
  apply();
  for (const input of options) input.onchange = apply;
  return {
    cuts,
    shore(scene) {
      port.attach(scene);
      shelf = attachShelf(scene, depth, uniforms.routeTime);
    },
    get shelf() {
      return shelf;
    },
    uniforms,
    glsl: networkGLSL,
    attach(scene, world, shared, light) {
      const original = carveShelf(world.heightAt, depth);
      world.heightAt = original;
      if (survey) world.heightAt = (x, z) => port.sample(x, z, original(x, z));
      const canopy = world.canopy;
      world.canopy = (x, z) => {
        if (z > 9500 && world.heightAt(x, z) < 2) return 0;
        const i = Math.floor(((x + 4000) * size) / 8000),
          j = Math.floor(((z + 3000) * size) / 8000);
        if (i >= 0 && i < size && j >= 0 && j < size) {
          const k = (i + j * size) * 4;
          if (Math.min(data[k], data[k + 1]) < 204) return 0;
        }
        return canopy(x, z);
      };
      const structures = createStructures(scene, features, world.heightAt, shared, light);
      return {
        height(x, z) {
          const deck = options[3].checked ? structures.lookup.surfaceAt(x, z) : null;
          return Math.max(world.heightAt(x, z), deck ?? -Infinity);
        },
        update(camera, dt) {
          uniforms.routeTime.value += dt;
          structures.update(camera, options[3].checked, options[4].checked);
        },
        dispose() {
          structures.dispose();
          shelf?.dispose();
          atlas.dispose();
          for (const {alias, change} of bindings) alias.removeEventListener('change', change);
          for (const input of options) input.onchange = null;
        },
      };
    },
  };
}
