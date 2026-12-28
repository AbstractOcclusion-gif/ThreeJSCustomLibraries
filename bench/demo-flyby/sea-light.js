import {DataTexture, LinearFilter, MathUtils, RepeatWrapping, RGBAFormat} from 'three';

// The first plane of the cloud cache is at cloud base. R looks straight
// up, G and B look towards the day and sunset suns. Resolve visibility
// before filtering so narrow breaks still transmit some sunlight.
const DAY_RADIUS = 2,
  SUNSET_RADIUS = 5; // 80 m cells, longer paths at low sun

// A sliding box with periodic edges. Transposing the output makes the
// next pass vertical. Two pairs give a tent filter without another buffer.
function blurRows(src, dst, size, radius) {
  const count = 2 * radius + 1;
  for (let y = 0; y < size; y++) {
    const row = y * size;
    let sum = 0;
    for (let i = -radius; i <= radius; i++) sum += src[row + ((size + i) % size)];
    for (let x = 0; x < size; x++) {
      dst[x * size + y] = sum / count;
      sum += src[row + ((x + radius + 1) % size)] - src[row + ((size + x - radius) % size)];
    }
  }
}

export function createSeaLight({data, width: size}) {
  const field = new Float32Array(size * size);
  const scratch = new Float32Array(field.length);
  const pixels = new Uint8Array(field.length * 4);
  const texture = new DataTexture(pixels, size, size, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = texture.magFilter = LinearFilter;
  let lastCut, lastFilter;
  function channel(source, cut, radius) {
    for (let i = 0; i < field.length; i++) {
      const rank = data[i * 4 + source] * (1030 / 255) - 720;
      field[i] = 1 - MathUtils.smoothstep(rank - cut, -26, 52);
    }
    for (let pass = 0; pass < (radius ? 2 : 0); pass++) {
      blurRows(field, scratch, size, radius);
      blurRows(scratch, field, size, radius);
    }
    for (let i = 0; i < field.length; i++) pixels[4 * i + source] = Math.round(field[i] * 255);
  }
  return {
    texture,
    update(cut, fine = false) {
      // Pack all three directions. Time and wind only change shader uniforms.
      if (lastCut === cut && fine === lastFilter) return;
      lastFilter = fine;
      channel(0, cut, fine ? 0 : DAY_RADIUS);
      channel(1, cut, fine ? 0 : DAY_RADIUS);
      channel(2, cut, fine ? 1 : SUNSET_RADIUS);
      lastCut = cut;
      texture.needsUpdate = true;
    },
  };
}
