// One basin of a water section, drawn with the water module's inland surface (createChannelSurface) as it is: the
// open surface as a ribbon across the slab, and the cut through the water as a face under its front edge. The
// surface's own ripple field, foam layer and optics do the rest; this only keeps the mesh on the basin's level.
import * as THREE from 'three';
import {createRipples, createFoamLayer, createFlowBake, createChannelSurface, CHANNEL_OBSTACLE_COUNT} from '../../src/water/index.js';

export const BASIN_VIEW_DEFAULTS = Object.freeze({
  cell: .1,          // m, a cell of the ripple field and a quad of the ribbon
  foamDetail: 2,     // foam cells per ripple cell, each way
  // m of ripple field in front of the cut: the water goes on where the cut took the ground away. Sunlight that enters
  // there still reaches the bed behind the cut, and the still cells at the field's edge stay clear of what is drawn.
  frontReach: 1.2,
});
// Bed height given to the cut face's vertices: far under it, so the surface's bed clip and bank foam leave the face alone.
const UNCLIPPED = -1e4;
const RIPPLE_MARGIN = 1;   // cells of field past the basin's ends and the slab's back: the cells at a field's edge stay still

// basin: a water-section basin. z: [back, front] of the slab (m). Returns {water (the channel surface), ripples,
// foamLayer, contains(x), update(dt, rippleStrength), render(seconds, settings), dispose()}.
export function createBasinView({renderer, scene, camera, sky, basin, z: [back, front], ...overrides}) {
  const {cell, foamDetail, frontReach} = {...BASIN_VIEW_DEFAULTS, ...overrides};
  const [from, to] = basin.x;
  const columns = Math.round((to - from) / cell), rows = Math.round((front - back) / cell);
  const field = {origin: [from - RIPPLE_MARGIN * cell, back - RIPPLE_MARGIN * cell],
    size: [columns + 2 * RIPPLE_MARGIN, rows + RIPPLE_MARGIN + Math.max(RIPPLE_MARGIN, Math.round(frontReach / cell))]};
  const ripples = createRipples({...field, cell});
  const foamLayer = createFoamLayer({origin: field.origin, size: field.size.map(count => count * foamDetail), cell: cell / foamDetail});
  // The surface asks for a flow bake and its rocks; still water has neither, so the bake is never run.
  const flow = createFlowBake({origin: field.origin, size: [4, 4], cell});
  const obstacles = Array.from({length: CHANNEL_OBSTACLE_COUNT}, () => new THREE.Vector4());
  const water = createChannelSurface({renderer, scene, camera, sky, ripples, obstacles, flow, foamLayer, clipToBed: true, pondOptics: true});

  // Ribbon: (columns + 1) x (rows + 1) vertices at the level; then the face: a top and a bottom vertex per column.
  const stride = columns + 1, ribbon = stride * (rows + 1), count = ribbon + 2 * stride;
  const positions = new Float32Array(count * 3), normals = new Float32Array(count * 3), bedHeights = new Float32Array(count);
  const bed = new Float32Array(stride), indices = [];
  for (let column = 0; column <= columns; column++) bed[column] = basin.bedAt(from + column * cell);
  for (let row = 0; row <= rows; row++) for (let column = 0; column <= columns; column++) {
    const i = row * stride + column;
    positions[i * 3] = from + column * cell; positions[i * 3 + 2] = back + row * cell;
    normals[i * 3 + 1] = 1; bedHeights[i] = bed[column];
    if (row < rows && column < columns) indices.push(i, i + stride, i + 1, i + 1, i + stride, i + stride + 1);
  }
  for (let column = 0; column <= columns; column++) for (const lower of [0, 1]) {
    const i = ribbon + column * 2 + lower;
    positions[i * 3] = from + column * cell; positions[i * 3 + 2] = front;
    normals[i * 3 + 2] = 1; bedHeights[i] = UNCLIPPED;
    if (!lower && column < columns) indices.push(i + 1, i + 3, i, i + 3, i + 2, i);
  }
  const geometry = new THREE.BufferGeometry(), position = new THREE.BufferAttribute(positions, 3);
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('bedHeight', new THREE.BufferAttribute(bedHeights, 1));
  geometry.setAttribute('flow', new THREE.BufferAttribute(new Float32Array(count * 3), 3));   // still water: no current, no bank
  geometry.setIndex(indices);
  water.surface.geometry.dispose();
  water.surface.geometry = geometry;
  water.surface.frustumCulled = false;   // its vertices move with the level every frame

  let wetKey = '', wasRippling = false, placedAt = NaN;
  // The ripple field carries water where the bed is under the level; told again only when that span changes.
  function maskWet(level) {
    let first = -1, last = -1;
    for (let column = 0; column <= columns; column++) if (bed[column] < level) { if (first < 0) first = column; last = column; }
    const key = first + ':' + last;
    if (key === wetKey) return;
    wetKey = key;
    ripples.mask(x => basin.bedAt(x) < level);
  }
  // The mesh follows the level and, while the field moves, its ripples; the face hangs from the front edge to the bed.
  function place(level, rippleStrength) {
    const rippling = ripples.active && rippleStrength > 0;
    if (level === placedAt && !rippling && !wasRippling) return;
    placedAt = level; wasRippling = rippling;
    water.surface.position.y = level;
    for (let i = 0; i < ribbon; i++) positions[i * 3 + 1] = rippling ? ripples.heightAt(positions[i * 3], positions[i * 3 + 2]) * rippleStrength : 0;
    for (let column = 0; column <= columns; column++) {
      const top = ribbon + column * 2, edge = positions[(rows * stride + column) * 3 + 1];
      positions[top * 3 + 1] = edge;
      positions[(top + 1) * 3 + 1] = Math.min(edge, bed[column] - level);
    }
    position.needsUpdate = true;
  }

  return {
    basin, water, ripples, foamLayer,
    // Is there water of this basin above x?
    contains: x => x >= from && x <= to && basin.bedAt(x) < basin.level,
    update(dt, rippleStrength) {
      maskWet(basin.level);
      ripples.update(dt);
      foamLayer.update(dt);
      place(basin.level, rippleStrength);
    },
    render(seconds, settings) { water.render(seconds, settings); },
    dispose() { water.dispose(); ripples.dispose(); foamLayer.dispose(); flow.dispose(); },
  };
}
