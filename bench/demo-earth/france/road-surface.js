import {BufferAttribute, BufferGeometry} from 'three';
import {CELLS, BASE_VERTICES} from './road-mesh.js';
import {id} from './grid.js';
import {waySize} from './ways.js';
import {overlayKey} from './overlays.js';
import {terrainBounds} from './visibility.js';

const FADE_SECONDS = .55;
const PHASE_EPSILON = .00001;

// Restore the exact underlying triangle at each inserted point. Also run
// after a shelf update, which writes the original samples in place.
export function interpolateEdges(attribute, pairs) {
  const values = attribute.array, width = attribute.itemSize;
  let p = BASE_VERTICES * width;
  for (let k=0; k<pairs.length; k+=2) {
    const a = pairs[k]*width, b = pairs[k+1]*width;
    for (let j=0; j<width; j++) values[p++] = (values[a+j]+values[b+j])*.5;
  }
}
export function refreshEdges(g) {
  const pairs = g.userData.road?.pairs;
  if (!pairs) return;
  for (const [name,attr] of Object.entries(g.attributes))
    if (name !== 'roadGrade') interpolateEdges(attr,pairs);
}

function install(view, result) {
  const old = view.land.geometry, g = new BufferGeometry();
  const road = result?.index ? result : null;
  const count = BASE_VERTICES + (road ? road.pairs.length/2 : 0);
  for (const [name,attr] of Object.entries(old.attributes)) {
    if (name === 'roadGrade') continue;
    const values = new Float32Array(count*attr.itemSize);
    values.set(attr.array.subarray(0,BASE_VERTICES*attr.itemSize));
    const next = new BufferAttribute(values,attr.itemSize);
    if (road) interpolateEdges(next,road.pairs);
    g.setAttribute(name,next);
  }
  g.userData.seat = old.userData.seat;
  g.userData.coastSeat = old.userData.coastSeat;
  if (road) {
    g.userData.road = road;
    g.userData.baseIndex = old.userData.baseIndex ?? old.userData.originalIndex;
    g.setAttribute('roadGrade',new BufferAttribute(road.grade,3));
    g.setIndex(new BufferAttribute(road.index.slice(),1));
  } else {
    g.setIndex(new BufferAttribute(old.userData.baseIndex.slice(),1));
  }
  terrainBounds(g,CELLS);
  view.land.geometry = g;
  view.bytes = 0;
  old.dispose();
}

// Lookup in the complete triangles, independent of the current view frustum.
export function roadOffset(view, u, v) {
  const blend = view?.uniforms?.roadBlend?.value;
  if (!blend || u<=0 || v<=0 || u>=1 || v>=1) return 0;
  const g = view.land.geometry, road = g.userData.road;
  if (!road) return 0;
  const {starts,index,grade} = road, uv = g.attributes.uv.array;
  const cell = (Math.floor(v*CELLS)+1)*(CELLS+2)+1+Math.floor(u*CELLS);
  for (let i=starts[cell]; i<starts[cell+1]; i+=3) {
    const a=index[i], b=index[i+1], c=index[i+2];
    const x=uv[a*2], y=uv[a*2+1], dx=u-x, dy=v-y;
    const bx=uv[b*2]-x, by=uv[b*2+1]-y, cx=uv[c*2]-x, cy=uv[c*2+1]-y;
    const d=bx*cy-cx*by;
    const s=(dx*cy-dy*cx)/d, t=(dy*bx-dx*by)/d;
    if (s>=-PHASE_EPSILON && t>=-PHASE_EPSILON && s+t<=1+PHASE_EPSILON)
      return blend*((1-s-t)*grade[3*a]+s*grade[3*b]+t*grade[3*c]);
  }
  return 0;
}

// A z16 page can borrow either a z15 IGN quarter or a global z14
// overlay. Follow the actual atlas owner through country transitions.
function roadMap(p, pages) {
  const fine = p.z===16, x = fine ? p.x>>2 : p.x, y = fine ? p.y>>2 : p.y;
  const source = fine ? pages.get(id(14,x,y)) : p;
  const q = fine ? ((p.x&2)>>1)+(p.y&2) : 0;
  const resident = source?.view?.quarters?.[q];
  if (!resident) return;
  if (fine) {
    const local = pages.get(id(15,p.x>>1,p.y>>1))?.map;
    if (local?.ways===resident) return local;
  }
  const world = pages.get(overlayKey(x,y))?.map;
  if (world?.ways===resident) return world;
}

// At most one extra job in the existing worker. Publish at most one
// replacement mesh in a frame. Never apply a response to a recycled page.
export function roadSurfaces() {
  let pending = null;
  const covered = new Set();
  return function update(stream, enabled, dt) {
    if (!stream) {pending=null; covered.clear(); return;}
    let candidate, changed = false;
    const {pages,stats} = stream;
    if (pending && pending.stream!==stream) pending=null;
    covered.clear();
    for (const p of pages.values()) {
      if (p.z===16 && p.view?.land) covered.add(id(14,p.x>>2,p.y>>2));
    }
    stats.roadPages = stats.roadVertices = stats.roadBytes = 0;
    for (const p of pages.values()) {
      const view = p.view;
      if (!view?.land || (p.z!==16 && p.z!==14)) continue;
      const map = enabled && !covered.has(p.page) ? roadMap(p,pages) : null;
      const wanted = map?.roadLines;
      const blend = view.uniforms.roadBlend;
      const current = view.land.geometry.userData.road;
      const matches = wanted && view.roadSource===wanted;
      blend.value = matches && current ? Math.min(1,blend.value+dt/FADE_SECONDS)
        : Math.max(0,blend.value-dt/FADE_SECONDS);
      if (current) {
        stats.roadPages++;
        stats.roadVertices += current.pairs.length/2;
        stats.roadBytes += current.index.byteLength+current.pairs.byteLength+current.starts.byteLength;
      }
      if (!matches && !blend.value && !changed && current) {
        install(view,null);
        view.roadSource=null;
        changed=true;
      }
      if (!wanted || matches || current) continue;
      if (!candidate || p.score < candidate.p.score) candidate={p,view,map,lines:wanted};
    }
    if (pending && !pending.result) return;
    if (pending) {
      const {p,view,lines,result} = pending;
      if (enabled && p.view===view && pages.get(p.page)===p && !covered.has(p.page) && roadMap(p,pages)?.roadLines===lines) {
        if (changed) return;
        view.roadSource=lines;
        if (result.index) install(view,result);
      }
      pending=null;
      return;
    }
    if (!candidate || changed || stream.dead || stream.jobs.size>2) return;
    const {p,map,lines} = candidate, ticket=++stream.serial;
    const scale=p.z===14 ? 1 : map.ways.length===waySize*waySize*4 ? 4 : 2;
    const {h,valid}=p.dem;
    const t={dem:{h,valid}, lines, ways:map.ways, span:p.span, scale, ox:p.x%scale, oy:p.y%scale};
    const job = pending = {...candidate,stream,result:null};
    const resolve = value => {job.result=value;};
    const reject = () => {resolve({}); stats.roadErrors=(stats.roadErrors||0)+1;};
    stream.jobs.set(ticket,{resolve,reject,start:performance.now()});
    try { stream.worker.postMessage({ticket,kind:'roadGrade',t}); }
    catch { stream.jobs.delete(ticket); reject(); }
  };
}
