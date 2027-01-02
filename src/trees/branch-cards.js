import * as T from 'three';
import {hash2} from '../core/hash.js';

// A needle spray starts on the same centreline as the wood. Each textured
// quad carries its own twig and secondary shoots. Distances are expressed
// in crown radii, with yCompensation converting back to template height.
export function branchCards(out, push, profile, path, seed, band, rect, leader = false) {
  const {cards: C} = profile, style = C.onBranches;
  const [u,v,w,h] = rect;
  const [base, elbow, end] = path;
  const length = base.distanceTo(elbow) + elbow.distanceTo(end);
  const pivot = base.distanceTo(elbow) / length;
  const count = leader ? style.leaderCount : Math.round(style.minimum + length * style.perRadius);
  const azimuth = Math.atan2(end.z, end.x);
  const root = new T.Vector3(), right = new T.Vector3(), forward = new T.Vector3();
  const corner = new T.Vector3(), normal = new T.Vector3(), shade = new T.Color();
  for (let i=0; i<count; i++) {
    const t = T.MathUtils.lerp(style.start, 1, (i + hash2(seed,i,0)) / count);
    if (t <= pivot) root.lerpVectors(base, elbow, t/pivot);
    else root.lerpVectors(elbow, end, (t-pivot)/(1-pivot));
    const top = T.MathUtils.smoothstep(root.y, style.taper, 1);
    const yaw = leader ? i * Math.PI * (3-Math.sqrt(5)) :
      azimuth + (i % 2 ? 1 : -1) * hash2(seed,i,1) * style.sweep;
    const rise = T.MathUtils.lerp(...style.rise, hash2(seed,i,2)) + top * style.lift;
    forward.set(Math.cos(yaw), rise, Math.sin(yaw)).normalize();
    right.set(forward.z,0,-forward.x).normalize().applyAxisAngle(forward, (hash2(seed,i,3)-.5)*Math.PI);
    const size = T.MathUtils.lerp(...C.size, hash2(seed,i,4)) * (1-top*style.tipReduction);
    const width = size * style.aspect;
    const offset = out.positions.length/3;
    const light = T.MathUtils.lerp(...style.shade, t) * (1+C.tintJitter*(2*hash2(seed,i,5)-1));
    for (const [x,y] of [[0,0],[1,0],[1,1],[0,1]]) {
      corner.copy(right).multiplyScalar((x-.5)*width).addScaledVector(forward, (y-style.stem)*size);
      corner.y *= C.yCompensation;
      corner.add(root);
      normal.set(corner.x,style.normalLift,corner.z).normalize();
      shade.setScalar(light * (y ? 1 : style.innerShade));
      push(out, corner, normal, [u+x*w,v+y*h], shade, band(root.y), 1);
    }
    out.index.push(offset,offset+1,offset+2,offset,offset+2,offset+3);
  }
}

// Inscribe the limb's root ring inside the tapered trunk, even between
// adjacent trunk vertices and at the narrowest end of the joint.
export function jointScale(P, base, trunkTop) {
  const {trunk,branches} = P;
  const high = (base.y+branches.radius+trunk.belowGround)/(trunkTop+trunk.belowGround);
  const radius = T.MathUtils.lerp(trunk.radiusBottom,trunk.radiusTop,Math.min(1,high));
  const inside = radius * Math.cos(Math.PI/trunk.sides);
  return Math.min(1,inside * P.cards.onBranches.seat/branches.radius);
}
