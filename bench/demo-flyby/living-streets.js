import * as T from 'three';
import {frenchSigns} from './french-signs.js';
import {railPoint, guard} from './vermeille.js';

// Entries are driven by world landmarks so a resampled road retains its signs.
// +1 follows Collioure to Banyuls, -1 faces returning drivers.
export function streetPlan(network) {
  const {points, nearest} = network;
  const faces = [],
    walks = [];
  function add(p, name, dir = 1, side = -dir, extra = 0) {
    faces.push({p, name, dir, side, extra});
  }
  function town(x, z, n, inbound) {
    const p = nearest(x, z);
    add(p, 'EB10' + n, inbound);
    add(p, 'EB20' + n, -inbound);
  }
  add(nearest(165, 791), 'direction');
  add(network.dock.at(-5), 'AB3a', 1);
  town(851, 820, 0, -1);
  town(1333, 844, 1, 1);
  town(2020, 1890, 1, -1);
  town(3410, 4672, 2, 1);
  for (const [x, z, name, dir] of [
    [185, 790, 'B14-30', 1],
    [485, 610, 'B14-30', -1],
    [637, 790, 'A1a', 1],
    [1112, 844, 'B14-50', 1],
    [1645, 1035, 'B14-30', 1],
    [1687, 1570, 'AB3a', 1],
    [1978, 1807, 'B14-30', -1],
    [1661, 1995, 'AB3a', 1],
    [1836, 2024, 'D914', 1],
    [1942, 1999, 'B14-70', 1],
    [2450, 2074, 'A1a', 1],
    [2591, 2156, 'A1b', -1],
    [2628, 2563, 'A1a', 1],
    [2594, 2740, 'A1a', -1],
    [2858, 2783, 'B14-50', 1],
    [2981, 2975, 'AB3a', 1],
    [2830, 3500, 'B14-70', 1],
    [2822, 3770, 'A1a', 1],
    [2741, 3982, 'A1b', -1],
    [2821, 4140, 'B14-50', 1],
    [3105, 4630, 'D914', -1],
    [3480, 4720, 'B14-30', 1],
  ])
    add(nearest(x, z), name, dir);
  for (const [x, z] of [
    [1690, 1104],
    [1810, 1386],
    [3405, 4866],
  ]) {
    const p = nearest(x, z);
    walks.push(p.s);
    for (const d of [1, -1]) add(points[points.length - 1 - p.i - 2 * d], 'C20a', d);
  }
  for (const [x, z] of [
    [2595, 2120],
    [2490, 2370],
    [2654, 2623],
    [2502, 2704],
    [2731, 3932],
    [2823, 4175],
    [3481, 4717],
  ]) {
    const p = nearest(x, z),
      j = points.length - 1 - p.i;
    const a = points[j - 5],
      b = points[j + 5];
    const side = Math.sign(a.nx * b.nz - a.nz * b.nx);
    if (side) add(p, side > 0 ? 'J4R' : 'J4L', 1, side, 1);
  }
  return {faces, walks};
}

