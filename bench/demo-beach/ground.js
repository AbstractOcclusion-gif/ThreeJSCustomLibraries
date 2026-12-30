// The ground of the bay: the terrain module's rings and sand, wetted by the sea.
import {createSurfaceWeather} from '../../src/surface/index.js';
import {applyShoreGround, createSandLook, createTerrainAppearance, createTerrainClipmap, createTerrainMaterial} from '../../src/terrain/index.js';
import {WORLD_APPEARANCE, WORLD_BAKE} from '../kit/world-settings.js';
import {loadTerrainPalette} from '../terrain/textures.js';
import {RINGS} from './layout.js';

const SAND = Object.freeze({color: '#dcc59a', rippleHeading: 80, rippleHeight: .8, variation: .4});

// sea: the ocean's shoreBinding, after setShore.
export async function createBeachGround({scene, renderer, world, sea}) {
  const {textures, missing} = await loadTerrainPalette(renderer, world.palette);
  const appearance = createTerrainAppearance(), sandLook = createSandLook(), weather = createSurfaceWeather();
  for (const [key, value] of Object.entries(WORLD_APPEARANCE)) appearance[key].value = value;
  appearance.shoreWidth.value = 0;   // its own still waterline gives way to the waves
  sandLook.color.value.set(SAND.color);
  for (const key of ['rippleHeading', 'rippleHeight', 'variation']) sandLook[key].value = SAND[key];
  const {perFrame, ...rings} = RINGS;
  const clipmap = createTerrainClipmap({world, ...rings, ...WORLD_BAKE, createMaterial: field => applyShoreGround(createTerrainMaterial({}, {
    field, palette: {...world.palette, means: textures.means}, layerArray: textures.layerArray, detailNormal: textures.detail, appearance, sandLook, weather}), sea)});
  scene.add(clipmap.group);
  return {
    clipmap, appearance, sandLook, weather, missing,
    update(dt, focus, precipitation) {
      weather.update(dt, precipitation);
      clipmap.update(focus.x, focus.z, perFrame);
    },
    dispose() {
      scene.remove(clipmap.group);
      clipmap.dispose();
      for (const texture of Object.values(textures)) texture?.dispose?.();
    },
  };
}
