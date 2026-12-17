// The basins of a water section, drawn together by ONE inland surface of the water module (createChannelSurface) as
// it is: one ripple field, one foam layer, one capture of what lies behind the water and one caustic map for all of
// them. Each basin is a ribbon (its open surface across the slab) and a face under the ribbon's front edge (the cut
// through its water); this only keeps those on the basins' levels.
// The surface knows one water level for its light: the highest basin's. Lower basins take their caustics as cast from
// up there: the pattern is the right one, a little displaced and dimmer.
import * as THREE from 'three';
// Import only the inland-water features we use. The water barrel also evaluates the glass asset URLs, which require a bundler-aware asset base.
import {createRipples} from '../../water/ripples.js';
import {sectionRippleOptions} from './ripple-profile.js';
import {createFoamLayer} from '../../water/foam-layer.js';
import {createFlowBake} from '../../water/flow-bake.js';
import {createChannelSurface,CHANNEL_OBSTACLE_COUNT} from '../../water/surface.js';

export const SECTION_VIEW_DEFAULTS = Object.freeze({
  cell: .1,          // m, a cell of the ripple field and a quad of the ribbons
  foamDetail: 2,     // foam cells per ripple cell, each way
  // m of ripple field in front of the cut: the water goes on where the cut took the ground away. Sunlight that enters
  // there still reaches the bed behind the cut, and the still cells at the field's edge stay clear of what is drawn.
  frontReach: 1.2,
  // Cells of the caustic grid per ripple cell along the field, and the most it may have a side: the one grid now
  // spans every basin, and a coarser one no longer shows a wake's small ripples in the light on the bed.
  causticDetail: 2, causticSegmentsMax: 360,
});
// Bed height given to the cut faces' vertices: far under them, so the surface's bed clip and bank foam leave them alone.
const UNCLIPPED = -1e4;
const RIPPLE_MARGIN = 1;   // cells of field past the basins' ends and the slab's back: the cells at a field's edge stay still

