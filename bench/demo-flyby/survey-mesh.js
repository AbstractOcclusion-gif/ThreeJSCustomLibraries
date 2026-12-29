import {matchWall, reviewedLots} from './frontage-evidence.js';
import * as T from 'three';
import {paintVaryings, STYLE_BYTES} from './true-colours.js';

// Prebuilt wall quads and ridge-split triangles. Only the visible index
// ranges change during a flight. One small table holds the settings and palette per building.
const vertex = `
attribute vec4 facet;
attribute vec3 openings;
attribute float observation;
attribute float building;
uniform highp sampler2D lotTable;
varying vec3 site,slope,facade;
varying vec2 detail;
${paintVaryings}
void main(){
 int id=int(building);
 ivec2 at=ivec2((id%64)*4,id/64);
 vec4 lotInfo=texelFetch(lotTable,at,0);
 vec4 roofPaint=texelFetch(lotTable,at+ivec2(1,0),0);
 // The roof covering is a byte. A whole number on top is the wall skin.
 wallSkin=floor(roofPaint.w);
 roofPaint.w-=wallSkin;
 vec4 wallPaint=texelFetch(lotTable,at+ivec2(2,0),0);
 vec4 woodPaint=texelFetch(lotTable,at+ivec2(3,0),0);
 float eave=lotInfo.x,h=lotInfo.y,rise=lotInfo.z,seed=fract(woodPaint.w);
 bool roof=facet.w<0.;
 float local=position.y<0.?lotInfo.w-eave:position.y*rise;
 site=vec3(position.x,eave+local,position.z);
 slope=roof?vec3(facet.x*rise,1.,facet.y*rise):vec3(facet.x,0.,facet.y);
 float bays=roof?1.:max(1.,floor(facet.w/(2.85+.9*seed)+.35));
 if(!roof && openings.z>0.)bays=openings.z;
 streetPlan=openings;
 evidence=vec2(observation,facet.z/max(.001,facet.w));
 float u=roof?facet.z:facet.z/facet.w*bays;
 facade=vec3(u,local,roof?1.:0.);
 detail=vec2(seed,distance(cameraPosition,site));
 vec4 paint=roof?roofPaint:wallPaint;
 coating=vec4(paint.rgb*paint.rgb,(roof?255.*roofPaint.w:floor(woodPaint.w)));
 joinery=vec4(woodPaint.rgb*woodPaint.rgb,0.);
 metric=roof?vec2(facet.z,-1.-facet.w):vec2(facet.z,-local);
 baysAndHeight=vec4(u,-local*max(1.,wallPaint.w*255.)/h,h,rise);
 gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
}`;

