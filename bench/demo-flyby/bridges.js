import * as T from 'three';
import {SOUTH} from './coast.js';
import {PAINT, roadSurfaceGLSL} from './road-surface.js';

// One static batch for every BD TOPO span that leaves the ground. The deck
// runs on a straight grade between its two landings, so it always meets the
// painted road, and never dips below the terrain in between.
const SPAN = {
  station: 8, // m between deck sections
  kerb: 0.45, // m of deck outside the carriageway on each side
  deck: 0.9, // m of slab thickness
  lift: 0.12, // m above the terrain where a deck lands on it
  parapet: {road: 0.95, rail: 1.15}, // m above the deck
  parapetHalf: 0.14, // m
  open: 3.2, // m of clearance from which a span stands on piers
  footing: 0.6, // m that walls and piers continue below ground
  pier: {every: 16, length: 1.4, share: 0.8}, // m apart, m along, share of deck width
  range: 4200, // m from the bay centre within which the batch is drawn
  sink: [1850, 2650, 90], // m: start, end and depth of the far fade used by the harbour landmarks
};
// Linear albedo of the structure: concrete for roads, stone for the railway.
const BODY = {road: [0.42, 0.41, 0.39], rail: [0.36, 0.25, 0.17]};
const NO_LANE = [0, 0, 0, 0];

// Stations along one span: position, deck height and ground height.
function profile(points, world) {
  const stations = [];
  let length = 0;
  for (let i = 1; i < points.length; i++) length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  if (length < 1) return stations;
  const [first, last] = [points[0], points[points.length - 1]].map(([x, z]) => world.heightAt(x, z));
  let travelled = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1],
      [bx, bz] = points[i];
    const leg = Math.hypot(bx - ax, bz - az),
      steps = Math.max(1, Math.ceil(leg / SPAN.station));
    for (let k = i === 1 ? 0 : 1; k <= steps; k++) {
      const x = T.MathUtils.lerp(ax, bx, k / steps),
        z = T.MathUtils.lerp(az, bz, k / steps),
        ground = world.heightAt(x, z);
      const grade = T.MathUtils.lerp(first, last, (travelled + (leg * k) / steps) / length);
      stations.push({x, z, ground, y: Math.max(grade, ground) + SPAN.lift});
    }
    travelled += leg;
  }
  return stations;
}

