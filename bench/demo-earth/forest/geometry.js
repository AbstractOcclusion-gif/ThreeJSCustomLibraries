import {BufferAttribute, CylinderGeometry, IcosahedronGeometry} from 'three';

const shapes = new Map(),
  classicIndices = new WeakMap();

// Only reuse vertices whose normals also match. Keep the faceted silhouette.
function indexShape(position, normal) {
  const p = new Uint32Array(position.buffer),
    n = new Uint32Array(normal.buffer);
  const seen = new Map(),
    index = new Uint16Array(p.length / 3);
  for (let i = 0; i < index.length; i++) {
    const j = 3 * i,
      key = [p[j], p[j + 1], p[j + 2], n[j], n[j + 1], n[j + 2]].join(',');
    if (!seen.has(key)) seen.set(key, i);
    index[i] = seen.get(key);
  }
  return index;
}

function shape(detail) {
  const crown = new IcosahedronGeometry(1, detail);
  const trunk = detail ? new CylinderGeometry(1, 1.3, 2, 4, 1, true).toNonIndexed() : null;
  trunk?.translate(0, -3, 0);
  const result = {};
  for (const name of ['position', 'normal']) {
    const a = crown.attributes[name].array,
      b = trunk?.attributes[name].array;
    const array = new Float32Array(a.length + (b?.length ?? 0));
    array.set(a);
    if (b) array.set(b, a.length);
    result[name] = array;
  }
  if (detail === 1) result.index = indexShape(result.position, result.normal);
  crown.dispose();
  trunk?.dispose();
  return result;
}

export function installCrownShape(g, detail) {
  if (!shapes.has(detail)) shapes.set(detail, shape(detail));
  const {position, normal, index} = shapes.get(detail);
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  if (index) classicIndices.set(g, new BufferAttribute(index, 1));
}

export function restoreIndex(g) {
  const index = classicIndices.get(g) ?? null;
  if (g.index !== index) g.setIndex(index);
}
