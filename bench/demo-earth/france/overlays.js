import {coverage} from './world.js';
import {id} from './grid.js';
import {transfer} from './source.js';

const catalog = 'https://tiles.openfreemap.org/planet';
const versionPattern =
  /^https:\/\/tiles\.openfreemap\.org\/planet\/([a-z0-9_-]+)\/\{z\}\/\{x\}\/\{y\}\.pbf$/i;
let revision;
export async function overlayURL(t, signal) {
  if (!revision) {
    const {bytes} = await transfer(catalog, 'catalog', signal);
    const meta = JSON.parse(new TextDecoder().decode(bytes));
    const match = versionPattern.exec(meta.tiles?.[0]);
    if (!match || meta.maxzoom < 14) throw Error('Unknown overlay catalog');
    revision = match[1];
  }
  return catalog + '/' + revision + '/' + t.key + '.pbf';
}
// OpenFreeMap tiles have a dated address and are not kept in the local cache.
export const isOverlay = (kind) => kind === 'osm' || kind === 'osmRivers';
export const overlayKey = (x, y) => 'osm/' + id(14, x, y);
export function overlayRows(rows, enabled) {
  if (!enabled) return [];
  const selected = rows.filter(({t, k}) => t.z === 14 && k === 'dem' && coverage(t).name !== 'Fr').slice(0, 3);
  return selected.map(({t}, i) => ({
    t,
    k: 'map',
    kinds: ['osm'],
    cost: i ? 11 + i : 4.7,
    page: overlayKey(t.x, t.y),
  }));
}

const RIVERS_AFTER = 9.5, // cost: behind the elevation and the photographs of a cold start
  RIVERS_STEP = 1.6;
// Principal rivers for the wide tiles, from the light map of IGN or from OpenFreeMap.
export function riverRows(rows, {overlays, saver}) {
  if (saver) return [];
  return rows
    .filter(({t, k}) => t.z === 12 && k === 'dem')
    .map(({t}, i) => ({
      t,
      k: 'rivers',
      kinds: coverage(t).name === 'Fr' ? ['hydro'] : overlays ? ['osmRivers'] : [],
      cost: RIVERS_AFTER + RIVERS_STEP * i,
    }));
}