export function createBlockMesh(entries, shared, fragmentShader) {
  let count = 0,
    total = 0;
  entries.forEach(({hull}) => {
    count += 4 * hull.points.length + hull.triangles.length;
    total += 6 * hull.points.length + hull.triangles.length;
  });
  const g = new T.BufferGeometry();
  const attribute = (name, width, Type = Float32Array) => {
    const a = new T.BufferAttribute(new Type(count * width), width);
    g.setAttribute(name, a);
    return a;
  };
  const pos = attribute('position', 3),
    facet = attribute('facet', 4),
    observed = attribute('observation', 1, Uint8Array),
    openings = attribute('openings', 3, Uint8Array),
    ids = attribute('building', 1, Uint16Array);
  // Four texels per building instead of 28 repeated bytes per vertex.
  const table = new Float32Array(256 * 4 * Math.ceil(entries.length / 64));
  const texture = new T.DataTexture(table, 256, table.length / 1024, T.RGBAFormat, T.FloatType);
  const source = new Uint32Array(total);
  const active = new T.BufferAttribute(new Uint32Array(total), 1).setUsage(T.DynamicDrawUsage);
  g.setIndex(active);
  let v = 0,
    t = 0;
  entries.forEach((entry, index) => {
    const {hull, b} = entry;
    const skirt = -1; // negative Y selects the measured foundation in the vertex shader
    entry.start = v;
    entry.first = t;
    const {rings, triangles, points, half, across, factor} = hull;
    for (const ring of rings) {
      for (let j = 0; j < ring.length; j++) {
        const [x, z] = ring[j],
          [u, w] = ring[(j + 1) % ring.length];
        const dx = u - x,
          dz = w - z,
          length = Math.hypot(dx, dz);
        const nx = -dz / length,
          nz = dx / length;
        const candidates = hull.edges;
        const edge = candidates.find(
          (e) =>
            e.s * nx + e.c * nz > 0.999 &&
            Math.abs((x - e.x) * e.s + (z - e.z) * e.c) < 0.015 &&
            Math.hypot(e.x - x, e.z - z) <= e.span + 0.015,
        );
        const start = edge ? edge.span + (x - edge.x) * edge.c - (z - edge.z) * edge.s : 0;
        const span = edge ? 2 * edge.span : length;
        const k = v;
        if (edge) {
          (edge.quads ??= []).push(k);
          if (reviewedLots.has(entry.id)) {
            const record = matchWall(entry.id, edge);
            if (record) observed.array.fill(record.observed.upper ? 5 : record.observed.groups, k, k + 4);
          }
        }
        pos.setXYZ(v++, x, skirt, z);
        pos.setXYZ(v++, u, skirt, w);
        pos.setXYZ(v++, u, factor(u, w), w);
        pos.setXYZ(v++, x, factor(x, z), z);
        for (let r = 0; r < 4; r++) facet.setXYZW(k + r, nx, nz, start + (r === 1 || r === 2 ? length : 0), span);
        source.set([k, k + 1, k + 2, k, k + 2, k + 3], t);
        t += 6;
      }
    }
    for (let j = 0; j < triangles.length; j += 3) {
      const a = points[triangles[j]],
        c = points[triangles[j + 1]],
        d = points[triangles[j + 2]];
      const side = Math.sign(across(...a) + across(...c) + across(...d)) / half;
      for (const [x, z] of [a, c, d]) {
        pos.setXYZ(v, x, factor(x, z), z);
        facet.setXYZW(v, b.sin * side, b.cos * side, x * b.cos - z * b.sin, -1 - Math.abs(across(x, z)));
        source[t++] = v++;
      }
    }
    ids.array.fill(index, entry.start, v);
    entry.last = t;
  });
  const mesh = new T.Mesh(
    g,
    new T.ShaderMaterial({
      uniforms: {...shared, lotTable: {value: texture}},
      vertexShader: vertex,
      fragmentShader,
    }),
  );
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.name = 'BD TOPO buildings';
  mesh.renderOrder = -3;
  let used = 0;
  return {
    mesh,
    source,
    refresh(data, lots, enabled) {
      if (!enabled) return;
      entries.forEach(({id, b, hull, skin}, i) => {
        for (const e of hull.edges)
          if (e.quads)
            for (const k of e.quads) for (let j = k; j < k + 4; j++) openings.setXYZ(j, e.role, e.door, e.bays);
        const r = b.x * 0.03138 + b.z * 0.1627;
        const k = i * 16;
        table[k] = b.top;
        table[k + 1] = lots[i * 8 + 6];
        table[k + 2] = b.rise;
        table[k + 3] = b.bottom;
        for (let p = 0; p < 12; p++) table[k + 4 + p] = data[id * STYLE_BYTES + p] / 255;
        table[k + 7] += skin;
        // A small integer finish and a fractional house seed share one
        // float. RGB components are normalized exactly once.
        table[k + 15] = data[id * STYLE_BYTES + 11] + Math.min(0.99999, r - Math.floor(r));
      });
      openings.needsUpdate = true;
      texture.needsUpdate = true;
    },
    begin() {
      used = 0;
    },
    add(i) {
      const entry = entries[i];
      if (!entry) return false;
      active.array.set(source.subarray(entry.first, entry.last), used);
      used += entry.last - entry.first;
      return true;
    },
    upload() {
      g.setDrawRange(0, used);
      mesh.visible = used > 0;
      if (used) {
        active.clearUpdateRanges();
        active.addUpdateRange(0, used);
        active.needsUpdate = true;
      }
    },
    dispose() {
      texture.dispose();
      g.dispose();
      mesh.material.dispose();
    },
  };
}
