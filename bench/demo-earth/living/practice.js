import {bedAt} from './bed.js';
import {Vector3} from 'three';
import {createBuildings} from '../../demo-flyby/buildings.js';
import {PAGE} from '../horizon/format.js';
import {frame} from '../inland/field.js';
import {eastAt, northAt} from '../navigation.js';
import {drawnHeight} from '../france/display.js';
import {id} from '../france/grid.js';

// Freeze the parent tour while the existing flight rig uses the resident mesh frame.
// The guard band keeps the rotor, chase camera and first contact probes inside it.
const margin = 45;
function support(basis, group, start, ground, valid, buildings, attached) {
  const site = {
    basis,
    group,
    start,
    ground,
    clearance: ground,
    buildings,
    attached,
    height: (p) => Math.max(0, ground(p.x, p.z)),
    valid: (p) => p.y < 1650 && valid(p) && Number.isFinite(ground(p.x, p.z)),
  };
  return site.valid(start) && ground(start.x, start.z) > 0 ? site : null;
}

// The valley bake retains triangles. Use the actual horizontal roof triangles
// as impact obstacles. They cannot certify a complete skid footprint for parking.
export function roofs(buildings, town, x, z) {
  for (let i = 0; i < town.length; i += 27) {
    if (town[i + 8] !== 2) continue;
    const ring = [0, 9, 18].map((k) => [x + town[i + k] / 32, z + town[i + k + 2] / 32]);
    const y = town[i + 1] / 32;
    const [a, b, c] = ring;
    if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) < 0.01) continue;
    buildings.block(ring, y, y - 80, true);
  }
}
export function addTown(buildings, row, center) {
  const {lots, records, outline} = row.map;
  if (!records?.length || !lots?.length) {
    roofs(buildings, row.map.town, center.x, center.z);
    return;
  }
  for (const [index, [a, b, flags]] of records.entries()) {
    if (flags & 4) continue;
    const ring = [];
    for (let k = a; k < b; k += 2) ring.push([center.x + outline[k], center.z + outline[k + 1]]);
    const top = lots[index * 8 + 1];
    buildings.block(ring, top, top - lots[index * 8 + 6] - 6, !!flags);
  }
}
function valleyPatch(f, core, towns) {
  if (!core?.horizon) return null;
  const start = f.sim.pos.clone();
  const origin = core.at(start.x, start.z);
  const group = origin?.view?.meshes[0]?.parent;
  if (!group?.visible || origin.fade !== 1) return null;
  const buildings = createBuildings();
  const resident = new Set();
  for (const p of core.pages.values()) {
    if (p.fade !== 1) continue;
    resident.add(p);
    if (towns) roofs(buildings, p.town, p.x * PAGE, p.z * PAGE);
  }
  const valid = (p) => {
    for (const dx of [-margin, margin])
      for (const dz of [-margin, margin]) if (!resident.has(core.at(p.x + dx, p.z + dz))) return false;
    return true;
  };
  return support(
    core,
    group,
    start,
    core.level,
    valid,
    buildings,
    () => !!group.parent && core.at(start.x, start.z) === origin,
  );
}
function worldPatch(f, towns) {
  const s = f.stream;
  const [tile] = s.point(f.lat, f.lon, 14);
  if (!tile?.dem || !tile.view?.group.visible || tile.view.uniforms.morph.value !== 1) return null;
  const up = tile.view.up;
  const basis = frame({up: up.toArray(), east: eastAt(up).toArray(), south: northAt(up).negate().toArray()});
  const p = f.sim.pos,
    at = basis.point(f.frame.normal(p.x, p.z));
  const start = new Vector3(at.x, p.y, at.z);
  const buildings = createBuildings();
  // Cache the resident 3x3 neighbourhood once, without requesting tiles
  // or rebuilding string keys for the fixed-step contact detector.
  const pages = Array(9);
  const ready = (p) => p?.dem && p.view?.group?.visible && p.view.uniforms.morph.value === 1;
  for (let dx = -1; dx <= 1; dx++)
    for (let dz = -1; dz <= 1; dz++) {
      const row = s.pages.get(id(14, tile.x + dx, tile.y + dz));
      if (!ready(row)) continue;
      const fine = Array(16);
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 4; j++) {
          const child = s.pages.get(id(16, row.x * 4 + i, row.y * 4 + j));
          if (ready(child)) fine[4 * i + j] = child;
        }
      pages[4 + 3 * dx + dz] = {row, fine};
    }
  function page(x, z) {
    const i = Math.floor(x / tile.span + 0.5),
      j = Math.floor(z / tile.span + 0.5);
    if (Math.abs(i) > 1 || Math.abs(j) > 1) return;
    return pages[4 + 3 * i + j];
  }
  if (towns)
    for (const row of s.pages.values()) {
      if (!row.map?.town?.length || !row.view?.town?.visible || !row.view.group.visible) continue;
      const center = basis.point(row.view.up);
      if (!page(center.x, center.z)) continue;
      addTown(buildings, row, center);
    }
  function ground(x, z) {
    const p = page(x, z);
    if (!p) return NaN;
    const tx = x / tile.span + 0.5,
      tz = z / tile.span + 0.5;
    const u = tx - Math.floor(tx),
      v = tz - Math.floor(tz);
    const child = p.fine[4 * Math.floor(u * 4) + Math.floor(v * 4)];
    if (child) {
      const h = drawnHeight(child, (u * 4) % 1, (v * 4) % 1);
      if (Number.isFinite(h)) return h;
    }
    return drawnHeight(p.row, u, v);
  }
  function inside(q) {
    for (const dx of [-margin, margin])
      for (const dz of [-margin, margin]) {
        const p = page(q.x + dx, q.z + dz);
        if (!p || s.pages.get(p.row.page) !== p.row || !ready(p.row)) return false;
      }
    return true;
  }
  const attached = () => s.pages.get(tile.page) === tile && !!tile.view?.group.visible;
  return support(basis, tile.view.group, start, ground, inside, buildings, attached);
}
export function localPractice(f, core, towns) {
  if (!f || f.orbit || f.monitor || f.high) return null;
  const site = f.stream ? worldPatch(f, towns) : valleyPatch(f, core, towns);
  if (site) {
    site.heading = f.heading;
    site.clearance = bedAt(site.ground, f.stream, core, site.basis);
  }
  return site;
}
