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
