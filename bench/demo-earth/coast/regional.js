import {DataTexture, LinearFilter, RedFormat} from 'three';
import {GRID, SIDE} from '../france/grid.js';
import {coastMask} from './waterline.js';

export const REGION_ZOOM = 12;
// Upper end of the sea-level blend in the live terrain material, in metres.
export const SEA_BLEND_TOP = 2.2;

// A single regional DEM spans 4x4 middle or 16x16 fine pages. Only veto
// provisional ocean where the surrounding DEM samples all agree on land.
// Leave a cell around open water and missing data to the existing coast rule.
export function inlandMask(dem) {
  if (dem.min >= SEA_BLEND_TOP || dem.max <= 0) return null;
  const mask = coastMask(dem, null);
  const inland = new Uint8Array(mask.length).fill(255);
  for (let k = 0; k < mask.length; k++) {
    if (mask[k] === 2) continue;
    const x = k % SIDE;
    const left = x === 0 ? 0 : -1;
    const right = x === GRID ? 1 : 2;
    for (let row = k - SIDE; row <= k + SIDE; row += SIDE) {
      if (row >= 0 && row < mask.length) inland.fill(0, row + left, row + right);
    }
  }
  return inland;
}

export function regionalTexture(dem) {
  const inland = inlandMask(dem);
  if (!inland) return null;
  const texture = new DataTexture(inland, SIDE, SIDE, RedFormat);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Borrow the otherwise unused shelf sampler. Only the regional view owns
// this texture. A child always uploads its detailed shelf into a private one.
export function bindRegionalWater(p, region) {
  const {uniforms: m, shelf} = p.view;
  const uv = m.inlandUV.value;
  if (shelf) {
    uv.z = 0;
    return;
  }
  const map = region?.inland ?? null;
  m.shoalMap.value = map;
  if (!map) {
    uv.z = 0;
    return;
  }
  const n = 2 ** (p.z - REGION_ZOOM);
  uv.set((p.x % n) / n, (p.y % n) / n, 1 / n);
}
