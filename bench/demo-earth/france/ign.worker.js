import {gradePage} from './road-grade.js';
import {buildShelf, coastMask} from '../coast/shelf.js';
import {heights} from './grid.js';
import {features} from './vectors.js';
import {inherit} from './world.js';
import {decodeRaster} from './raster.js';
import {decodeRivers} from '../networks/region.js';
self.onmessage = async ({data: {ticket, t, kind, bytes, dem, coast}}) => {
  const timing = {},
    start = performance.now();
  try {
    let value;
    if (kind === 'roadGrade') value = gradePage(t);
    else if (kind === 'waterline') {
      value = {mask: coastMask(t.dem, t.ocean, t.pixels, t.step, t.fresh)};
      timing.shelf = performance.now() - start;
    } else if (kind === 'shelf') {
      value = buildShelf(t);
      timing.shelf = performance.now() - start;
    } else if (kind === 'inherit') value = inherit(t, dem);
    else if (kind === 'dem') {
      value = heights(bytes);
      if (t.z <= 14 && value.missing) throw Error('Incomplete regional DEM');
    } else if (kind === 'map' || kind === 'osm') value = features(bytes, t, dem, kind === 'osm');
    else if (kind === 'hydro' || kind === 'osmRivers') value = {mask: decodeRivers(bytes, t, kind === 'osmRivers')};
    else value = await decodeRaster(t, kind, bytes, timing, coast);
    const transfers = Object.values(value)
      .filter((a) => ArrayBuffer.isView(a))
      .map((a) => a.buffer);
    if (value.image) transfers.push(value.image);
    timing.worker = performance.now() - start;
    postMessage({ticket, value, timing}, transfers);
  } catch (e) {
    postMessage({ticket, timing, error: e.message});
  }
};
