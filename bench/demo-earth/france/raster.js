import {terrain} from './world.js';

export async function decodeRaster(t, kind, bytes) {
  const height = kind === 'terrarium';
  const image = await createImageBitmap(new Blob([bytes], {type: height ? 'image/png' : 'image/jpeg'}), {
    colorSpaceConversion: 'none',
  });
  let keep = false;
  try {
    const width = kind === 'rgb' ? (t.z === 12 ? 258 : 514) : 256;
    if (image.width !== width || image.height !== width) throw Error('Raster dimensions');
    const n = height ? 256 : 16;
    const ctx = new OffscreenCanvas(n, n).getContext('2d');
    ctx.drawImage(image, 0, 0, n, n);
    const pix = ctx.getImageData(0, 0, n, n).data;
    if (height) return terrain(pix);
    let empty = 0;
    for (let i = 0; i < pix.length; i += 4) {
      if (Math.min(pix[i], pix[i + 1], pix[i + 2]) > 250 || Math.max(pix[i], pix[i + 1], pix[i + 2]) < 5)
        empty++;
    }
    if (empty === n * n || (kind !== 'eox' && empty > n * n * 0.04)) throw Error('Empty image');
    keep = true;
    return {image};
  } finally {
    if (!keep) image.close();
  }
}
