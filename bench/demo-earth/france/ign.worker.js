import {heights} from './grid.js';
import {features} from './vectors.js';
import {inherit} from './world.js';
import {decodeRaster} from './raster.js';
self.onmessage = async ({data: {ticket, t, kind, bytes, dem}}) => {
  try {
    let value;
    if (kind === 'inherit') value = inherit(t, dem);
    else if (kind === 'dem') {
      value = heights(bytes);
      if (t.z <= 14 && value.missing) throw Error('Incomplete regional DEM');
    } else if (kind === 'map' || kind === 'osm') value = features(bytes, t, dem, kind === 'osm');
    else value = await decodeRaster(t, kind, bytes);
    const transfers = Object.values(value)
      .filter((a) => ArrayBuffer.isView(a))
      .map((a) => a.buffer);
    if (value.image) transfers.push(value.image);
    postMessage({ticket, value}, transfers);
  } catch (e) {
    postMessage({ticket, error: e.message});
  }
};
