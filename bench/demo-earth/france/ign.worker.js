import {heights} from './grid.js';
import {features} from './vectors.js';
self.onmessage = async ({data: {ticket, t, k, bytes, dem}}) => {
  try {
    let value;
    if (k === 'rgb') {
      const image = await createImageBitmap(new Blob([bytes], {type: 'image/jpeg'}));
      const width = t.z === 12 ? 258 : 514;
      if (image.width !== width || image.height !== width) {
        image.close();
        throw Error('Photo dimensions');
      }
      const ctx = new OffscreenCanvas(8, 8).getContext('2d');
      ctx.drawImage(image, 0, 0, 8, 8);
      const pix = ctx.getImageData(0, 0, 8, 8).data.filter((_, i) => i % 4 !== 3);
      if (Math.min(...pix) > 250 || Math.max(...pix) < 5) {
        image.close();
        throw Error('Empty image');
      }
      value = {image};
    } else value = k === 'dem' ? heights(bytes) : features(bytes, t, dem);
    const transfers = Object.values(value)
      .filter((a) => ArrayBuffer.isView(a))
      .map((a) => a.buffer);
    if (value.image) transfers.push(value.image);
    postMessage({ticket, value}, transfers);
  } catch (e) {
    postMessage({ticket, error: e.message});
  }
};
