// The noise of the Sun three times over, for places that need three numbers at once: one look instead of three.
import {Data3DTexture, RGBAFormat} from 'three';

const SHIFTS = [[0, 0, 0], [10, 3, 21], [21, 13, 6]];   // texels: so that the three have nothing to do with each other

// noise: createNoiseVolume(). red: as it is; green and blue: with its axes swapped round and shifted.
export function createBendNoise(noise) {
  const {data, width: size} = noise.image, out = new Uint8Array(size ** 3 * 4);
  for (let z = 0, i = 0; z < size; z++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
    [[x, y, z], [z, x, y], [y, z, x]].forEach((at, k) => {
      const [a, b, c] = at.map((value, axis) => (value + SHIFTS[k][axis]) % size);
      out[i + k] = data[(c * size + b) * size + a];
    });
    out[i + 3] = 255;
  }
  const texture = new Data3DTexture(out, size, size, size);
  texture.format = RGBAFormat;
  for (const name of ['wrapS', 'wrapT', 'wrapR', 'minFilter', 'magFilter']) texture[name] = noise[name];
  texture.needsUpdate = true;
  return texture;
}
