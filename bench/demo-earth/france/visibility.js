import {buildStands} from '../forest/stands.js';
import {markCrowns} from '../inland/crown-buffer.js';
import {Box3, DynamicDrawUsage, Frustum, Matrix4, Sphere} from 'three';

// Both cloud depth and colour see the same camera. Work in each page's
// local metres, before the kilometre scale and floating origin transform.
export function pageVisibility(camera) {
  const projection = new Matrix4(), local = new Matrix4(), frustum = new Frustum();
  return {
    begin() {
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    },
    page(matrix) {
      return frustum.setFromProjectionMatrix(local.multiplyMatrices(projection, matrix));
    },
  };
}

// The town vertex shader divides every coordinate by 32. Three otherwise
// tests the packed bounding sphere, which has the wrong centre and radius.
export function townBounds(geometry) {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  box.min.multiplyScalar(1 / 32);
  box.max.multiplyScalar(1 / 32);
  geometry.boundingSphere = box.getBoundingSphere(new Sphere());
}

// A crown's vertex displacement includes the taper, lobes and wind sway
// from inland/material.js. Keep an extra metre for camera and float error.
const tree = new Sphere();
function crownAt(records, i, target = tree) {
  const height = records[i + 3], radius = records[i + 4];
  target.center.set(records[i], records[i + 1] + .65 * height, records[i + 2]);
  target.radius = Math.max(.38 * height, 1.5 * radius) + 1;
}

// Points belong to one immutable decoded page. Bound the exact test spheres,
// not the terrain tile, since crowns and wind can extend across its edges.
function crownPage(records) {
  const box = new Box3();
  for (let i = 0; i < records.length; i += 6) {
    crownAt(records, i);
    const {x, y, z} = tree.center, r = tree.radius;
    box.min.min(tree.center.set(x - r, y - r, z - r));
    box.max.max(tree.center.set(x + r, y + r, z + r));
  }
  return {records, box: box.expandByScalar(.001), complete: false};
}

// -1 outside, 0 crosses a plane, 1 fully inside. Only a crossing page
// needs the original per-crown selection. Keep the original draw order.
function classify(box, planes) {
  const {min, max} = box;
  let inside = 1;
  for (const plane of planes) {
    const {x, y, z} = plane.normal;
    const px = x >= 0 ? max.x : min.x, py = y >= 0 ? max.y : min.y, pz = z >= 0 ? max.z : min.z;
    if (x * px + y * py + z * pz + plane.constant < 0) return -1;
    if (inside && x * (x >= 0 ? min.x : max.x) + y * (y >= 0 ? min.y : max.y) +
        z * (z >= 0 ? min.z : max.z) + plane.constant < 0) inside = 0;
  }
  return inside;
}

export function selectTrees(g, records, frustum, stats) {
  const batch = g.attributes.tree.data, target = batch.array;
  const page = g.userData.crownPage?.records === records ? g.userData.crownPage :
    (g.userData.crownPage = crownPage(records));
  const result = classify(page.box, frustum.planes);
  if (stats) stats.treePages++;
  if (result < 0) return (g.instanceCount = 0);
  if (result > 0 && page.complete) return (g.instanceCount = records.length / 6);
  const stands = !result && records.length >= 128 * 6
    ? (page.stands ??= buildStands(records, {sphereAt: crownAt})) : null;
  if (stands) {
    for (let i = 0; i < stands.cells.length; i++) {
      const cell = stands.cells[i];
      stands.flags[i] = classify(cell.box, frustum.planes);
      if (stats && !stands.flags[i]) stats.treeTests += cell.count;
    }
  } else if (stats && !result) stats.treeTests += records.length / 6;
  let count = 0, first = target.length, end = 0;
  for (let i = 0; i < records.length; i += 6) {
    const flag = stands ? stands.flags[stands.ids[i / 6]] : result;
    if (flag < 0) continue;
    if (!flag) {
      crownAt(records, i);
      if (!frustum.intersectsSphere(tree)) continue;
    }
    const at = count++ * 6;
    for (let k = 0; k < 6; k++) {
      if (target[at + k] === records[i + k]) continue;
      first = Math.min(first, at);
      end = at + 6;
      for (let j = k; j < 6; j++) target[at + j] = records[i + j];
      break;
    }
  }
  g.instanceCount = count;
  page.complete = count * 6 === records.length;
  const bytes = markCrowns(batch, first, end);
  if (stats) stats.treeMarkedBytes += bytes;
  return count;
}

