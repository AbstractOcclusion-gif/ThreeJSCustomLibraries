import {Vector3} from 'three';
import {createBuildings} from '../../demo-flyby/buildings.js';
import {eastAt, northAt} from '../navigation.js';
import {frame} from '../inland/field.js';
import {drawnHeight} from './display.js';
import {id} from './grid.js';

// A roof approach owns the original vector page for its duration. Refuse clipped
// footprints, estimated heights and unloaded or morphing terrain at the pad.
export function residentRoof(stream) {
  if (!stream) return null;
  for (const p of stream.pages.values()) {
    const data = p.map;
    if (p.z !== 15 || !data?.lots?.length || !p.view?.town?.visible || !p.view.group.visible) continue;
    const buildings = createBuildings(),
      candidates = [];
    for (const [index, entry] of data.records.entries()) {
      const [start, end, flags] = entry;
      if (flags & 4) continue; // courtyards are never represented by solid contact hulls
      const ring = [];
      for (let j = start; j < end; j += 2) ring.push([data.outline[j], data.outline[j + 1]]);
      const [x, y, z, angle, w, d, h] = data.lots.subarray(8 * index, 8 * index + 8);
      buildings.block(ring, y, y - h - 6);
      if (!flags && Math.min(w, d) > 4 && Math.max(Math.abs(x), Math.abs(z)) < p.span / 2 - 55)
        candidates.push({x, z, top: y, angle, site: {name: 'Mapped roof', code: 'live'}});
    }
    const parent = stream.pages.get(id(14, p.x >> 1, p.y >> 1));
    if (!parent?.dem || parent.view?.uniforms.morph.value !== 1) continue;
    function ground(x, z) {
      const u = x / p.span + 0.5,
        v = z / p.span + 0.5;
      const child = stream.pages.get(id(16, p.x * 2 + Math.floor(u * 2), p.y * 2 + Math.floor(v * 2)));
      if (child?.dem && child.view?.uniforms.morph.value === 1) {
        const h = drawnHeight(child, (u * 2) % 1, (v * 2) % 1);
        if (Number.isFinite(h)) return h;
      }
      return drawnHeight(parent, (u + (p.x & 1)) / 2, (v + (p.y & 1)) / 2);
    }
    for (const c of candidates) {
      const b = buildings.surface(c.x, c.z)?.building;
      if (!b || b.top !== c.top || !(ground(c.x, c.z) < c.top - 1)) continue;
      let safe = true;
      for (let x = -3; x <= 3; x++)
        for (let z = -3; z <= 3; z++) if (buildings.surface(c.x + x, c.z + z)?.building !== b) safe = false;
      if (!safe) continue;
      const up = p.view.up,
        basis = frame({up: up.toArray(), east: eastAt(up).toArray(), south: northAt(up).negate().toArray()});
      buildings.pads.push(c);
      return {
        page: p,
        basis,
        ground,
        clearance: ground,
        height: (q) => ground(q.x, q.z),
        buildings,
        valid: (pos) =>
          stream.pages.get(p.page) === p &&
          p.map === data &&
          p.view?.group.visible &&
          stream.pages.get(parent.page) === parent &&
          Math.max(Math.abs(pos.x), Math.abs(pos.z)) < p.span / 2 - 32 &&
          Number.isFinite(ground(pos.x, pos.z)),
      };
    }
  }
  return null;
}

export function geographicCamera(s, basis, camera) {
  const {x, y, z} = camera.position;
  s.up.copy(basis.normal(x, z));
  s.km = y * 0.001;
  const axis = (v) =>
    basis.east.clone().multiplyScalar(v.x).addScaledVector(basis.up, v.y).addScaledVector(basis.south, v.z);
  const forward = axis(camera.getWorldDirection(new Vector3()));
  const top = axis(new Vector3(0, 1, 0).applyQuaternion(camera.quaternion));
  s.east.copy(eastAt(s.up));
  s.north.copy(northAt(s.up));
  return {forward, top, right: forward.clone().cross(top), half: Math.tan((camera.fov * Math.PI) / 360)};
}
