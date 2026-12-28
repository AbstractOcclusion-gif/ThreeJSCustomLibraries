import * as T from 'three';
import {SOUTH} from './coast.js';
import {PAINT, roadSurfaceGLSL} from './road-surface.js';

// One static batch of boxes that follow a line across the terrain: bridge
// decks, parapets, piers, walls and quays. Faces are lit like the village.
const BATCH = {
  range: 4200, // m from the bay centre within which a batch is drawn
  sink: [1850, 2650, 90], // m: start, end and depth of the far fade used by the harbour landmarks
};
// Stone courses, shown close up on faces flagged as masonry.
const MASONRY = {
  block: [0.9, 0.42], // m, length and height of a block
  shade: 0.3, // brightness spread between blocks
  joint: [0.05, 0.45], // share of a block taken by its joint, and the joint's darkness
  fade: [60, 260], // m over which the courses give way to a flat tone
};
const NO_LANE = [0, 0, 0, 0];
const float = (n) => n.toFixed(4);

export function createStripMesh(name, uniforms, lighting) {
  const positions = [],
    normals = [],
    swatches = [],
    lanes = [];
  const a = new T.Vector3(),
    b = new T.Vector3(),
    n = new T.Vector3();
  // Four corners in any order around the face; `out` says which way it looks.
  // colour: linear RGB, then 1 for masonry. lane: a deck top's half width,
  // surface level and rail flag, painted from each corner's offset.
  function quad(corners, out, colour, lane) {
    n.crossVectors(a.subVectors(corners[1], corners[0]), b.subVectors(corners[3], corners[0])).normalize();
    const order = n.dot(out) < 0 ? [0, 3, 2, 0, 2, 1] : [0, 1, 2, 0, 2, 3];
    if (n.dot(out) < 0) n.negate();
    for (const i of order) {
      positions.push(corners[i].x, corners[i].y, corners[i].z);
      normals.push(n.x, n.y, n.z);
      swatches.push(colour[0], colour[1], colour[2], colour[3] ?? 0);
      lanes.push(...(lane ? [corners[i].offset, ...lane] : NO_LANE));
    }
  }
  // A box between two stations {x, z}: `side` metres off the axis, `half`
  // wide, with its own bottom and top height at each end. An open box has
  // only its top and two long faces, for runs that meet end to end.
  function slab(p, q, side, half, bottoms, tops, colour, {lane, open = false, miters} = {}) {
    const dx = q.x - p.x,
      dz = q.z - p.z,
      length = Math.hypot(dx, dz);
    const along = new T.Vector3(dx / length, 0, dz / length),
      across = new T.Vector3(-along.z, 0, along.x);
    // Optional along-edge shifts per metre of offset. Adjacent runs can
    // share a mitred end face at a bend without leaving a wedge of water.
    const corner = (s, w, y) => {
      const offset = side + w * half;
      const shift = miters ? miters[s === p ? 0 : 1] * offset : 0;
      return Object.assign(
        new T.Vector3(s.x + across.x * offset + along.x * shift, y, s.z + across.z * offset + along.z * shift),
        {offset},
      );
    };
    const [pl, pr, ql, qr] = [
      [p, 1, 0],
      [p, -1, 0],
      [q, 1, 1],
      [q, -1, 1],
    ].map(([s, w, end]) => ({low: corner(s, w, bottoms[end]), high: corner(s, w, tops[end])}));
    quad([pl.high, pr.high, qr.high, ql.high], new T.Vector3(0, 1, 0), colour, lane);
    quad([pl.low, ql.low, ql.high, pl.high], across, colour);
    quad([pr.low, qr.low, qr.high, pr.high], across.clone().negate(), colour);
    if (open) return;
    quad([pl.low, pr.low, qr.low, ql.low], new T.Vector3(0, -1, 0), colour);
    quad([pl.low, pr.low, pr.high, pl.high], along.clone().negate(), colour);
    quad([ql.low, qr.low, qr.high, ql.high], along, colour);
  }
  // Call once every face is in. The batch then only needs update and dispose.
  function finish() {
    const geometry = new T.BufferGeometry();
    for (const [key, values, width] of [
      ['position', positions, 3],
      ['normal', normals, 3],
      ['swatch', swatches, 4],
      ['lane', lanes, 4],
    ])
      geometry.setAttribute(key, new T.Float32BufferAttribute(values, width));
    const [near, far, depth] = BATCH.sink;
    const material = new T.ShaderMaterial({
      uniforms,
      vertexShader: `
 attribute vec4 swatch,lane;
 varying vec3 site,slope;
 varying vec4 pigment,deck;
 void main(){
  site=position; slope=normal; pigment=swatch; deck=lane;
  site.y-=smoothstep(${near}.,${far}.,distance(cameraPosition,position))*${depth}.;
  gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
 }`,
      fragmentShader: `
 varying vec3 site,slope;
 varying vec4 pigment,deck;
 ${lighting}
 ${roadSurfaceGLSL}
 void main(){
  vec3 base=pigment.rgb;
  if(pigment.a>.5){
   float closeUp=1.-smoothstep(${float(MASONRY.fade[0])},${float(MASONRY.fade[1])},distance(cameraPosition,site));
   vec2 course=vec2(dot(site.xz,vec2(slope.z,-slope.x)),site.y)/vec2(${MASONRY.block.map(float).join(',')});
   course.x+=.5*mod(floor(course.y),2.);
   vec2 gap=abs(fract(course)-.5);
   base*=1.+closeUp*${float(MASONRY.shade)}*(fract(dot(floor(course),vec2(.382,.736)))-.5);
   if(slope.y<.5)base*=1.-closeUp*${float(MASONRY.joint[1])}*step(.5-${float(MASONRY.joint[0])},max(gap.x,gap.y));
  }
  // Inside the carriageway or track bed a deck looks like the ground it joins.
  if(abs(deck.x)<deck.y){
   float footprint=max(length(dFdx(site.xz)),length(dFdy(site.xz)));
   base=roadSurface(pigment.rgb,abs(deck.x),deck.yzw,1.,max(footprint,${PAINT.softness}),footprint,-1.);
  }
  gl_FragColor=vec4(illuminate(site,normalize(slope),base,vec3(0.)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`,
    });
    const mesh = new T.Mesh(geometry, material);
    mesh.name = name;
    mesh.renderOrder = -3;
    return {
      mesh,
      update(camera, on = true) {
        const p = camera.position;
        mesh.visible = on && p.x * p.x + p.y * p.y + (p.z - SOUTH) ** 2 < BATCH.range ** 2;
      },
      dispose() {
        geometry.dispose();
        material.dispose();
        mesh.removeFromParent();
      },
    };
  }
  return {slab, finish};
}