// basins: water-section basins. z: [back, front] of the slab (m). Returns {water (the channel surface), ripples,
// foamLayer, views: [{basin, ripples, foamLayer, contains(x), surfaceAt(x)}] (one per basin, sharing the field and the foam),
// update(dt, rippleStrength), render(seconds, settings), dispose()}.
export function createSectionView({renderer, scene, camera, sky, basins, z: [back, front], ...overrides}) {
  const {cell, foamDetail, frontReach, causticDetail, causticSegmentsMax} = {...SECTION_VIEW_DEFAULTS, ...overrides};
  const from = Math.min(...basins.map(basin => basin.x[0])), to = Math.max(...basins.map(basin => basin.x[1]));
  const rows = Math.max(1,Math.ceil((front - back) / cell)), dz=(front-back)/rows;
  const field = {origin: [from - RIPPLE_MARGIN * cell, back - RIPPLE_MARGIN * cell],
    size: [Math.round((to - from) / cell) + 2 * RIPPLE_MARGIN, rows + RIPPLE_MARGIN + Math.max(RIPPLE_MARGIN, Math.round(frontReach / cell))]};
  const ripples = createRipples({...field,cell,closed:overrides.closedRipples??false,...sectionRippleOptions(cell,overrides.rippleMode??'legacy')});
  const foamLayer = createFoamLayer({origin: field.origin, size: field.size.map(count => count * foamDetail), cell: cell / foamDetail});
  // The surface asks for a flow bake and its rocks; still water has neither, so the bake is never run.
  const flow = createFlowBake({origin: field.origin, size: [4, 4], cell});
  const obstacles = Array.from({length: CHANNEL_OBSTACLE_COUNT}, () => new THREE.Vector4());
  const water = createChannelSurface({renderer, scene, camera, sky, ripples, obstacles, flow, foamLayer, clipToBed: true, pondOptics: true,
    causticSegments: Math.min(causticSegmentsMax, Math.max(...field.size) * causticDetail)});

  // Per basin: a ribbon of (columns + 1) x (rows + 1) vertices, then its face: a top and a bottom vertex per column.
  const positions = [], normals = [], bedHeights = [], indices = [];
  const parts = basins.map(basin => {
    const columns = Math.max(1,Math.ceil((basin.x[1] - basin.x[0]) / cell)), dx=(basin.x[1]-basin.x[0])/columns, stride = columns + 1, start = positions.length / 3, face = start + stride * (rows + 1);
    const bed = Float32Array.from({length: stride}, (_, column) => basin.bedAt(basin.x[0] + column * dx));
    for (let row = 0; row <= rows; row++) for (let column = 0; column <= columns; column++) {
      const i = start + row * stride + column;
      positions.push(basin.x[0] + column * dx, 0, back + row * dz); normals.push(0, 1, 0); bedHeights.push(bed[column]);
      if (row < rows && column < columns) indices.push(i, i + stride, i + 1, i + 1, i + stride, i + stride + 1);
    }
    for (let column = 0; column <= columns; column++) for (const lower of [0, 1]) {
      const i = face + column * 2 + lower;
      positions.push(basin.x[0] + column * dx, 0, front); normals.push(0, 0, 1); bedHeights.push(UNCLIPPED);
      if (!lower && column < columns) indices.push(i + 1, i + 3, i, i + 3, i + 2, i);
    }
    return {basin, bed, columns, dx, stride, start, face};
  });
  const geometry = new THREE.BufferGeometry(), position = new THREE.Float32BufferAttribute(positions, 3), at = position.array;
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('bedHeight', new THREE.Float32BufferAttribute(bedHeights, 1));
  geometry.setAttribute('flow', new THREE.Float32BufferAttribute(new Float32Array(positions.length), 3));   // still water: no current, no bank
  geometry.setIndex(indices);
  water.surface.geometry.dispose();
  water.surface.geometry = geometry;
  water.surface.frustumCulled = false;   // its vertices move with the levels every frame

  // A basin stands level; a reach (running water) gives its own surface along x.
  const surfaceAt = (basin, x) => basin.surfaceAt ? basin.surfaceAt(x) : basin.level;
  const contains = (basin, x) => x >= basin.x[0] && x <= basin.x[1] && basin.bedAt(x) < surfaceAt(basin, x);
  let wetKey = '', wasRippling = false, placedAt = '';
  // The ripple field carries water where a basin's bed is under its level; told again only when a wet span changes.
  function maskWet() {
    let key = '';
    for (const {basin, bed, columns, dx} of parts) {
      for(let column=0;column<=columns;column++)key+=bed[column]<surfaceAt(basin,basin.x[0]+column*dx)?'1':'0';
      key+=';';
    }
    if (key === wetKey) return;
    wetKey = key;
    ripples.mask(x => basins.some(basin => contains(basin, x)));
  }
  // The mesh hangs from the highest level; each ribbon sits on its own basin's level and, while the field moves,
  // follows its ripples; each face hangs from its ribbon's front edge to the bed.
  function place(rippleStrength) {
    const rippling = ripples.active && rippleStrength > 0, levels = basins.map(basin => basin.level), key = levels.join(' ');
    // A surface with a swell moves on its own.
    if (key === placedAt && !rippling && !wasRippling && !basins.some(basin => basin.moving)) return;
    placedAt = key; wasRippling = rippling;
    const top = Math.max(...levels);
    water.surface.position.y = top;
    for (const {basin, bed, columns, stride, start, face} of parts) {
      for (let i = start; i < face; i++) at[i * 3 + 1] = surfaceAt(basin, at[i * 3]) - top + (rippling ? ripples.heightAt(at[i * 3], at[i * 3 + 2]) * rippleStrength : 0);
      for (let column = 0; column <= columns; column++) {
        const upper = face + column * 2, edge = at[(start + rows * stride + column) * 3 + 1];
        at[upper * 3 + 1] = edge;
        at[(upper + 1) * 3 + 1] = Math.min(edge, bed[column] - top);
      }
    }
    position.needsUpdate = true;
  }

  return {
    water, ripples, foamLayer,
    // The basins' beds changed shape (the soil was dug): read them again.
    reshape() {
      const bedHeight = geometry.attributes.bedHeight;
      for (const {basin, bed, columns, dx, stride, start} of parts) {
        for (let column = 0; column <= columns; column++) bed[column] = basin.bedAt(basin.x[0] + column * dx);
        for (let row = 0; row <= rows; row++) bedHeight.array.set(bed, start + row * stride);
      }
      bedHeight.needsUpdate = true;
      wetKey = placedAt = '';
    },
    views: basins.map(basin => ({basin, ripples, foamLayer, contains: x => contains(basin, x), surfaceAt: x => surfaceAt(basin, x)})),
    update(dt, rippleStrength) {
      maskWet();
      ripples.update(dt);
      foamLayer.update(dt);
      place(rippleStrength);
    },
    render(seconds, settings) { water.render(seconds, settings); },
    dispose() { water.dispose(); ripples.dispose(); foamLayer.dispose(); flow.dispose(); },
  };
}
