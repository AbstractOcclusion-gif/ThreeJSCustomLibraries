import {fallingSheet} from './fall-surface.mjs'
import {relaxFreeSurface} from './free-surface.mjs'
import {flatPuddles} from './puddles.mjs'
import {pixelBasins,rasterBed} from './pixel-basin.mjs'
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
  if(pool.version!==domain.terrainVersion){
   pool.version=domain.terrainVersion
   pool.previousRuns=null
   pool.ease?.fill(0)
  }
  const shallow=f.restPolicy==='refined-rest'&&domain.particleIndex&&f.soil.outline?
   flatPuddles(domain,rasterBed(domain,f.soil,pool),pool):null
  const {w,h,data,threshold}=liquidField(f,4,pool,shallow?.owned.size?shallow.owned:null)
  const field=new Float32Array(w*h)
  for(let i=0;i<field.length;i++)field[i]=data[i]-threshold
  sealPinholes(field,w,h,f.cell/2,domain,f.soil)
  const calm=levelRestingField(field,w,h,f.cell/2,domain,f.soil,pool)
  if(!(f.remoteRest??f.rest.stats).all)relaxFreeSurface(field,w,h,f.cell/2,domain,f.soil,pool,calm)
  if(shallow&&!(f.remoteRest??f.rest.stats).all)fallingSheet(field,w,h,domain,pool.bed)
  const surface=triangulateSurface(field,w,h,2)
  surface.calm=calm
  const result=pixelBasins(surface,domain,f.soil,pool,triangulateSurface,shallow)
  result.beads=pool.beads
  if(shallow){
   // A newly linked sheet owns its samples, including compact patches
   // previously classified as beads by the raw contour.
   let keep=0
   for(const bead of pool.beads){
    if(field[Math.round(bead.y*2)*w+Math.round(bead.x*2)]<0)pool.beads[keep++]=bead
   }
   pool.beads.length=keep
   // A single fast sample is often below the display threshold even
   // at its centre. Reuse the spray buffer, stable across sink swaps.
   for(const p of f.particles){
    if(p.vy*f.cell<.6||shallow.owned.has(p))continue
    const k=Math.round(p.y*2)*w+Math.round(p.x*2)
    if(field[k]<0&&!pool.converted.has(p))pool.beads.push({x:p.x,y:p.y,z:0})
   }
  }
  return result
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
  // Evaluate motion once per shared point. Bilinear weights remove the
  // whole-cell jumps when the contour crosses a velocity sample boundary.
  function motion(x,y){
   const i=Math.floor(x-.5),j=Math.floor(y-.5),u=x-i-.5,v=y-j-.5
   let sum=0
   for(let b=0;b<=1;b++)for(let a=0;a<=1;a++){
    const k=effects.index(i+a,j+b)
    if(k<0||f.solid[k])continue
    const speed=Math.hypot(effects.vx[k],effects.vy[k])*f.cell
    sum+=(a?u:1-u)*(b?v:1-v)*Math.min(1,speed+effects.ripple[k])
   }
   return sum
  }
  const sample=new Float32Array(3)
  function vertex(x,y,j,nx,ny,strength){
   const z=j/levels
   let shift=0,slopeX=0,slopeZ=0
   if(strength){
    waves.sample(x/f.nx,z,sample)
    const gain=strength*(j===levels?0:Math.sin(Math.PI*z))
    shift=gain*sample[0]
    slopeX=gain*sample[1]
    slopeZ=gain*sample[2]+strength*sample[0]*Math.PI*Math.cos(Math.PI*z)/f.thickness
   }
   positions[offset]=domain.left+x*f.cell
   positions[offset+1]=domain.top-y*f.cell+shift
   positions[offset+2]=half-z*f.thickness
   normals[offset]=nx-ny*slopeX
   normals[offset+1]=ny
   normals[offset+2]=ny*slopeZ
   offset+=3
  }
  // Fitted surfaces already own local ripples. Do not reapply the
  // moving-water displacement when an unrelated particle wakes the grid.
  let dynamicEnd=s.edges.length
  for(const fit of s.fits??[])dynamicEnd-=8*(fit.points.length-1)
  // Share endpoint normals across moving contour segments. Pixel-fitted
  // banks retain exact planes. Never average across a sharp reversal.
  const sums=new Map()
  // Thin patches follow the particles directly. Displacing both their
  // bed and surface with the moving wave can lift them off the floor.
  const movingEnd=s.puddleStart??dynamicEnd
  function addNormal(x,y,nx,ny,move){
   const key=Math.round(x*65536)+Math.round(y*65536)*(f.nx+1)*65536
   const n=sums.get(key)
   if(n){n.x+=nx;n.y+=ny}
   else sums.set(key,{x:nx,y:ny,strength:move?motion(x,y):0})
  }
  for(let i=0;i<dynamicEnd;i+=4){
   const x=s.edges[i],y=s.edges[i+1],a=s.edges[i+2],b=s.edges[i+3]
   const length=Math.hypot(a-x,b-y)
   if(length<1e-8)continue
   const nx=(b-y)/length,ny=(a-x)/length
   const move=!still&&i<movingEnd
   addNormal(x,y,nx,ny,move);addNormal(a,b,nx,ny,move)
  }
  function smooth(x,y,nx,ny){
   const n=sums.get(Math.round(x*65536)+Math.round(y*65536)*(f.nx+1)*65536)
   if(!n)return null
   if(n.x*nx+n.y*ny<.65)return {x:nx,y:ny,strength:n.strength}
   const length=Math.hypot(n.x,n.y)
   return {x:n.x/length,y:n.y/length,strength:n.strength}
  }
  // Ranges in the non-indexed shell, excluding the two cap buffers.
  // Bed strips are interleaved with tops and have downward normals.
  let fitIndex=0,fitStart=dynamicEnd
  let fitted=false,dynamicOffset=offset
  for(let i=0;i<s.edges.length;i+=4){
   fitted=i>=dynamicEnd
   if(i===fitStart&&fitted){
    const fit=s.fits[fitIndex++]
    fit.shellFirst=(offset-caps.positions.length)/3
    fitStart+=8*(fit.points.length-1)
   }
   const x=s.edges[i],y=s.edges[i+1],a=s.edges[i+2],b=s.edges[i+3]
   const length=Math.hypot(a-x,b-y)
   if(length<1e-8)continue
   if(!fitted)dynamicOffset=offset+levels*18
   const nx=(b-y)/length,ny=(a-x)/length
   const start=fitted?null:smooth(x,y,nx,ny),end=fitted?null:smooth(a,b,nx,ny)
   const sx=start?.x??nx,sy=start?.y??ny,ex=end?.x??nx,ey=end?.y??ny
   const from=start?.strength??0,to=end?.strength??0
   for(let j=0;j<levels;j++){
    vertex(x,y,j,sx,sy,from);vertex(a,b,j,ex,ey,to);vertex(a,b,j+1,ex,ey,to)
    vertex(x,y,j,sx,sy,from);vertex(a,b,j+1,ex,ey,to);vertex(x,y,j+1,sx,sy,from)
   }
  }
  if(fitIndex){
   let end=(offset-caps.positions.length)/3
   while(fitIndex){
    const fit=s.fits[--fitIndex]
    fit.shellEnd=end;end=fit.shellFirst
   }
  }
  return {capLength:caps.positions.length,dynamicEnd:dynamicOffset,strip:levels*18,positions:positions.subarray(0,offset),normals:normals.subarray(0,offset)}
 }
 return {surface,geometry}
}
// Unify only air-facing crossings of a stationary, connected horizontal
// span. Average in grid units to preserve its integrated section area.
// A separate run per vertical interval keeps stacked basins independent.
// Share of a region's particles above 0.6 m/s: quiet below, raw above.
const FAST_QUIET=.025,FAST_LIMIT=.06
// Seconds for levelling to fade in or out when a stream joins or leaves a pool.
const LEVEL_EASE=.25
// Samples above a pool's head that still count as its own surface chop.
const SURFACE_BAND=1
export function levelRestingField(field,w,h,step,domain,soil,cache={}){
 const f=domain.fluid,size=w*h
 // Flood the wet field rather than grouping X columns. Pools separated
 // by a ceiling or connected through a submerged passage keep their topology.
 if(cache.labels?.length!==size){
  cache.labels=new Int32Array(size);cache.queue=new Int32Array(size)
 }
 const {labels,queue}=cache,calm=new Uint8Array(size),regions=[null]
 labels.fill(0)
 for(let k=0;k<size;k++){
  if(field[k]<0||labels[k])continue
  const id=regions.length
  regions.push({n:0,energy:0,fast:0,groups:[]})
  let end=1
  queue[0]=k;labels[k]=id
  function visit(m){
   if(field[m]>=0&&!labels[m]){labels[m]=id;queue[end++]=m}
  }
  for(let n=0;n<end;n++){
   const m=queue[n]
   if(m%w)visit(m-1)
   if(m%w<w-1)visit(m+1)
   if(m>=w)visit(m-w)
   if(m<size-w)visit(m+w)
  }
  if(end<=12){
   let x0=w,x1=0,y0=h,y1=0
   for(let n=0;n<end;n++){
    const x=queue[n]%w,y=Math.floor(queue[n]/w)
    x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1)
   }
   regions[id].compact=Math.max(x1-x0,y1-y0)<=4
  }
 }
 for(const p of f.particles){
  const k=Math.round(p.y*2)*w+Math.round(p.x*2)
  const r=regions[labels[k]]
  if(!r)continue
  const v2=(p.vx*p.vx+p.vy*p.vy)*f.cell*f.cell
  r.n++;r.energy+=Math.min(.36,v2)
  if(v2>.6**2)r.fast++
 }
 const asleep=(f.remoteRest??f.rest.stats).all
 for(let id=1;id<regions.length;id++){
  const r=regions[id]
  r.quiet=asleep||(r.n>=4&&r.energy<r.n*.145**2&&r.fast<=r.n*FAST_QUIET)
 }

 // Replace compact, detached remnants only. Long filaments keep their
 // connected shell. The particle array remains authoritative.
 const beads=cache.beads=[]
 const converted=cache.converted??=new Set()
 converted.clear()
 for(let id=1;id<regions.length;id++){
  const r=regions[id]
  r.bead=r.n>0&&r.n<=3&&r.compact
  if(r.bead)r.quiet=false
 }
 for(let i=0;i<f.particles.length;i++){
  const p=f.particles[i],k=Math.round(p.y*2)*w+Math.round(p.x*2)
  if(regions[labels[k]]?.bead){
   converted.add(p)
   beads.push({x:p.x,y:p.y,z:((i*.618034)%1-.5)*f.thickness*.72})
  }
 }
 for(let k=0;k<size;k++)if(labels[k]&&regions[labels[k]].bead)field[k]=-1

 // One weight per column. A stream that connects to a pool changes the
 // region statistics in a single frame, so the weight may only slew.
 // shortcut: stacked pools in one column share a weight, key by run if that shows.
 const eased=f.restPolicy==='refined-rest'
 let slew=0
 if(eased){
  if(cache.ease?.length!==w){cache.ease=new Float32Array(w);cache.easeSeen=new Uint8Array(w);cache.easeTime=f.time}
  slew=Math.max(0,f.time-cache.easeTime)/LEVEL_EASE;cache.easeTime=f.time
  cache.easeSeen.fill(0)
 }
 const runs=[]
 let last=[]
 for(let i=0;i<w;i++){
  const column=[],x=domain.left+i*step
  for(let j=1,k=w+i;j<h-1;j++,k+=w){
   if(field[k]<0||field[k-w]>=0||field[k+w]<0)continue
   const region=regions[labels[k]]
   // The eased policy keeps moving pools as runs and fades their weight.
   if(!region||region.bead||(!region.quiet&&(region.n<8||
      (!eased&&(region.fast>region.n*FAST_LIMIT||region.energy>=region.n*.32**2)))))continue
   const y=j-field[k]/(field[k]-field[k-w])
   if(soil.isGround(x,domain.top-(y-.5)*step))continue
   let run=last.find(r=>r.region===region&&!column.includes(r)&&Math.abs(y-r.tail)<1.65&&Math.max(y,r.max)-Math.min(y,r.min)<3.2)
   if(!run){run={region,first:i,sum:0,min:y,max:y,n:0};runs.push(run)}
   run.min=Math.min(y,run.min);run.max=Math.max(y,run.max)
   run.sum+=y;run.n++;run.tail=y;column.push(run)
  }
  last=column
 }
 // One area-weighted head for nearby free faces of a connected pool.
 // Exclude isolated contact specks and distant roof crossings.
 runs.sort((a,b)=>b.n-a.n)
 for(const r of runs){
  if(r.n<3)continue
  const groups=r.region.groups,head=r.sum/r.n
  let g=groups.find(g=>Math.abs(g.anchor-head)<4)
  if(!g){g={anchor:head,sum:0,n:0};groups.push(g)}
  g.sum+=r.sum;g.n+=r.n;r.group=g
 }
 // The eased policy judges a pool by the water under its own surface, so a
 // stream that joins or leaves the connected region cannot swing the verdict.
 // shortcut: stacked pools in one column, only the longest gets its own body.
 if(eased){
  if(cache.runAt?.length!==w)cache.runAt=new Int32Array(w)
  const runAt=cache.runAt
  runAt.fill(-1)
  for(let n=0;n<runs.length;n++){
   const r=runs[n]
   r.body={n:0,energy:0,fast:0}
   if(r.n<3)continue
   for(let i=r.first;i<r.first+r.n;i++)if(runAt[i]<0)runAt[i]=n
  }
  for(const p of f.particles){
   const i=Math.round(p.x*2),j=p.y*2,r=runs[runAt[i]]
   if(!r||j<r.sum/r.n-SURFACE_BAND||regions[labels[Math.round(j)*w+i]]!==r.region)continue
   const v2=(p.vx*p.vx+p.vy*p.vy)*f.cell*f.cell
   r.body.n++;r.body.energy+=Math.min(.36,v2)
   if(v2>.6**2)r.body.fast++
  }
 }
 // Longest span sets the level across thin, poorly sampled shorelines.
 const previous=cache.previousRuns
 const elapsed=f.time-previous?.time
 const heads=[]
 if(eased)cache.previousRuns={time:f.time,heads}
 const claimed=new Uint8Array(field.length)
 const rock=(i,j)=>soil.isGround(domain.left+i*step,domain.top-j*step)
 for(const r of runs){
  if(r.n<3)continue
  let y=r.group.sum/r.group.n
  // Small changes of membership move the mean by a whole shoreline
  // sample. Track the head only over overlapping, sub-pixel intervals.
  if(eased&&r.n>=6&&!asleep){
   const end=r.first+r.n
   const old=elapsed>0&&elapsed<=.1&&previous.heads.find(q=>
    Math.min(q.end,end)-Math.max(q.first,r.first)>=.75*r.n&&Math.abs(q.y-y)<.25)
   if(old)y+=(old.y-y)*Math.exp(-elapsed/.08)
   heads.push({first:r.first,end,y})
  }
  const lo=Math.floor(y),hi=lo+1
  if(hi>=h-1||claimed[lo*w+r.first])continue
  // Ease small residual waves into a common head before the optical handoff.
  const stats=eased&&r.body.n>=8?r.body:r.region
  const speed=Math.sqrt(stats.energy/Math.max(1,stats.n))
  const t=r.region.quiet?1:Math.max(0,Math.min(.95,(.32-speed)/(.32-.145)))
  // The fast share used to switch levelling on and off in one frame.
  // Fade between the two existing limits instead, for this policy only.
  const steady=r.region.quiet||!eased?1:
   Math.max(0,Math.min(1,(FAST_LIMIT-stats.fast/stats.n)/(FAST_LIMIT-FAST_QUIET)))
  const target=t*t*(3-2*t)*steady*steady*(3-2*steady)
  let weight=target
  function flatten(i){
   if(rock(i,y)||claimed[lo*w+i])return false
   let top=lo,bottom=hi
   // Remove the old crest only up to the nearest air sample.
   while(top>0&&field[top*w+i]>=0)top--
   while(bottom<h-1&&field[bottom*w+i]<0&&!rock(i,bottom))bottom++
   if(y-top>5||bottom-y>5)return false
   if(rock(i,hi))return false
   for(let j=top+1;j<bottom;j++)if(rock(i,j))return false
   if(eased){
    const held=cache.ease[i]
    // A sleeping world is level from the first frame. A pool that turns
    // quiet because its stream broke off still has to slew.
    weight=asleep?1:held+Math.max(-slew,Math.min(slew,target-held))
    cache.ease[i]=weight;cache.easeSeen[i]=1
   }
   // Blending field values moves a shallow crossing most of the way at a
   // small weight. Blend the head itself so the motion follows the weight.
   let head=y
   if(eased&&weight<1)for(let j=top+1;j<=bottom;j++){
    const below=field[j*w+i],above=field[(j-1)*w+i]
    if(below<0||above>=0)continue
    head=j-below/(below-above);head+=weight*(y-head)
    break
   }
   for(let j=top;j<=bottom;j++){
    if(rock(i,j))continue
    const k=j*w+i
    if(r.region.quiet)calm[k]=1
    claimed[k]=1
    field[k]=eased?.5*(j-head):field[k]+weight*(.5*(j-y)-field[k])
   }
   return true
  }
  for(let i=r.first;i<r.first+r.n;i++)flatten(i)
  if(r.n<6||!r.region.quiet)continue
  // Permit at most three physical cells of unsupported sampling per gap.
  // Commit a gap only once another wet column or a bank closes it.
  for(const dir of [-1,1]){
   let pending=[]
   for(let i=dir<0?r.first-1:r.first+r.n;i>=0&&i<w;i+=dir){
    const bank=rock(i,y)
    if(!bank){
     if(claimed[lo*w+i])break
     let j=hi
     while(j<h&&j<=y+5&&!rock(i,j)&&field[j*w+i]<0)j++
     if(j>=h||j>y+5)break
     if(labels[j*w+i]&&!regions[labels[j*w+i]].quiet)break
     pending.push(i)
     if(rock(i,j)){
      if(pending.length>6)break
      continue
     }
    }
    for(const col of pending)flatten(col)
    pending=[]
    if(bank)break
   }
  }
 }
 if(eased)for(let i=0;i<w;i++)if(!cache.easeSeen[i])cache.ease[i]=Math.max(0,cache.ease[i]-slew)
 return calm
}
// Repair only pinholes completely enclosed by liquid. A dry pixel must
// have wet boundaries on both axes, with no solid or open diagonal.
export function sealPinholes(field,w,h,step,domain,soil){
 const patches=[]
 for(let j=1;j<h-1;j++)for(let i=1,k=j*w+1;i<w-1;i++,k++){
  if(field[k]>=0||field[k-1]<0||field[k-w]<0)continue
  let width=1,height=1
  if(field[k+1]<0)width++
  if(field[k+w]<0)height++
  if(i+width>=w||j+height>=h)continue
  let sealed=true,low=Infinity
  for(let y=-1;y<=height&&sealed;y++)for(let x=-1;x<=width;x++){
   const v=field[k+y*w+x]
   if(y<0||x<0||y===height||x===width){
    if(v<0){sealed=false;break}
    low=Math.min(low,v)
   }else if(soil.isGround(domain.left+(i+x)*step,domain.top-(j+y)*step)){
    sealed=false;break
   }
  }
  if(sealed)for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const index=k+y*w+x
   if(field[index]<0)patches.push(index,Math.max(.001,low))
  }
 }
 for(let i=0;i<patches.length;i+=2)field[patches[i]]=patches[i+1]
}
