// The ground of an authored mesh (a scan, a sculpted island) as heights: a grid over it that keeps the highest surface under each
// point, for whatever asks heightAt(x, z): the ocean's shore, plants, a camera, a collider.
import * as THREE from 'three';

// object: the meshes, where they stand now. cell: m between two samples. outside: height given beyond the mesh and in its holes.
// Returns {heightAt(x, z), bounds: Box3}.
export function createMeshHeights(object, {cell, outside = -Infinity}) {
  if (!(cell > 0)) throw new RangeError('Mesh heights need a cell size above 0');
  object.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3().setFromObject(object, true);
  if (bounds.isEmpty()) throw new Error('Mesh heights need a mesh');
  const columns = Math.ceil((bounds.max.x - bounds.min.x) / cell) + 1, rows = Math.ceil((bounds.max.z - bounds.min.z) / cell) + 1;
  const heights = new Float32Array(columns * rows).fill(-Infinity);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const column = x => (x - bounds.min.x) / cell, row = z => (z - bounds.min.z) / cell;
  object.traverse(mesh => {
    if (!mesh.isMesh) return;
    const position = mesh.geometry.getAttribute('position'), index = mesh.geometry.index, count = index?.count ?? position.count;
    const corner = (target, i) => target.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
    for (let i = 0; i < count; i += 3) {
      corner(a, i); corner(b, i + 1); corner(c, i + 2);
      const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
      if (area === 0) continue;   // a wall seen from above
      for (let j = Math.ceil(row(Math.min(a.z, b.z, c.z))); j <= row(Math.max(a.z, b.z, c.z)); j++) for (let k = Math.ceil(column(Math.min(a.x, b.x, c.x))); k <= column(Math.max(a.x, b.x, c.x)); k++) {
        const x = bounds.min.x + k * cell, z = bounds.min.z + j * cell;
        const u = ((x - a.x) * (c.z - a.z) - (c.x - a.x) * (z - a.z)) / area, v = ((b.x - a.x) * (z - a.z) - (x - a.x) * (b.z - a.z)) / area;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const height = a.y + u * (b.y - a.y) + v * (c.y - a.y), at = j * columns + k;
        if (height > heights[at]) heights[at] = height;
      }
    }
  });
  const sample = (k, j) => { const height = k < 0 || j < 0 || k >= columns || j >= rows ? -Infinity : heights[j * columns + k]; return height === -Infinity ? outside : height; };
  return {
    bounds,
    heightAt(x, z) {
      const u = column(x), v = row(z), k = Math.floor(u), j = Math.floor(v), s = u - k, t = v - j;
      const near = sample(k, j), right = sample(k + 1, j), far = sample(k, j + 1), across = sample(k + 1, j + 1);
      if (outside === -Infinity && Math.min(near, right, far, across) === -Infinity) return -Infinity;   // no blend with nothing
      return (near * (1 - s) + right * s) * (1 - t) + (far * (1 - s) + across * s) * t;
    },
  };
}
