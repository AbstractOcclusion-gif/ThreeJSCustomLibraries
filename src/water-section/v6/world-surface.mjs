import {liquidField} from './volume.mjs'
import {waveMap} from './surface-wave.mjs'
import {triangulateSurface,extrudeSurface} from '../experimental-fluid/surface.js'

// World Creator owns the camera, depth test and lighting. Reconstruct the
// front cut at the physical slab boundary, then bridge its contours across Z.
export function worldSurface(domain,effects){
 const f=domain.fluid,pool={},waves=waveMap(f.nx*f.cell,f.thickness)
 const dimensions={left:domain.left,top:domain.top,cell:f.cell,thickness:f.thickness}
 const half=f.thickness/2
 function surface(){
  const {w,h,data,threshold}=liquidField(f,4,pool)
  const field=new Float32Array(w*h)
  for(let i=0;i<field.length;i++)field[i]=data[i]-threshold
  if((f.remoteRest??f.rest.stats).all||quietColumns(f))levelRestingField(field,w,h,f.cell/2,domain,f.soil)
  return triangulateSurface(field,w,h,2)
 }
 function geometry(s){
  const still=(f.remoteRest??f.rest.stats).all
  const levels=still?1:4
  const caps=extrudeSurface({...s,edges:[]},dimensions)
  const size=caps.positions.length+s.edges.length/4*levels*18
  const positions=new Float32Array(size),normals=new Float32Array(size)
  positions.set(caps.positions);normals.set(caps.normals)
  let offset=caps.positions.length
  if(!still)waves.update(f.time)
  function vertex(x,y,j,nx,ny){
   const z=j/levels,k=effects.index(x,y)
   const strength=k<0?0:Math.min(1,Math.hypot(effects.vx[k],effects.vy[k])*f.cell+effects.ripple[k])
   const u=Math.min(waves.w-1,Math.max(0,Math.floor(waves.w*x/f.nx)))
   const v=Math.min(waves.h-1,Math.floor(z*waves.h))
   const a=4*(u+waves.w*v),m=waves.pixels
   // Taper at both caps for a watertight seam. The displacement depends
   // only on position so shared vertices never separate at a corner.
   const gain=strength*(j===levels?0:Math.sin(Math.PI*z))
   const shift=gain*(m[a]-128)/3000
   positions[offset]=domain.left+x*f.cell
   positions[offset+1]=domain.top-y*f.cell+shift
   positions[offset+2]=half-z*f.thickness
   normals[offset]=nx-ny*gain*(m[a+1]-128)/360
   normals[offset+1]=ny
   normals[offset+2]=ny*gain*(m[a+2]-128)/360
   offset+=3
  }
  for(let i=0;i<s.edges.length;i+=4){
   const x=s.edges[i],y=s.edges[i+1],a=s.edges[i+2],b=s.edges[i+3]
   const length=Math.hypot(a-x,b-y)
   if(length<1e-8)continue
   const nx=(b-y)/length,ny=(a-x)/length
   for(let j=0;j<levels;j++){
    vertex(x,y,j,nx,ny);vertex(a,b,j,nx,ny);vertex(a,b,j+1,nx,ny)
    vertex(x,y,j,nx,ny);vertex(a,b,j+1,nx,ny);vertex(x,y,j+1,nx,ny)
   }
  }
  return {capLength:caps.positions.length,positions:positions.subarray(0,offset),normals:normals.subarray(0,offset)}
 }
 return {surface,geometry}
}
// Unify only air-facing crossings of a stationary, connected horizontal
// span. Average in grid units to preserve its integrated section area.
// A separate run per vertical interval keeps stacked basins independent.
export function levelRestingField(field,w,h,step,domain,soil){
 const runs=[]
 let last=[]
 for(let i=0;i<w;i++){
  const column=[],x=domain.left+i*step
  for(let j=1,k=w+i;j<h-1;j++,k+=w){
   if(field[k]<0||field[k-w]>=0||field[k+w]<0)continue
   const y=j-field[k]/(field[k]-field[k-w])
   if(soil.isGround(x,domain.top-(y-.5)*step))continue
   let run=last.find(r=>!column.includes(r)&&Math.abs(y-r.tail)<1.65&&Math.max(y,r.max)-Math.min(y,r.min)<3.2)
   if(!run){run={first:i,sum:0,min:y,max:y,n:0};runs.push(run)}
   run.min=Math.min(y,run.min);run.max=Math.max(y,run.max)
   run.sum+=y;run.n++;run.tail=y;column.push(run)
  }
  last=column
 }
 for(const r of runs){
  if(r.n<3)continue
  const y=r.sum/r.n,lo=Math.floor(r.min),hi=Math.ceil(r.max)
  // A single sloped bank must not veto levelling the whole interior.
  for(let i=r.first;i<r.first+r.n;i++){
   let from=lo,to=hi
   while(from<to&&field[from*w+i]>0)from++
   while(to>from&&field[to*w+i]<0)to--
   if(from>=to||y<from||y>to)continue
   let clear=true
   for(let j=from;j<=to;j++)if(soil.isGround(domain.left+i*step,domain.top-j*step))clear=false
   if(clear)for(let j=from;j<=to;j++)field[j*w+i]=(j-y)*.5
  }
 }
}

// Contact jitter may persist at a shelf after the free surface is quiet.
// Only filter the display mesh. Never change particle positions or mass.
function quietColumns(f){
 let energy=0
 for(const p of f.particles){
  const v2=(p.vx*p.vx+p.vy*p.vy)*f.cell*f.cell
  if(v2>.22**2)return false
  energy+=v2
 }
 return energy<.035**2*f.particles.length
}
