import {DataTexture, RepeatWrapping, LinearMipmapLinearFilter, LinearFilter, MathUtils} from 'three';
// Vertical optical depth for the orbital view. Sample the same 40 m ranked
// cells that Flyby marches in 3D below. The atmosphere advects both in metres.
export const CUMULUS_CUT = 1.41;
export function cloudColumns({data, width, height, depth}, cut = CUMULUS_CUT) {
  const size = width * height,
    rgba = new Uint8Array(size * 4);
  // Store the visible height and a deterministic noise channel in the
  // two unused bytes. One mip pyramid serves both the deck and its shadow.
  let seed = 3759;
  for (let i = 0; i < size; i++) {
    let sky = 1,
      top = 0,
      light = 0;
    for (let k = depth - 1; k >= 0 && sky > 0.01; k--) {
      const a = 4 * (i + k * size);
      const d = data[a] * (1030 / 255) - 720 - cut;
      if (d <= -38) continue;
      const mass = MathUtils.smoothstep(d, -38, 109);
      const absorbed = sky * (1 - Math.exp(-mass * 0.5));
      light += absorbed * (0.25 + (0.35 * k) / depth + (0.4 * data[a + 2]) / 255);
      top += (absorbed * k) / depth;
      sky -= absorbed;
    }
    rgba[4 * i] = Math.round(255 * Math.sqrt(1 - sky));
    rgba[4 * i + 1] = Math.round(255 * light);
    rgba[4 * i + 2] = Math.round(255 * top);
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    rgba[4 * i + 3] = seed >>> 24;
  }
  const texture = new DataTexture(rgba, width, height);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
