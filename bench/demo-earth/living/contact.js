import {Euler, Quaternion, Vector3} from 'three';
import {makeDetector} from '../../demo-flyby/crash/airframe.js';
import {profileFor} from '../../demo-flyby/crash/vehicle.js';
import {createBuildings} from '../../demo-flyby/buildings.js';
import {frame} from '../inland/field.js';
import {eastAt, northAt} from '../navigation.js';
import {PAGE} from '../horizon/format.js';
import {drawnHeight} from '../france/display.js';
import {bedAt} from './bed.js';
import {RAD} from '../france/grid.js';
import {addTown, roofs} from './practice.js';
import {copy} from './transfer.js';

const up = new Vector3(0, 1, 0);
const levels = [16, 14, 12];
const ready = (p) => p?.dem && p.view?.group.visible && (p.z === 12 || p.view.uniforms.morph.value === 1);
const same = (a, b) => a?.length === b.length && b.every((v, i) => a[i] === v);

// World probes can straddle children and their parents. Reproject each point
// from the local contact frame, including across Mercator tile boundaries.
function groundAt(stream, basis, x, z) {
  const n = basis.normal(x, z);
  const a = Math.asin(n.z) / RAD,
    b = Math.atan2(n.y, n.x) / RAD;
  for (const zoom of levels) {
    const [row, u, v] = stream.point(a, b, zoom);
    if (!ready(row)) continue;
    const h = drawnHeight(row, u, v);
    // Terrarium clips the ocean floor at zero. Retain the water classification
    // for the shared detector, whose actual collision surface is sea level.
    if (Number.isFinite(h)) return h <= 0 ? -0.01 : h;
  }
  return NaN;
}

function patch(stream, core, anchor, rows) {
  const group = stream ? anchor.view.group : anchor.view.meshes[0].parent;
  const normal = stream ? anchor.view.up : core.up;
  const basis = stream
    ? frame({up: normal.toArray(), east: eastAt(normal).toArray(), south: northAt(normal).negate().toArray()})
    : core;
  const ground = stream ? (x, z) => groundAt(stream, basis, x, z) : core.level;
  const buildings = createBuildings();
  for (const p of rows) {
    if (stream) addTown(buildings, p, basis.point(p.view.up));
    else roofs(buildings, p.town, p.x * PAGE, p.z * PAGE);
  }
  const attached = () =>
    stream ? stream.pages.get(anchor.page) === anchor && anchor.view?.group === group : !!group.parent;
  return {
    group,
    basis,
    buildings,
    ground,
    clearance: bedAt(ground, stream, core, basis),
    attached,
    height: (p) => Math.max(0, ground(p.x, p.z)),
    valid: (p) => Number.isFinite(ground(p.x, p.z)),
  };
}

export function worldContact(field, towns) {
  let anchor, site, visible, detect;
  const body = {pos: new Vector3(), vel: new Vector3(), rate: new Vector3(), q: new Quaternion()};
  const turn = new Quaternion();
  return {
    pending: null,
    prepare(f) {
      const s = f.stream,
        core = s ? null : field(),
        p = f.sim.pos;
      let page;
      if (s) {
        const [near] = s.point(f.lat, f.lon, 14);
        page = ready(near) ? near : s.point(f.lat, f.lon, 12)[0];
        if (!ready(page)) return false;
      } else {
        page = core?.at(p.x, p.z);
        if (!page?.view?.meshes[0]?.parent?.visible) return false;
      }
      // Only index visible neighbourhoods. Rebuild when a page changes,
      // never per physics step and never at cruise altitude.
      const rows = [];
      if (towns())
        for (const row of (s || core).pages.values()) {
          if (s) {
            if (!row.map?.town?.length || !row.view?.town?.visible || !row.view.group.visible) continue;
            const eye = row.view.uniforms.localEye.value;
            if (Math.max(Math.abs(eye.x), Math.abs(eye.z)) > row.span / 2 + 400) continue;
          } else if (
            !row.town?.length ||
            row.fade !== 1 ||
            Math.abs(row.x - page.x) > 1 ||
            Math.abs(row.z - page.z) > 1
          )
            continue;
          rows.push(row);
        }
      if (page !== anchor || !same(visible, rows) || !site.attached()) {
        anchor = page;
        visible = rows;
        site = patch(s, core, page, rows);
        const probes = f.helicopter ? profileFor(f.helicopter).probes : f.jet ? profileFor({id: 'jet'}).probes : undefined;
        detect = makeDetector(site, null, probes);
      }
      if (s)
        turn.setFromAxisAngle(
          up,
          -Math.atan2(f.frame.east.dot(site.basis.south), f.frame.east.dot(site.basis.east)),
        );
      return true;
    },
    check(f) {
      const p = f.sim.pos;
      if (f.stream) {
        const q = site.basis.point(f.frame.normal(p.x, p.z));
        body.pos.set(q.x, p.y, q.z);
      } else body.pos.copy(p);
      copy(body, f.sim, turn);
      const hit = detect(body);
      if (!hit) return false;
      this.pending = {site, body, hit};
      return true;
    },
  };
}

// A retry retains the world flight, track, heading and loaded tiles. Restore
// flight above the local envelope without moving the wreck or the camera.
export function recover(f) {
  const s = f.sim;
  s.pos.y = Math.max(s.pos.y + 180, (f.floor ?? 0) + 60);
  s.speed = f.aim;
  s.vel.set(Math.sin(f.heading) * s.speed, 0, -Math.cos(f.heading) * s.speed);
  f.pitch = f.helicopter ? 0 : f.jet ? 0.02 : 0.045;
  s.q.setFromEuler(new Euler(f.pitch, -f.heading, 0, 'YXZ'));
  s.rate.setScalar(0);
  s.aileron = s.rudder = 0;
  s.elevator = 0.145;
  f.lever = f.flybyRig = null;
  f.path = f.climb = f.bank = f.lag = f.nextScan = 0;
  f.block = '';
  f.hover?.reset(s);
  f.air.clear();
}
