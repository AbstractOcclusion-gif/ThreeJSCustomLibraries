import {Frustum, Matrix4, Sphere, Vector3} from 'three';
import {cube, FACE_COUNT} from '../demo-earth/terrain/projection.js';
import {MOON} from './body.js';

export const CELLS = 24, // grid squares across one drawn tile
  DATA_LEVEL = 5, // finest level with real relief
  LAST_LEVEL = 8, // beyond DATA_LEVEL the mesh refines inside the same data
  SAMPLES = 256, // relief samples across a tile
  SAMPLE_PX = 1.25, // a tile splits when its samples grow past this on screen
  MAX_DRAWN = 640,
  MORPH = [0.85, 0.94]; // share of the split distance over which a tile eases into its parent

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
  return {f, z, x, y, parent, key: keyOf(f, z, x, y), half, flat, centre, reach, kids: null};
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
    drawn = [];
  const floor = MOON.radius + MOON.lowest,
    roof = Math.sqrt((MOON.radius + MOON.highest) ** 2 - floor ** 2);
  function select(camera, eye, pixels, detail = 1) {
    drawn.length = 0;
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const horizon = Math.sqrt(Math.max(0, eye.lengthSq() - floor * floor)) + roof;
    // Kilometres per kilometre of tile width: closer than this times its width, a tile splits.
    const split = (pixels * detail) / (SAMPLES * SAMPLE_PX);
    function visit(tile) {
      ball.center.copy(tile.centre).sub(eye);
      ball.radius = tile.reach + MOON.highest;
      const distance = ball.center.length();
      if (distance - ball.radius > horizon || !frustum.intersectsSphere(ball)) return;
      if (tile.z < LAST_LEVEL && distance - ball.radius < split * width(tile.z)) return kidsOf(tile).forEach(visit);
      if (drawn.length < MAX_DRAWN) {
        tile.distance = distance;
        tile.ease = tile.z ? split * width(tile.z - 1) : Infinity;
        drawn.push(tile);
      }
    }
    faces.forEach(visit);
    // Near tiles first: the depth test then settles far ridges in favour of the nearer one.
    return drawn.sort((a, b) => a.distance - a.reach - (b.distance - b.reach));
  }
  return {select, faces};
}

// Face and face coordinates (-1 to 1) of a direction.
export function locate(n) {
  const {x, y, z} = n,
    ax = Math.abs(x),
    ay = Math.abs(y),
    az = Math.abs(z);
  if (ax >= ay && ax >= az) return x > 0 ? [0, y / x, z / x] : [1, y / x, -z / x];
  if (ay >= az) return y > 0 ? [2, -x / y, z / y] : [3, -x / y, -z / y];
  return z > 0 ? [4, x / z, y / z] : [5, -x / z, y / z];
}
