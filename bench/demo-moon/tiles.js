import {Frustum, Matrix4, Sphere, Vector3} from 'three';
import {cube, FACE_COUNT} from '../demo-earth/terrain/projection.js';
import {MOON} from './body.js';

export const CELLS = 16, // grid squares across one drawn tile
  DATA_LEVEL = 5, // finest level with real relief
  LAST_LEVEL = 9, // beyond DATA_LEVEL the mesh refines inside the same data. Here one square is one sample: finer shows nothing more
  SAMPLES = 256, // relief samples across a tile
  SAMPLE_PX = 1.25, // a tile splits when its samples grow past this on screen
  MAX_DRAWN = 640,
  MORPH = [0.93, 0.99], // share of the split distance over which a tile eases into its parent
  // Split distance in tile widths. Any less, and a tile already eases where it meets finer ones: the mesh would crack.
  LEAST_SPLIT = Math.SQRT2 / (2 * MORPH[0] - 1);

export const AXES = Array.from({length: FACE_COUNT}, (_, f) => {
  const o = cube(new Vector3(), f, 0, 0);
  return {u: cube(new Vector3(), f, 1, 0).sub(o), v: cube(new Vector3(), f, 0, 1).sub(o)};
});
export const keyOf = (f, z, x, y) => f + '_' + z + '_' + x + '_' + y;

function makeTile(f, z, x, y, parent) {
  const half = 1 / 2 ** z,
    flat = cube(new Vector3(), f, (2 * x + 1) * half - 1, (2 * y + 1) * half - 1);
  const centre = flat.clone().setLength(MOON.radius),
    corner = new Vector3();
  let reach = 0;
  for (const i of [0, 2])
    for (const j of [0, 2])
      reach = Math.max(reach, centre.distanceTo(cube(corner, f, (2 * x + i) * half - 1, (2 * y + j) * half - 1).setLength(MOON.radius)));
  const tile = {f, z, x, y, parent, key: keyOf(f, z, x, y), half, flat, centre, reach, kids: null};
  // The tile whose stored relief it shows.
  tile.data = z > DATA_LEVEL ? parent.data : tile;
  return tile;
}
export const roots = () => Array.from({length: FACE_COUNT}, (_, f) => makeTile(f, 0, 0, 0, null));
const kidsOf = (t) => (t.kids ??= [0, 1, 2, 3].map((k) => makeTile(t.f, t.z + 1, 2 * t.x + (k & 1), 2 * t.y + (k >> 1), t)));
const width = (z) => (2 * MOON.radius) / 2 ** z;

// Chooses tiles from distance alone. Data that has not arrived never changes the mesh, so nothing pops or cracks.
export function selector() {
  const faces = roots(),
    frustum = new Frustum(),
    matrix = new Matrix4(),
    ball = new Sphere(),
    surface = new Vector3(),
    drawn = [];
  const floor = MOON.radius + MOON.lowest,
    roof = Math.sqrt((MOON.radius + MOON.highest) ** 2 - floor ** 2);
  function tileAt(f, z, x, y) {
    let t = faces[f];
    for (let bit = z - 1; bit >= 0; bit--) t = kidsOf(t)[((x >> bit) & 1) + 2 * ((y >> bit) & 1)];
    return t;
  }
  const horizonAt = (eye) => Math.sqrt(Math.max(0, eye.lengthSq() - floor * floor)) + roof;
  // level: ground height below the camera, km. Distances are taken to a sphere at that height, here and in the shader.
  function select(camera, eye, pixels, detail = 1, level = 0) {
    drawn.length = 0;
    // No camera: every direction, for the reflection probe.
    if (camera) frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const horizon = horizonAt(eye);
    // Kilometres per kilometre of tile width: closer than this times its width, a tile splits.
    const wish = (pixels * detail) / (SAMPLES * SAMPLE_PX),
      split = camera ? Math.max(LEAST_SPLIT, wish) : wish;
    function visit(tile) {
      ball.center.copy(tile.centre).sub(eye);
      ball.radius = tile.reach + MOON.highest;
      const distance = ball.center.length();
      if (distance - ball.radius > horizon || (camera && !frustum.intersectsSphere(ball))) return;
      const near = surface.copy(tile.centre).multiplyScalar(1 + level / MOON.radius).distanceTo(eye) - tile.reach * (1 + level / MOON.radius);
      if (tile.z < LAST_LEVEL && near < split * width(tile.z)) return kidsOf(tile).forEach(visit);
      if (drawn.length < MAX_DRAWN) {
        tile.distance = distance;
        tile.ease = tile.z ? split * width(tile.z - 1) : Infinity;
        drawn.push(tile);
      }
    }
    faces.forEach(visit);
    // Near tiles first: the depth test then settles far ridges in favour of the nearer one.
    for (const t of drawn) t.apart = Math.max(0, t.centre.angleTo(eye) * floor - t.reach);
    return drawn.sort((a, b) => a.distance - a.reach - (b.distance - b.reach));
  }
  return {select, faces, tileAt, horizonAt};
}

// Coordinates of a direction on the plane of a face, beyond -1 to 1 outside it. False if it points away from the face.
export function onFace(f, {x, y, z}, out) {
  const d = f < 2 ? x : f < 4 ? y : z;
  if (f & 1 ? d >= 0 : d <= 0) return false;
  out[0] = f < 2 ? y / d : f < 4 || f === 5 ? -x / d : x / d;
  out[1] = f < 4 ? (f & 1 ? -z : z) / d : y / d;
  return true;
}
// Face and face coordinates (-1 to 1) of a direction.
export function locate(n) {
  const ax = Math.abs(n.x),
    ay = Math.abs(n.y),
    az = Math.abs(n.z),
    f = ax >= ay && ax >= az ? (n.x > 0 ? 0 : 1) : ay >= az ? (n.y > 0 ? 2 : 3) : n.z > 0 ? 4 : 5,
    uv = [0, 0];
  onFace(f, n, uv);
  return [f, ...uv];
}
