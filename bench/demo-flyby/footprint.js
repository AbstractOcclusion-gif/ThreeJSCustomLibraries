import {ShapeUtils, Vector2, Vector3} from 'three';
import {Body, ConvexPolyhedron, Vec3} from 'cannon-es';

// Irregular blocks at the harbour keep their real footprints. Resolve the
// nearest boundary segment only for a point inside the building's bounds.
export function polygonHit(b, x, z, y) {
  if (x < b.x - b.w || x > b.x + b.w || z < b.z - b.d || z > b.z + b.d) return null;
  const rings = b.hull?.rings ?? [b.outline];
  let inside = false,
    best = Infinity,
    nx = 0,
    nz = 0;
  for (const poly of rings)
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [ax, az] = poly[j],
        [bx, bz] = poly[i],
        dx = bx - ax,
        dz = bz - az;
      if (az > z !== bz > z && x < ax + ((z - az) * dx) / dz) inside = !inside;
      if (y === undefined) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      const a = ax + dx * t - x,
        c = az + dz * t - z,
        ds = a * a + c * c;
      if (ds < best) {
        best = ds;
        nx = a;
        nz = c;
      }
    }
  if (!inside || y === undefined) return inside;
  const slope = b.hull ? (Math.sign(b.hull.across(x, z)) * b.rise) / b.hull.half : 0;
  const roof = (b.top + (b.hull ? b.rise * b.hull.factor(x, z) : 0) - y) / Math.hypot(1, slope),
    wall = best < roof * roof;
  if (roof < 0) return null;
  return {
    building: b,
    wall,
    depth: wall ? Math.sqrt(best) : roof,
    normal: wall ? new Vector3(nx, 0, nz).normalize() : new Vector3(slope * b.sin, 1, slope * b.cos).normalize(),
  };
}

// A convex prism per triangle, one compound static body per block. Keep
// vertices around the prism centroid for Cannon's outward normal tests.
export function polygonBody(b) {
  const contour = (b.hull?.points ?? b.outline).map(([x, z]) => new Vector2(x, z));
  const h = (b.top - b.bottom) / 2;
  const body = new Body({mass: 0, position: new Vec3(b.x, b.bottom + h, b.z)});
  const tris = [];
  if (b.hull) {
    // Roof bake winding is +Y in world space. Cannon starts at the bottom.
    const a = b.hull.triangles;
    for (let i = 0; i < a.length; i += 3) tris.push([a[i], a[i + 2], a[i + 1]]);
  }
  for (const tri of b.hull ? tris : ShapeUtils.triangulateShape(contour, [])) {
    const v = tri.map((i) => contour[i]);
    const x = (v[0].x + v[1].x + v[2].x) / 3,
      z = (v[0].y + v[1].y + v[2].y) / 3;
    const vertices = [-h, h].flatMap((y) =>
      v.map((p) => new Vec3(p.x - x, y + (y > 0 && b.hull ? b.rise * b.hull.factor(p.x, p.y) : 0), p.y - z)),
    );
    const faces = [
      [0, 1, 2],
      [5, 4, 3],
      [0, 3, 4, 1],
      [1, 4, 5, 2],
      [2, 5, 3, 0],
    ];
    body.addShape(new ConvexPolyhedron({vertices, faces}), new Vec3(x - b.x, 0, z - b.z));
  }
  return body;
}