// Four-by-four regions coincide with the existing childrenMask. Draw one
// index range per page, never one draw per region. Retain the original
// triangle order, skirts and a one-cell collar for the shader's .02 lap.
const ACROSS = 4;
const templates = new Map();
function sourceIndices(g, n) {
  if (!templates.has(n)) templates.set(n, g.index.array.slice());
  return templates.get(n);
}

export function terrainBounds(g, n) {
  const {position, initialHeight, metres, bedDrop} = g.attributes;
  const stride = n + 3, size = n / ACROSS;
  const bounds = g.userData.regions ??= Array.from({length: 16}, () => new Box3());
  for (let block = 0; block < bounds.length; block++) {
    const x = (block % ACROSS) * size, z = (block >> 2) * size;
    const box = bounds[block].makeEmpty(), {min, max} = box;
    // Include shared boundary vertices, the outer skirt, every possible
    // morph endpoint and the optional underwater inspection displacement.
    const left = x === 0 ? -1 : x, right = x + size === n ? n + 1 : x + size;
    const top = z === 0 ? -1 : z, bottom = z + size === n ? n + 1 : z + size;
    for (let j = top; j <= bottom; j++) {
      for (let i = left; i <= right; i++) {
        const k = (j + 1) * stride + i + 1;
        const px = position.getX(k), py = position.getY(k), pz = position.getZ(k);
        const a = initialHeight.getX(k), b = initialHeight.getY(k), c = initialHeight.getZ(k);
        const h = metres.getX(k);
        min.x = Math.min(min.x, px);
        min.y = Math.min(min.y, py + Math.min(h, a, b, c) - h - bedDrop.getX(k));
        min.z = Math.min(min.z, pz);
        max.x = Math.max(max.x, px);
        max.y = Math.max(max.y, py + Math.max(h, a, b, c) - h);
        max.z = Math.max(max.z, pz);
      }
    }
    box.expandByScalar(1);
  }
  if (!g.userData.road) g.userData.originalIndex = sourceIndices(g, n);
  g.index.setUsage(DynamicDrawUsage);
}

export function selectTerrain(g, n, frustum, children) {
  const data = g.userData;
  let visible = 0;
  for (let k = 0; k < 16; k++) if (frustum.intersectsBox(data.regions[k])) visible |= 1 << k;
  if (!visible) return false;
  const covered = visible & children;
  if (visible === data.visibleMask && covered === data.coveredMask) return true;
  const src = data.road?.index ?? sourceIndices(g,n), dst = g.index.array, size = n / ACROSS;
  const starts = data.road?.starts;
  function copy(left,right) {
    const begin = starts ? starts[left] : left*6, end = starts ? starts[right] : right*6;
    dst.set(src.subarray(begin,end),count);
    count += end-begin;
  }
  let count = 0;
  // Skip the initial copy and upload on a fully visible leaf.
  if (data.visibleMask === undefined && visible === 65535 && !covered) count = src.length;
  else {
    for (let row = -1; row <= n; row++) {
      const y = Math.max(0, Math.min(3, Math.floor(row / size)));
      const start = (row + 1) * (n + 2) + 1;
      const inside = row - y * size;
      for (let x = 0; x < ACROSS; x++) {
        const bit = 1 << (x + y * ACROSS);
        if (!(visible & bit)) continue;
        const a = start + x * size, b = a + size;
        const left = x === 0 ? a - 1 : a, right = x === 3 ? b + 1 : b;
        if ((covered & bit) && inside > 0 && inside < size - 1) {
          copy(left,a+1);
          copy(b-1,right);
        } else {
          copy(left,right);
        }
      }
    }
    g.index.clearUpdateRanges();
    g.index.addUpdateRange(0, count);
    g.index.needsUpdate = true;
  }
  data.visibleMask = visible;
  data.coveredMask = covered;
  g.setDrawRange(0, count);
  return true;
}
