import {Vector3, Sphere, Frustum, Matrix4} from 'three';
import {RADIUS} from '../navigation.js';
export const CELLS = 24,
  LAST_LEVEL = 15,
  MAX_TILES = 420,
  REQUESTS = 8,
  ERROR_PX = 5.75;
export const MESH_BUDGET = 13 * 1024 * 1024;
export const FACE_COUNT = 6;
// Each face has an outward winding. Every edge is sampled on the dyadic lattice.
export function cube(out, f, u, v) {
  switch (f) {
    case 0:
      return out.set(1, u, v);
    case 1:
      return out.set(-1, -u, v);
    case 2:
      return out.set(-u, 1, v);
    case 3:
      return out.set(u, -1, v);
    case 4:
      return out.set(u, v, 1);
    default:
      return out.set(u, -v, -1);
  }
}
export function address(f, z, x, y) {
  const step = 2 / 2 ** z,
    u = x * step - 1,
    v = y * step - 1;
  const center = cube(new Vector3(), f, u + step * 0.5, v + step * 0.5).setLength(RADIUS);
  const corner = new Vector3();
  let r = 0;
  for (const a of [u, u + step])
    for (const b of [v, v + step]) {
      r = Math.max(r, center.distanceTo(cube(corner, f, a, b).setLength(RADIUS)));
    }
  // Estimate sample residual as 1/5 of a grid spacing. Shared by both traversals.
  const span = step * RADIUS;
  return {
    f,
    z,
    x,
    y,
    u,
    v,
    step,
    span,
    center,
    radius: r * 1.03 + Math.min(7, span * 0.15),
    error: span / (5 * CELLS),
    id: [f, z, x, y].join('_'),
  };
}
export function children(node) {
  if (node.z >= LAST_LEVEL) return [];
  return [0, 1, 2, 3].map((i) => address(node.f, node.z + 1, node.x * 2 + (i % 2), node.y * 2 + (i >> 1)));
}
export const roots = () => Array.from({length: FACE_COUNT}, (_, f) => address(f, 0, 0, 0));
export class ViewMetric {
  origin = new Vector3();
  frustum = new Frustum();
  bounds = new Sphere();
  matrix = new Matrix4();
  set(camera, up, km, height, half) {
    this.origin.copy(up).multiplyScalar(RADIUS + km);
    this.pixels = height / (2 * half);
    this.frustum.setFromProjectionMatrix(
      this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    this.horizon = Math.sqrt(km * (2 * RADIUS + km)) + Math.sqrt(2 * RADIUS * 8 + 64);
  }
  measure(tile, out) {
    const sphere = this.bounds;
    sphere.center.copy(tile.center).sub(this.origin);
    sphere.radius = tile.radius;
    // At depth 15 the offset of mountain terrain exceeds the unraised sphere radius.
    if (this.inland && tile.z >= 10 && sphere.center.lengthSq() < 144) {
      sphere.center.addScaledVector(tile.center, 0.53 / RADIUS);
      sphere.radius += 0.42;
    }
    const d = sphere.center.length();
    out.inView = d - sphere.radius < this.horizon && this.frustum.intersectsSphere(sphere);
    out.distanceFromCamera = Math.max(0.001, d - 0.38 * sphere.radius, tile.span * 0.22);
    out.error = (this.pixels * tile.error) / out.distanceFromCamera;
    return out;
  }
}
