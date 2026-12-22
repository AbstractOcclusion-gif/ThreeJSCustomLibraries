import {parentOffsets} from './morph.js';
import {Vector3} from 'three';
import {RADIUS} from '../navigation.js';
import {cube, CELLS as N} from './projection.js';
const row = N + 1,
  count = row * row;
const edges = Array.from({length: 4}, () => []);
for (let i = 0; i <= N; i++) {
  edges[0].push(i);
  edges[1].push(i * row + N);
  edges[2].push(count - 1 - i);
  edges[3].push((N - i) * row);
}
// Three position floats, local surface normal and two normalized tile coordinates.
// Plus three parent offsets and one packed parent normal.
export const STRIDE = 12;
export function meshIndices() {
  const data = [];
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const a = i + j * row,
        b = a + 1,
        c = a + row;
      data.push(a, b, c, c, b, c + 1);
    }
  for (let side = 0; side < 4; side++)
    for (let i = 0; i < N; i++) {
      const a = edges[side][i],
        b = edges[side][i + 1],
        c = count + side * row + i;
      data.push(a, c, b, b, c, c + 1);
    }
  return new Uint16Array(data);
}
export function buildPatch(tile, sample) {
  const {f, u, v, step, span, center} = tile;
  const buffer = new Float32Array((count + 4 * row) * STRIDE);
  const p = new Vector3(),
    normal = new Vector3(),
    point = new Vector3(),
    slope = new Vector3();
  for (let j = 0; j <= N; j++)
    for (let i = 0; i <= N; i++) {
      const at = (i + j * row) * STRIDE;
      cube(p, f, u + step * (i / N), v + step * (j / N)).normalize();
      point
        .copy(p)
        .multiplyScalar(RADIUS + sample(p))
        .sub(center)
        .toArray(buffer, at);
      buffer[at + 6] = i / N;
      buffer[at + 7] = j / N;
    }
  // Sample one cell past each edge. Adjacent patches differentiate the
  // same world positions instead of taking opposite one-sided differences.
  function vertex(out, i, j) {
    if (i >= 0 && i <= N && j >= 0 && j <= N) return out.fromArray(buffer, (i + j * row) * STRIDE);
    cube(out, f, u + step * (i / N), v + step * (j / N)).normalize();
    return out.multiplyScalar(RADIUS + sample(out)).sub(center);
  }
  for (let j = 0; j <= N; j++)
    for (let i = 0; i <= N; i++) {
      const at = (i + j * row) * STRIDE;
      vertex(normal, i + 1, j).sub(vertex(p, i - 1, j));
      vertex(slope, i, j + 1).sub(vertex(p, i, j - 1));
      normal
        .cross(slope)
        .normalize()
        .toArray(buffer, at + 3);
    }
  parentOffsets(buffer, STRIDE, vertex);
  // Downward skirts cover T junctions while neighbours have different levels.
  const skirt = Math.min(24, span * 0.035 + 0.005);
  for (let side = 0; side < 4; side++)
    for (let i = 0; i < row; i++) {
      const src = edges[side][i] * STRIDE,
        dst = (count + side * row + i) * STRIDE;
      buffer.copyWithin(dst, src, src + STRIDE);
      point.fromArray(buffer, src);
      p.copy(point).add(center).normalize();
      point.addScaledVector(p, -skirt).toArray(buffer, dst);
    }
  return buffer;
}
