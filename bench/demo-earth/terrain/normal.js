import {DataTexture, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter} from 'three';

// Pack tangent XY into the two spare channels of the aligned bump/roughness
// raster. Row zero faces north. Match the 21 metres per code in elevations.js.
export function bakeNormals(bytes, width, height) {
  const dy = (2 * Math.PI * 6371000) / width;
  const heightAt = (i) => Math.max(0, bytes[i] - 12) * 21;
  const pack = (x) => Math.round(x * 127 + 128);
  for (let y = 0; y < height; y++) {
    const stride = width * 4;
    const row = y * stride;
    const dx = dy * Math.max(0.13, Math.sin((Math.PI * (y + 0.5)) / height));
    for (let x = 0; x < width; x++) {
      const i = row + 4 * x;
      const east = heightAt(x === width - 1 ? row : i + 4),
        west = heightAt(x === 0 ? row + stride - 4 : i - 4);
      const north = heightAt(y ? i - stride : i),
        south = heightAt(y === height - 1 ? i : i + stride);
      const a = ((west - east) * 0.5) / dx,
        b = ((south - north) * 0.5) / dy;
      // Encode with headroom for small gradients after bilinear filtering.
      const inv = 6 / Math.sqrt(1 + 36 * (a * a + b * b));
      bytes[i + 2] = pack(a * inv);
      bytes[i + 3] = pack(b * inv);
    }
  }
  return bytes;
}
export function reliefTexture(image) {
  const {width, height} = image;
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  ctx.drawImage(image, 0, 0);
  const bytes = new Uint8Array(ctx.getImageData(0, 0, width, height).data.buffer);
  image.close();
  canvas.width = canvas.height = 1;
  const map = new DataTexture(bakeNormals(bytes, width, height), width, height);
  map.wrapS = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}
export function terrainHeights({data, width, height}) {
  const out = new Uint8Array(2048 * 1024);
  const scale = width / 2048;
  if (scale !== height / 1024 || ![1, 2].includes(scale)) throw Error('Incorrect Earth relief dimensions');
  for (let i = 0; i < out.length; i++) {
    const j = scale === 1 ? 4 * i : 8 * ((i >> 11) * width + (i & 2047));
    out[i] = scale === 1 ? data[j] : (data[j] + data[j + 4] + data[j + 4 * width] + data[j + 4 * width + 4] + 2) >> 2;
  }
  return out;
}