// One atlas and one draw for the steelwork, signs, delineators and street bollards.
export function showStreets(network, plan, scene, {shared, illumination}) {
  const {canvas, faces} = frenchSigns();
  const atlas = new T.CanvasTexture(canvas);
  atlas.colorSpace = T.SRGBColorSpace;
  const pos = [],
    uv = [],
    rgb = [],
    batches = [];
  const zinc = [0.32, 0.37, 0.38],
    dark = [0.058, 0.064, 0.067],
    chalk = [0.75, 0.72, 0.63],
    amber = [0.9, 0.26, 0.025];
  let group;
  function start(p) {
    group = {x: p.x, z: p.z, at: pos.length / 3, n: 0};
    batches.push(group);
  }
  function face(a, b, c, d, colour, tex) {
    const [u, v, w, h] = tex ?? [-1, -1, -1, -1];
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    uv.push(u, v, w, v, w, h, u, v, w, h, u, h);
    for (let k = 0; k < 6; k++) rgb.push(...colour);
    group.n += 6;
  }
  function post(x, y, z, r, h, colour) {
    const corners = [
      [-r, -r],
      [r, -r],
      [r, r],
      [-r, r],
    ].map(([u, v]) => [x + u, y, z + v]);
    const top = corners.map(([a, b, c]) => [a, b + h, c]);
    for (let j = 0; j < 4; j++) {
      const k = (j + 1) % 4;
      face(corners[j], top[j], top[k], corners[k], colour);
    }
    face(...top.reverse(), colour);
  }
  for (const {p, name, dir, side, extra} of plan.faces) {
    start(p);
    const {width: w, height: h, uv: tex} = faces.get(name);
    const town = name.startsWith('EB') || name === 'direction',
      low = name.startsWith('J4');
    const y = p.y + (low ? 0.58 : town ? 1.18 : 1.28);
    const x = p.x + p.nx * side * (p.w + 0.45 + w / 2),
      z = p.z + p.nz * side * (p.w + 0.45 + w / 2);
    // A slight rotation toward approaching traffic keeps a chevron legible in a bend.
    const j = network.points.length - 1 - p.i;
    const a = p.dock
      ? network.dock[p.i - 2]
      : network.points[Math.max(0, Math.min(network.points.length - 1, j - dir * (extra ? 6 : 2)))];
    const dx = x - a.x,
      dz = z - a.z,
      k = (0.5 * w) / Math.hypot(dx, dz);
    const vertex = (t, b) => [x - t * dz * k, y + b * h, z + t * dx * k];
    face(vertex(-1, 0), vertex(1, 0), vertex(1, 1), vertex(-1, 1), chalk, tex);
    for (const t of town || low ? [-0.62, 0.62] : [0]) {
      const [u, , v] = vertex(t, 0);
      post(u + dx * k * 0.07, p.y - 0.65, v + dz * k * 0.07, 0.038, y - p.y + 0.65 + h * 0.85, zinc);
    }
  }
  const points = network.points;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      p = points[i],
      side = guard(a);
    if (side && side === guard(p)) {
      start(p);
      const pt = (q, h) => railPoint(q, side, h);
      const [x, y, z] = pt(p, 0);
      post(x, y - 0.33, z, 0.056, 1, zinc);
      face(pt(a, 0.44), pt(p, 0.44), pt(p, 0.54), pt(a, 0.54), zinc);
      face(pt(a, 0.6), pt(p, 0.6), pt(p, 0.7), pt(a, 0.7), zinc);
      face(pt(a, 0.54), pt(p, 0.54), pt(p, 0.6), pt(a, 0.6), dark);
      if (i % 4 === 0) post(x, y + 0.7, z, 0.058, 0.075, amber);
    }
    if (p.x > 1640 && p.x < 1864 && p.z >= 1285 && p.z < 1550 && i % 2 === 0) {
      start(p);
      const [x, y, z] = railPoint(p, 1, 0.04);
      post(x, y - 0.4, z, 0.096, 1.04, dark);
      post(x, y + 0.64, z, 0.099, 0.085, chalk);
      post(x, y + 0.725, z, 0.096, 0.065, dark);
    }
    if (p.z > 2130 && p.z < 4620 && i % 12 === 0) {
      start(p);
      const [x, y, z] = railPoint(p, -1.03, 0);
      post(x, y - 0.5, z, 0.085, 1.19, chalk);
      post(x, y + 0.69, z, 0.086, 0.2, dark);
      post(x, y + 0.89, z, 0.086, 0.08, chalk);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setAttribute('pigment', new T.Float32BufferAttribute(rgb, 3));
  geo.computeVertexNormals();
  const index = new T.BufferAttribute(new Uint32Array(pos.length / 3), 1).setUsage(T.DynamicDrawUsage);
  geo.setIndex(index);
  geo.setDrawRange(0, 0);
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {...shared, plates: {value: atlas}},
    vertexShader: `
 attribute vec3 pigment;
 varying vec3 place,shade,paint;
 varying vec2 signUV;
 void main(){place=position;shade=normal;paint=pigment;signUV=uv;
 gl_Position=projectionMatrix*viewMatrix*vec4(place,1.);}`,
    fragmentShader: `
 varying vec3 place,shade,paint;
 varying vec2 signUV;
 uniform sampler2D plates;
 ${illumination}
 void main(){
 vec3 base=paint,emission=vec3(0.);
 if(signUV.x>=0.){
 vec4 image=texture2D(plates,signUV);
 if(image.a<.42)discard;
 base=gl_FrontFacing?image.rgb:vec3(.27,.29,.30);
 if(gl_FrontFacing)emission=base*.18*(1.-smoothstep(8.,48.,distance(cameraPosition,place)));
 }
 gl_FragColor=vec4(illuminate(place,normalize(gl_FrontFacing?shade:-shade),base,emission),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  });
  const mesh = new T.Mesh(geo, material);
  mesh.name = 'Living Streets';
  scene.add(mesh);
  let x = Infinity,
    z = 0;
  return {
    mesh,
    update(p) {
      if ((x - p.x) ** 2 + (z - p.z) ** 2 < 100) return;
      x = p.x;
      z = p.z;
      let count = 0;
      for (const b of batches)
        if ((x - b.x) ** 2 + (z - b.z) ** 2 < 130 ** 2)
          for (let k = 0; k < b.n; k++) index.array[count++] = b.at + k;
      index.clearUpdateRanges();
      index.addUpdateRange(0, count);
      index.needsUpdate = true;
      geo.setDrawRange(0, count);
    },
    dispose() {
      mesh.removeFromParent();
      geo.dispose();
      material.dispose();
      atlas.dispose();
    },
  };
}
