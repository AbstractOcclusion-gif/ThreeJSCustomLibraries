import {DataTexture, LinearFilter, Vector2, Vector3, Vector4} from 'three';
import {TILE} from './format.js';
export const SLOTS = 12;
export const DETAIL_ROWS = 3;
export const MAX_PAGES = 144;
export function bindings() {
  return {
    packHeight: {value: new Vector2()},
    packUp: {value: new Vector3()},
    packEast: {value: new Vector3()},
    packSouth: {value: new Vector3()},
    packRect: {value: new Vector4()},
    packMix: {value: 0},
    packHere: {value: 0},
    packShape: {value: new Vector4(1, 1, 256, 4)},
    packSlots: {value: new Float32Array(MAX_PAGES)},
    packOptions: {value: new Vector4()},
    packMap: {value: null},
  };
}
export function makeAtlas(root) {
  const side = Math.sqrt(root.h.length),
    width = Math.max(2 * side, TILE * 4),
    base = DETAIL_ROWS * TILE;
  // Put the half-resolution normal level to the right of the page cache.
  const height = base + side,
    bytes = new Uint8Array(width * height * 4);
  const map = new DataTexture(bytes, width, height);
  map.magFilter = map.minFilter = LinearFilter;
  function copy(src, x, y, n) {
    for (let j = 0; j < n; j++) bytes.set(src.subarray(4 * j * n, 4 * (j + 1) * n), 4 * ((y + j) * width + x));
  }
  copy(root.pixels, 0, base, side);
  copy(root.fine, side, base, side);
  // Small ETS1 maps need another strip under the root. Use two empty
  // slots in the last detail row instead, reserved by capacity().
  const coarseX = side === 256 ? 2 * TILE : 4 * TILE;
  copy(root.coarse, coarseX, side === 256 ? 2 * TILE : 0, side / 2);
  map.needsUpdate = true;
  return {
    map,
    shape: new Vector4(width, height, side, side / 64),
    put(slot, pixels, renderer) {
      const origin = new Vector2((slot % 4) * TILE, Math.floor(slot / 4) * TILE);
      copy(pixels, origin.x, origin.y, TILE);
      const patch = new DataTexture(pixels, TILE, TILE);
      renderer.copyTextureToTexture(patch, map, null, origin, 0, 0);
      patch.dispose();
    },
  };
}