export function createBridges(spans, world, uniforms, lighting, buildings) {
  const positions = [],
    normals = [],
    swatches = [],
    lanes = [];
  const a = new T.Vector3(),
    b = new T.Vector3(),
    n = new T.Vector3();
  // Four corners in any order around the face; `out` says which way it looks.
  // A deck top also carries each corner's offset from the axis and its kind.
  function quad(corners, out, colour, lane) {
    n.crossVectors(a.subVectors(corners[1], corners[0]), b.subVectors(corners[3], corners[0])).normalize();
    const order = n.dot(out) < 0 ? [0, 3, 2, 0, 2, 1] : [0, 1, 2, 0, 2, 3];
    if (n.dot(out) < 0) n.negate();
    for (const i of order) {
      positions.push(corners[i].x, corners[i].y, corners[i].z);
      normals.push(n.x, n.y, n.z);
      swatches.push(...colour);
      lanes.push(...(lane ? [corners[i].offset, ...lane] : NO_LANE));
    }
  }
  // A box between two stations: `side` metres off the axis, `half` wide,
  // with its own bottom and top height at each end.
  function slab(p, q, side, half, bottoms, tops, colour, lane) {
    const dx = q.x - p.x,
      dz = q.z - p.z,
      length = Math.hypot(dx, dz);
    const along = new T.Vector3(dx / length, 0, dz / length),
      across = new T.Vector3(-along.z, 0, along.x);
    const corner = (s, w, y) =>
      Object.assign(new T.Vector3(s.x + across.x * (side + w * half), y, s.z + across.z * (side + w * half)), {
        offset: side + w * half,
      });
    const [pl, pr, ql, qr] = [
      [p, 1, 0],
      [p, -1, 0],
      [q, 1, 1],
      [q, -1, 1],
    ].map(([s, w, end]) => ({low: corner(s, w, bottoms[end]), high: corner(s, w, tops[end])}));
    quad([pl.high, pr.high, qr.high, ql.high], new T.Vector3(0, 1, 0), colour, lane);
    quad([pl.low, pr.low, qr.low, ql.low], new T.Vector3(0, -1, 0), colour);
    quad([pl.low, ql.low, ql.high, pl.high], across, colour);
    quad([pr.low, qr.low, qr.high, pr.high], across.clone().negate(), colour);
    quad([pl.low, pr.low, pr.high, pl.high], along.clone().negate(), colour);
    quad([ql.low, qr.low, qr.high, ql.high], along, colour);
  }
  for (const {kind, width, level, points} of spans) {
    const stations = profile(points, world);
    const body = BODY[kind],
      half = width / 2 + SPAN.kerb,
      wall = SPAN.parapet[kind],
      lane = [width / 2, level, kind === 'rail' ? 1 : 0];
    let sincePier = 0;
    for (let i = 1; i < stations.length; i++) {
      const p = stations[i - 1],
        q = stations[i];
      const length = Math.hypot(q.x - p.x, q.z - p.z);
      if (length < 0.05) continue;
      const tops = [p.y, q.y],
        soffit = [p.y - SPAN.deck, q.y - SPAN.deck];
      const standing = Math.min(p.y - p.ground, q.y - q.ground) >= SPAN.open;
      // Low spans are solid down to the ground, like a culvert or an embankment wall.
      const bottoms = standing ? soffit : [p.ground - SPAN.footing, q.ground - SPAN.footing];
      slab(p, q, 0, half, bottoms, tops, body, lane);
      for (const side of [-1, 1])
        slab(p, q, side * (half - SPAN.parapetHalf), SPAN.parapetHalf, tops, [p.y + wall, q.y + wall], body);
      const base = Math.min(...bottoms),
        angle = Math.atan2(p.z - q.z, q.x - p.x);
      buildings?.box((p.x + q.x) / 2, (p.z + q.z) / 2, base, length, Math.max(...tops) + wall - base, 2 * half, angle);
      sincePier += length;
      if (!standing || sincePier < SPAN.pier.every) continue;
      sincePier = 0;
      const t = SPAN.pier.length / 2 / length;
      const foot = {x: q.x - (q.x - p.x) * t, z: q.z - (q.z - p.z) * t},
        head = {x: q.x + (q.x - p.x) * t, z: q.z + (q.z - p.z) * t};
      const ground = q.ground - SPAN.footing;
      slab(foot, head, 0, half * SPAN.pier.share, [ground, ground], [soffit[1], soffit[1]], body);
      buildings?.box(q.x, q.z, ground, SPAN.pier.length, soffit[1] - ground, 2 * half * SPAN.pier.share, angle);
    }
  }
  const geometry = new T.BufferGeometry();
  for (const [name, values, width] of [
    ['position', positions, 3],
    ['normal', normals, 3],
    ['swatch', swatches, 3],
    ['lane', lanes, 4],
  ])
    geometry.setAttribute(name, new T.Float32BufferAttribute(values, width));
  const [near, far, depth] = SPAN.sink;
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader: `
 attribute vec3 swatch;
 attribute vec4 lane;
 varying vec3 site,slope,pigment;
 varying vec4 deck;
 void main(){
  site=position; slope=normal; pigment=swatch; deck=lane;
  site.y-=smoothstep(${near}.,${far}.,distance(cameraPosition,position))*${depth}.;
  gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
 }`,
    fragmentShader: `
 varying vec3 site,slope,pigment;
 varying vec4 deck;
 ${lighting}
 ${roadSurfaceGLSL}
 void main(){
  vec3 base=pigment;
  // Inside the carriageway or track bed a deck looks like the ground it joins.
  if(abs(deck.x)<deck.y){
   float footprint=max(length(dFdx(site.xz)),length(dFdy(site.xz)));
   base=roadSurface(pigment,abs(deck.x),deck.yzw,1.,max(footprint,${PAINT.softness}),footprint);
  }
  gl_FragColor=vec4(illuminate(site,normalize(slope),base,vec3(0.)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'Bridges';
  mesh.renderOrder = -3;
  return {
    mesh,
    update(camera, on = true) {
      const p = camera.position;
      mesh.visible = on && p.x * p.x + p.y * p.y + (p.z - SOUTH) ** 2 < SPAN.range ** 2;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      mesh.removeFromParent();
    },
  };
}
