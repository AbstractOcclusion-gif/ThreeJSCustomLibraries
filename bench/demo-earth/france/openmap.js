import {classifyRings} from '@mapbox/vector-tile';
// OpenMapTiles may group thousands of polygons sharing one render height.
// Sample groups by a stable spatial hash within a worker budget.
function polygons(layer, accept, limit) {
  const result = [];
  for (let i = 0; i < Math.min(layer?.length || 0, 4096); i++) {
    const feature = layer.feature(i);
    if (feature.type !== 3 || !accept(feature.properties)) continue;
    for (const rings of classifyRings(feature.loadGeometry())) {
      const outer = rings[0];
      if (!outer || outer.length < 4 || outer.length > limit) continue;
      const a = outer[0],
        b = outer[2];
      const hash = (Math.imul(a.x, 73856093) ^ Math.imul(a.y, 19349663) ^ Math.imul(b.y, 83492791)) >>> 0;
      result.push({rings, extent: feature.extent, properties: feature.properties, parentId:feature.id, hash});
      if (result.length >= 24000) return result;
    }
  }
  return result;
}
function layer(items, building) {
  return {
    length: items.length,
    feature(i) {
      const {rings, extent, properties: p, hash} = items[i];
      const properties = building
        ? {cleabs: i + 1, fid: hash, parentId:items[i].parentId, hauteur: Number(p.render_height), usage_1: 'Mapped'}
        : {nature: 'bois'};
      return {extent, properties, loadGeometry: () => rings};
    },
  };
}
export function localLayers(layers) {
  const buildings = polygons(layers.building, (p) => !(p.render_min_height > 0), 96);
  buildings.sort((a, b) => a.hash - b.hash);
  const woods = polygons(layers.landcover, (p) => p.class === 'wood', 3500);
  return {batiment: layer(buildings, true), zone_de_vegetation: layer(woods, false)};
}
