import {PHOTO_SIDE} from './house-paint.js';
import {SIDE} from './grid.js';
import {coverage, terrain} from './world.js';
import {LOW, lowColours} from './harmony.js';

const CHECK = 16, // pixels along the side for the validity test
  TAPS = 4, // pixels along the side of a cell
  BLOCK = 8, // JPEG blocks: a gap in the coverage is flat white over whole ones, snow is not
  FLAT = 252,
  RINGING = 236, // of the blocks beside a gap
  MOSTLY = 0.97,
  // A large tile has no other photograph under its gaps, so it accepts few of them.
  GAPS = 0.04;

// The photograph with its gaps cut out, so that the regional one shows through.
export function cutGaps(pixels, side) {
  const blocks = Math.ceil(side / BLOCK),
    empty = new Uint8Array(blocks * blocks).fill(1),
    lowest = (i) => Math.min(pixels[i], pixels[i + 1], pixels[i + 2]);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++)
      if (lowest(4 * (y * side + x)) < FLAT)
        empty[Math.floor(y / BLOCK) * blocks + Math.floor(x / BLOCK)] = 0;
  let cut = 0;
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const bx = Math.floor(x / BLOCK),
        by = Math.floor(y / BLOCK),
        i = 4 * (y * side + x);
      let gap = empty[by * blocks + bx];
      if (!gap && lowest(i) >= RINGING)
        for (let b = Math.max(0, by - 1); b <= Math.min(blocks - 1, by + 1); b++)
          for (let a = Math.max(0, bx - 1); a <= Math.min(blocks - 1, bx + 1); a++)
            gap |= empty[b * blocks + a];
      if (!gap) continue;
      pixels.fill(0, i, i + 4);
      cut++;
    }
  return cut / (side * side);
}

export async function decodeRaster(t, kind, bytes, timing = {}, coast = false) {
  const start = performance.now();
  const height = kind === 'terrarium';
  let image = await createImageBitmap(new Blob([bytes], {type: height ? 'image/png' : 'image/jpeg'}), {
    colorSpaceConversion: 'none',
  });
  const decoded = performance.now();
  timing.bitmap = decoded - start;
  let keep = false,
    partial = false;
  try {
    const width = kind === 'rgb' ? (t.z === 12 ? 258 : 514) : 256;
    if (image.width !== width || image.height !== width) throw Error('Raster dimensions');
    const n = height ? 256 : CHECK;
    const ctx = new OffscreenCanvas(n, n).getContext('2d');
    ctx.drawImage(image, 0, 0, n, n);
    const pix = ctx.getImageData(0, 0, n, n).data;
    timing.readback = performance.now() - decoded;
    if (height) return terrain(pix);
    let empty = 0,
      black = 0;
    for (let i = 0; i < pix.length; i += 4) {
      if (Math.min(pix[i], pix[i + 1], pix[i + 2]) > 250) empty++;
      else if (Math.max(pix[i], pix[i + 1], pix[i + 2]) < 5) black++;
    }
    // Inside a country white is snow. Elsewhere it may be the end of the coverage.
    if (empty + black === n * n || (kind !== 'eox' && (black > n * n * GAPS || empty > n * n * MOSTLY)))
      throw Error('Empty image');
    if (kind !== 'eox' && empty && !coverage(t).whole) {
      const canvas = new OffscreenCanvas(width, width),
        full = canvas.getContext('2d');
      full.drawImage(image, 0, 0);
      const data = full.getImageData(0, 0, width, width),
        gaps = cutGaps(data.data, width);
      if (gaps > (t.z === 16 ? MOSTLY : GAPS)) throw Error('Empty image');
      if (gaps) {
        partial = true;
        full.putImageData(data, 0, 0);
        image.close();
        image = canvas.transferToImageBitmap();
      }
    }
    const cells = LOW[t.z];
    let low = null;
    if (cells) {
      const lowStart = performance.now();
      const side = cells * TAPS,
        small = new OffscreenCanvas(side, side).getContext('2d');
      small.imageSmoothingQuality = 'high';
      small.drawImage(image, 0, 0, side, side);
      low = lowColours(small.getImageData(0, 0, side, side).data, side, cells);
      timing.colour = performance.now() - lowStart;
    }
    let shelfPixels = null;
    if (coast && t.z >= 14) {
      const t0 = performance.now();
      try {
        shelfPixels = readShelf(image);
      } catch {
        /* use elevation only */
      }
      timing.shelfRead = performance.now() - t0;
    }
    let roofPixels=null;
    if(t.z===16 && kind==='rgb' && !partial){
      // Worker-only. Crop the one-pixel survey gutter before reducing.
      const ctx=new OffscreenCanvas(PHOTO_SIDE,PHOTO_SIDE).getContext('2d');
      ctx.drawImage(image,1,1,width-2,width-2,0,0,PHOTO_SIDE,PHOTO_SIDE);
      roofPixels=ctx.getImageData(0,0,PHOTO_SIDE,PHOTO_SIDE).data;
    }
    keep = true;
    return {image, low, partial, shelfPixels,roofPixels};
  } finally {
    if (!keep) image.close();
  }
}

// Downsample during decode before the renderer uploads the bitmap. Never
// clone a GPU-backed bitmap from the flight scene for a new neighbour.
function readShelf(image) {
  const ctx = new OffscreenCanvas(SIDE, SIDE).getContext('2d', {willReadFrequently: true});
  ctx.imageSmoothingQuality = 'high';
  const pad = image.width === 514 ? 1 : 0;
  const size = image.width - 2 * pad;
  const half = size / (2 * (SIDE - 1));
  ctx.drawImage(image, pad - half, pad - half, size + 2 * half, size + 2 * half, 0, 0, SIDE, SIDE);
  return ctx.getImageData(0, 0, SIDE, SIDE).data;
}
