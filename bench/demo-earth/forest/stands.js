import {Box3, Sphere, MathUtils} from 'three';

const surveys = new WeakMap();
const margin = 0.001,
  conePadding = 55,
  valleyFade = 230;

// Immutable page-local tree records stay in draw order. Only cells straddling
// culling, fade or detail boundaries need the full per-tree distance test.
export function buildStands(records, {stride = 6, scale = 1, cellSize = 96, sphereAt} = {}) {
  if (!Number.isInteger(stride) || stride < 3 || records.length % stride || !(scale > 0) || !(cellSize > 0))
    throw new RangeError('Invalid stand layout');
  const count = records.length / stride,
    ids = count <= 65536 ? new Uint16Array(count) : new Uint32Array(count);
  const cells = [],
    columns = new Map(),
    sample = new Sphere();
  for (let i = 0, j = 0; i < count; i++, j += stride) {
    const x = records[j] * scale,
      z = records[j + 2] * scale,
      col = Math.floor(x / cellSize),
      row = Math.floor(z / cellSize);
    if (!columns.has(col)) columns.set(col, new Map());
    const rows = columns.get(col);
    if (!rows.has(row)) {
      rows.set(row, cells.length);
      cells.push({box: new Box3(), sphere: new Sphere(), count: 0});
    }
    ids[i] = rows.get(row);
    const cell = cells[ids[i]];
    cell.count++;
    if (sphereAt) sphereAt(records, j, sample);
    else {
      sample.center.set(x, records[j + 1] * scale, z);
      sample.radius = 0;
    }
    cell.box.expandByPoint(sample.center.addScalar(-sample.radius));
    cell.box.expandByPoint(sample.center.addScalar(2 * sample.radius));
  }
  for (const cell of cells) cell.box.expandByScalar(margin).getBoundingSphere(cell.sphere);
  return {ids, cells, flags: new Int8Array(cells.length)};
}
function survey(records) {
  if (!surveys.has(records)) surveys.set(records, buildStands(records, {scale: 1 / 32}));
  return surveys.get(records);
}

// -1 culled, 0 mixed, 1 far, 2 near.
function classify({cells, flags}, a, b, {x, z, alt, forward, coneCos, limit, near}) {
  let count = 0;
  for (let i = 0; i < cells.length; i++) {
    const {
      sphere: {center, radius},
      count: size,
    } = cells[i];
    const dx = center.x + a - x,
      dz = center.z + b - z,
      dy = center.y - alt;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const edge = forward.x * dx + forward.z * dz + forward.y * dy + conePadding - distance * coneCos;
    const pad = (1 + coneCos) * radius;
    let flag = 0;
    if (distance - radius > limit || edge < -pad) flag = -1;
    else {
      count += size;
      if (edge > pad && distance + radius < limit - valleyFade) {
        if (distance + radius < near) flag = 2;
        else if (distance - radius > near) flag = 1;
      }
    }
    flags[i] = flag;
  }
  return count;
}
export function selectValley(records, a, b, buffers, view) {
  const {x, z, alt, forward, coneCos, limit, near} = view,
    stands = survey(records);
  if (!classify(stands, a, b, view)) return;
  const {ids, flags} = stands,
    solidSq = (limit - valleyFade - margin) ** 2,
    outerSq = (limit + margin) ** 2,
    nearSq = near * near,
    coneSq = coneCos * coneCos;
  for (let i = 0, j = 0; i < records.length; i += 6, j++) {
    const flag = flags[ids[j]];
    if (flag < 0) continue;
    const px = records[i] / 32 + a,
      pz = records[i + 2] / 32 + b,
      py = records[i + 1] / 32;
    if (flag > 0) {
      buffers[flag - 1].append(records, i, px, py, pz, 1);
      continue;
    }
    const dx = px - x,
      dz = pz - z,
      dy = py - alt,
      d2 = dx * dx + dz * dz + dy * dy;
    if (d2 > outerSq) continue;
    const dot = forward.x * dx + forward.z * dz + forward.y * dy,
      edge = dot + conePadding,
      diff = edge * edge - d2 * coneSq;
    if (edge < -margin || diff < -margin) continue;
    if (d2 < solidSq && edge > margin && diff > margin && Math.abs(d2 - nearSq) > margin) {
      buffers[+(d2 < nearSq)].append(records, i, px, py, pz, 1);
    } else {
      const distance = Math.hypot(dx, dz, dy);
      if (distance > limit || dot < distance * coneCos - conePadding) continue;
      buffers[+(distance < near)].append(
        records,
        i,
        px,
        py,
        pz,
        MathUtils.smoothstep(limit - distance, 0, valleyFade),
      );
    }
  }
}
export function selectInland(records, buffers, outside, x, z, alt, low) {
  const {ids, flags, cells} = survey(records),
    limit = low ? 1150 : 1680,
    near = low ? 165 : 252,
    fade = 240,
    pad = 38;
  for (let i = 0; i < cells.length; i++) {
    const {center, radius} = cells[i].sphere,
      dx = center.x - x,
      dy = center.y - alt,
      dz = center.z - z;
    flags[i] = +(dx * dx + dy * dy + dz * dz <= (limit + radius) ** 2 && !outside(dx, dy, dz, pad + radius));
  }
  for (let i = 0, j = 0; i < records.length; i += 6, j++) {
    if (!flags[ids[j]]) continue;
    const px = records[i] / 32,
      py = records[i + 1] / 32,
      pz = records[i + 2] / 32,
      dx = px - x,
      dz = pz - z,
      dy = py - alt,
      d2 = dx * dx + dz * dz + dy * dy;
    if (d2 > limit * limit || outside(dx, dy, dz, pad)) continue;
    const amount = d2 < (limit - fade) ** 2 ? 1 : MathUtils.smoothstep(limit - Math.sqrt(d2), 0, fade);
    buffers[+(d2 < near * near)].append(records, i, px, py, pz, amount);
  }
}
