import {spillEdges} from './spill-edge.mjs'

// A cut can leave a ledge thinner than one solver cell. Estimate the
// upstream head from actual particles over the same soil outline. Apply
// velocity only. Collision, gravity and the ledger still own the transfer.
const BAND=1.5, RUN_UP=3, SAMPLE_TIME=.05, RASTER=16, MIN_SPAN=3
// The cell centre mask can raise a crest by up to half a cell.
// Let a pressure-fed surface particle climb a blocked final step.
// Keep the usual collision checks on both axes throughout the climb.
const APPROACH=1.5, LIFT=2, HALF_CELL=.5
function upstream(segments,edge,dir,domain){
 const {cell}=domain.fluid,x=dir>0?edge.left:edge.right,y=edge.y
 const probe=y-cell*1e-5
 let width=Infinity
 for(const [a,b,c,d] of segments){
  if((b>probe)===(d>probe))continue
  const gap=(x-a-(c-a)*(probe-b)/(d-b))*dir
  if(gap>cell*.01)width=Math.min(width,gap)
 }
 if(!Number.isFinite(width)||width<cell*MIN_SPAN)return
 const l=Math.min(x,x-dir*width),r=l+width
 const n=Math.ceil(width*RASTER/cell),dx=width/n
 const floor=new Float64Array(n).fill(-Infinity)
 for(const [a,b,c,d] of segments){
  if(c===a)continue
  const i0=Math.max(0,Math.ceil((Math.min(a,c)-l)/dx-.5))
  const i1=Math.min(n,Math.ceil((Math.max(a,c)-l)/dx-.5))
  for(let i=i0;i<i1;i++){
   const h=b+(d-b)*(l+(i+.5)*dx-a)/(c-a)
   if(h<=y&&h>floor[i])floor[i]=h
  }
 }
 let capacity=0
 for(const h of floor)capacity+=(y-h)*dx
 if(!Number.isFinite(capacity))return
 return {x,y,l,r,dir,dx,floor,capacity,width,head:0}
}
export function spillFlow(domain,soil){
 const f=domain.fluid,{cell}=f
 const outlets=[],pending=[]
 let version=-1,next=0
 function edit(x,y,r){pending.push({x,y,r})}
 // Consecutive dig stamps share one outline rebuild per fixed step.
 function rebuild(){
  const segments=[]
  soil.outline((a,b,c,d)=>segments.push([a,b,c,d]))
  const old=outlets.splice(0)
  for(const edge of spillEdges(segments,cell)){
   if(edge.right-edge.left>2*cell)continue
   const near=pending.some(({x,y,r})=>x>=edge.left-r-cell&&x<=edge.right+r+cell&&Math.abs(edge.y-y)<r+cell)
   if(!near&&!old.some(o=>o.y===edge.y&&(o.x===edge.left||o.x===edge.right)))continue
   let other
   for(const dir of [-1,1]){
    const q=upstream(segments,edge,dir,domain)
    if(!q)continue
    if(other){other.opposite=q;q.opposite=other}
    outlets.push(q);other=q
   }
  }
  pending.length=0;version=domain.terrainVersion;next=0
 }
 function step(dt){
  if(pending.length)rebuild()
  if(!outlets.length||version!==domain.terrainVersion)return
  const refresh=f.time>=next
  if(refresh){
   next=f.time+SAMPLE_TIME
   for(const q of outlets){
    let n=0,downstream=0
    for(const p of f.particles){
     const x=domain.left+p.x*cell,y=domain.top-p.y*cell
     if(y>q.y+cell*BAND)continue
     const u=(x-q.x)*q.dir
     if(u>cell&&u<3*cell&&y>q.y)downstream++
     if(x<q.l||x>=q.r||y<q.floor[Math.floor((x-q.l)/q.dx)]-q.dx)continue
     n++
    }
    q.head=(n*f.unit/f.thickness-q.capacity)/q.width
    q.blocked=downstream>=f.ppc||q.head>cell*BAND
   }
  }
  for(const q of outlets){
   // A narrow cut can hold water on both sides of the same crest.
   // Apply only the pressure difference outside one particle of noise.
   const back=q.opposite
   const head=q.head-Math.max(0,back?.head??0)
   if(q.blocked||head<=0)continue
   if(back?.head>0&&head*f.thickness*Math.min(q.width,back.width)<f.unit)continue
   const speed=Math.sqrt(2*f.gravity*head/cell)
   for(const p of f.particles){
    const u=(domain.left+p.x*cell-q.x)*q.dir/cell
    if(u< -RUN_UP||u>1)continue
    const h=(domain.top-p.y*cell-q.y)/cell
    if(h<-.35||h>BAND||Math.abs(p.vy)>speed)continue
    const a=dt*f.gravity*Math.min(1,1+u/RUN_UP)
    if(u>=-APPROACH&&u<=0&&h<HALF_CELL+domain.settings.particleRadius&&
       f.blocked(p.x+q.dir*HALF_CELL,p.y+domain.settings.particleRadius)&&
       !f.blocked(p.x,p.y-HALF_CELL)){
     p.vy-=Math.max(0,Math.min(LIFT*dt*f.gravity,speed+p.vy))
    }
    p.vx+=q.dir*Math.max(0,Math.min(a,speed-p.vx*q.dir))
   }
  }
 }
 return {edit,step}
}
