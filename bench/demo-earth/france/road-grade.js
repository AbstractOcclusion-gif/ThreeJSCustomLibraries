import {GRID, SIDE, clamp} from './grid.js';
import {CELLS, refineRoads} from './road-mesh.js';

// Paved, foot, unpaved. Depth and shoulder in metres. Only remove
// transverse grade, allowing the road to climb along its original line.
const PROFILES = [
  {level: .95, recess: .105, shoulder: 3.2, cut: .85, fill: .58},
  {level: .56, recess: .055, shoulder: 1.65, cut: .27, fill: .14},
  {level: .77, recess: .085, shoulder: 2.25, cut: .49, fill: .31},
];
const MAX_VISITS = 450000;
function smooth(x) {
  const t = clamp(x, 0, 1);
  return t*t*(3-2*t);
}

// Evaluate the same two triangles as PlaneGeometry, including its diagonal.
// New midpoints initially lie exactly on the old surface.
function surface(dem, x, y) {
  if (x < 0 || y < 0 || x > 1 || y > 1) return NaN;
  const u = x*CELLS, v = y*CELLS, i = Math.min(CELLS-1, Math.floor(u)), j = Math.min(CELLS-1, Math.floor(v));
  const step = GRID/CELLS, a = (i+j*SIDE)*step, b = a+step, c = a+step*SIDE, d = c+step;
  const {h,valid} = dem, fx = u-i, fy = v-j;
  if (!(valid[a] && valid[b] && valid[c] && valid[d])) return NaN;
  if (Math.min(h[a],h[b],h[c],h[d]) < 3) return NaN;
  return fx+fy <= 1 ? h[a]+(h[b]-h[a])*fx+(h[c]-h[a])*fy
    : h[d]+(h[c]-h[d])*(1-fx)+(h[b]-h[d])*(1-fy);
}

export function gradePage({dem, lines, ways, span, scale, ox, oy}) {
  if (!lines?.length || !ways || span <= 0) return {};
  const n = scale === 1 ? 512 : 256, size = n+1, spacing = span/n;
  const mask = Math.sqrt(ways.length / 4);
  const sum = new Float32Array(size*size), weight = new Float32Array(sum.length);
  const gain = new Float32Array(sum.length);
  let visits = 0;
  // Do not grade across a shoreline or a stream, even with river paint off.
  function dry(x, y) {
    const u = ((x/span)+ox)*mask/scale-.5, v = ((y/span)+oy)*mask/scale-.5;
    const i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i+1 >= mask || j+1 >= mask) return false;
    const a = 4*(i+mask*j)+1, b = a+4*mask;
    return Math.min(ways[a],ways[a+4],ways[b],ways[b+4]) > 195;
  }
  for (let i=0; i<lines.length; i+=6) {
    const ax=(lines[i]*scale-ox)*span, ay=(lines[i+1]*scale-oy)*span;
    const dx=(lines[i+2]*scale-ox)*span-ax, dy=(lines[i+3]*scale-oy)*span-ay;
    const length=Math.hypot(dx,dy), profile=PROFILES[lines[i+5]];
    if (length<.01 || !profile) continue;
    const half=lines[i+4]/2;
    const shoulder=Math.max(profile.shoulder,spacing*1.25);
    const reach=half+shoulder;
    // Short windows bound the cost of long diagonals. A sample is owned by
    // its projected window exactly once, including at a shared endpoint.
    const windows = Math.min(64,Math.ceil(length/32));
    for (let part=0; part<windows; part++) {
      const x0=ax+dx*part/windows, y0=ay+dy*part/windows;
      const x1=x0+dx/windows, y1=y0+dy/windows;
      const left=Math.max(1,Math.ceil((Math.min(x0,x1)-reach)/spacing));
      const top=Math.max(1,Math.ceil((Math.min(y0,y1)-reach)/spacing));
      const right=Math.min(n-1,Math.floor((Math.max(x0,x1)+reach)/spacing));
      const bottom=Math.min(n-1,Math.floor((Math.max(y0,y1)+reach)/spacing));
      if (right<left || bottom<top) continue;
      visits+=(right-left+1)*(bottom-top+1);
      if (visits>MAX_VISITS) return {};
      for (let j=top; j<=bottom; j++) for (let k=left; k<=right; k++) {
        const x=k*spacing, y=j*spacing;
        const t=clamp(((x-ax)*dx+(y-ay)*dy)/(length*length),0,1);
        if (Math.min(windows-1,Math.floor(t*windows))!==part) continue;
        const px=ax+t*dx, py=ay+t*dy;
        const distance=Math.hypot(x-px,y-py);
        if (distance>=reach || !dry(x,y) || !dry(px,py)) continue;
        const target=surface(dem,px/span,py/span), current=surface(dem,k/n,j/n);
        const change=target-current;
        if (!Number.isFinite(change)) continue;
        // Taper at survey seams, on cliffs and around the end of a path.
        // Clipped map coordinates must never pull in the adjacent DEM.
        const rim=smooth(Math.min(k,j,n-k,n-j)*spacing/Math.max(5,spacing*2));
        const cliff=1-smooth((Math.abs(change)/Math.max(1,distance)-.6)/.55);
        const w=rim*cliff*(1-smooth((distance-half)/shoulder));
        if (!w) continue;
        const off=clamp(change*profile.level-profile.recess,-profile.cut,profile.fill);
        const index=k+j*size;
        sum[index]+=off*w*w;
        weight[index]+=w*w;
        gain[index]=Math.max(gain[index],w);
      }
    }
  }
  // At intersections use one shared bench, never a sum of overlapping cuts.
  for (let i=0; i<sum.length; i++) if (weight[i]) sum[i]*=gain[i]/weight[i];
  return refineRoads(sum,n,spacing);
}
