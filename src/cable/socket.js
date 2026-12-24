// The end of a wire rope: a cast open socket with its pin. The rope enters the cone from -x; the pin is at the origin.
import {BoxGeometry, CylinderGeometry, LatheGeometry, Vector2} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const SIDES = 20;
// The body turned on a lathe, in cable radii: [distance from the pin, radius], from the rope to the fork.
const BODY = [[-9, 1.05], [-9, 1.5], [-8.4, 1.65], [-8.1, 1.65], [-8, 1.45], [-4.4, 2.5], [-4.2, 2.75], [-3.4, 2.75], [-3.2, 2.5], [-2.9, 2.4], [-2.9, 0]];
const LUG = {length: 3.4, height: 2.6, thick: 0.7, apart: 1.75};            // the two arms of the fork, in cable radii
const EYE = {radius: 1.75, thick: 0.8}, PIN = {radius: 0.75, length: 5.6}, HEAD = {radius: 1.15, length: 0.45};

export function createSocketGeometry(radius) {
  if (!(radius > 0)) throw Error('A cable socket needs the radius of the cable');
  const turned = new LatheGeometry(BODY.map(([x, r]) => new Vector2(r, x)), SIDES).rotateZ(-Math.PI / 2), round = (r, length, z = 0) => new CylinderGeometry(r, r, length, SIDES).rotateX(Math.PI / 2).translate(0, 0, z);
  const parts = [turned, round(PIN.radius, PIN.length)];
  for (const side of [-1, 1]) {
    parts.push(new BoxGeometry(LUG.length, LUG.height, LUG.thick).translate(-LUG.length / 2, 0, side * LUG.apart), round(EYE.radius, EYE.thick, side * LUG.apart), round(HEAD.radius, HEAD.length, side * PIN.length / 2));
  }
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return geometry.scale(radius, radius, radius);
}
