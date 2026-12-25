import {DataTexture, LinearFilter} from 'three';
import {SIDE, GRID} from '../france/grid.js';
import {MAX_DEPTH} from './shelf.js';

// The streamed mesh has two surfaces at wet vertices. The ordinary pass
// shades the sea at zero. Inspection lowers it to the same bed as physics.
export function updateShelf(p, dt, allow, renderer, stats) {
  const view = p.view,
    m = view.uniforms;
  if (!p.shelf) return false;
  const fresh = p.shelf !== view.shelf;
  if (fresh && allow) {
    const t = performance.now(),
      {data, distance, surface} = p.shelf;
    const {uv, shoreMetres, bedDrop, metres, position, normal} = view.land.geometry.attributes;
    for (let i = 0; i < uv.count; i++) {
      const k = Math.round(uv.getY(i) * GRID) * SIDE + Math.round(uv.getX(i) * GRID);
      shoreMetres.setX(i, distance[k]);
      if (p.dem.valid[k]) {
        const delta = surface[k] - metres.getX(i);
        position.setY(i, position.getY(i) + delta);
        metres.setX(i, surface[k]);
        const l = k % SIDE ? k - 1 : k,
          r = k % SIDE < GRID ? k + 1 : k;
        const t = k >= SIDE ? k - SIDE : k,
          b = k < GRID * SIDE ? k + SIDE : k;
        const step = p.span / GRID;
        if (p.dem.valid[l] && p.dem.valid[r] && p.dem.valid[t] && p.dem.valid[b])
          normal.setXYZ(
            i,
            (surface[l] - surface[r]) / ((r - l) * step),
            1,
            (surface[t] - surface[b]) / (((b - t) * step) / SIDE),
          );
      }
      bedDrop.setX(
        i,
        metres.getX(i) <= 0 ? Math.max(0, (data[4 * k] * MAX_DEPTH) / 255 + metres.getX(i)) : 0,
      );
    }
    shoreMetres.needsUpdate = bedDrop.needsUpdate = true;
    position.needsUpdate = normal.needsUpdate = metres.needsUpdate = true;
    view.coastDEM = {h: surface, valid: p.dem.valid};
    const tex = (view.shelfTexture ??= new DataTexture(data, SIDE, SIDE));
    tex.image.data = data;
    tex.magFilter = tex.minFilter = LinearFilter;
    tex.needsUpdate = true;
    renderer.initTexture(tex);
    m.shoalMap.value = tex;
    view.shelf = p.shelf;
    stats.uploadBytes += data.byteLength;
    stats.uploadMs += performance.now() - t;
  }
  if (view.shelf) m.shelfTile.value.y = Math.min(1, m.shelfTile.value.y + dt * 2.7);
  return fresh && allow;
}
