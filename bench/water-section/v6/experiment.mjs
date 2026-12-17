import {poolSleep} from './sleep.mjs'
import {freeRig} from './free.mjs'
import {instruments} from './bodies.mjs'
import {projector} from './pressure.mjs'
import {createSoil} from '../../../src/water-section/soil.js'
import {TerrainFluid,displace} from './excavation.mjs'
import {FluidDomain} from '../../../src/water-section/experimental-fluid/domain.js'
import {Whitewater} from './whitewater.mjs'
export const width=12,height=8,depth=1.6
export function experiment(scene='cave',cell=.16,model=null){
 const nx=Math.round(width/cell),ny=Math.round(height/cell),f=new TerrainFluid(nx,ny,cell,depth)
 f.project=projector()
 const domain=new FluidDomain(f),soil=createSoil({size:[nx,ny],origin:[0,0],cell,heightAt:()=>0})
 const free=['creature','links','beam'].includes(scene),lab=free||scene==='bodies',snail=scene==='snail'
 const falls=scene==='falls',cave=scene==='cave',dam=scene==='dam',tank=scene==='tank'||lab
 // Box field, positive inside. Keep the outside frame closed.
 function box(x,y,l,b,r,t){return Math.min(x-l,r-x,y-b,t-y)}
 for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
  const x=i*cell,y=j*cell
  let ground=Math.max(.4-x,x-11.6,.55-y,y-7.7)
  if(snail)ground=Math.max(ground,box(x,y,5.7,0,6.3,1.67),box(x,y,5.7,2.53,6.3,8))
  else if(falls)ground=Math.max(ground,box(x,y,0,0,4.35,5.05),box(x,y,4.12,0,4.46,5.35),box(x,y,9.3,0,12,1.08))
  else if(cave)ground=Math.max(ground,box(x,y,0,0,4.6,4.1),box(x,y,4.1,3.8,4.8,7.1),box(x,y,4,3.52,12,5.15),
    box(x,y,8.85,3.4,12,6.6),box(x,y,4,0,6.6,3.1))
  else if(!tank)ground=Math.max(ground,box(x,y,dam?5.7:4.2,0,dam?6.3:7.8,7))
  soil.field[j*(nx+1)+i]=ground
 }
 f.attach(soil)
 domain.syncSoil(soil)
 const rig=free?freeRig(domain,scene,model):lab||snail?instruments(domain,scene):null
 const safe=(x,y)=>{const r=domain.settings.particleRadius;return !f.blocked(x,y)&&!f.blocked(x-r,y)&&!f.blocked(x+r,y)&&!f.blocked(x,y-r)&&!f.blocked(x,y+r)}
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)for(const a of [.25,.75])for(const b of [.25,.75]){
  const [x,y]=domain.toWorld(i+a,j+b)
  const wet=snail?x<5.55&&y<3.2:falls?((x<4.1&&y>5.05&&y<6.85)||(x>4.5&&y<1.78)):cave?x<4.1&&y>4.1&&y<6.45:tank?y<3.2:x<5.7?y<5.4:scene==='vessels'&&y<2
  if(wet&&safe(i+a,j+b))f.add(i+a,j+b)
 }
 f.sealInitial();rig?.read()
 const spring=domain.addBoundary({id:'spring',kind:'source',x:2,y:7,radius:.35,rate:0})
 const drain=domain.addBoundary({id:'drain',kind:'sink',x:10,y:falls?1.42:1,radius:.46,rate:0})
 const fx=new Whitewater(domain),rest=poolSleep(f)
 let job=null,status="",time=0,first=null,rejected=0
 // Preview only changed field nodes and the neighbouring fluid mask.
 function edit(x,y,r,fill=false,push=false){
  const pad=2,lo=Math.max(1,Math.floor((x-r)/cell)-pad),hi=Math.min(nx-1,Math.ceil((x+r)/cell)+pad)
  const bottom=Math.max(1,Math.floor((y-r)/cell)-pad),top=Math.min(ny-1,Math.ceil((y+r)/cell)+pad)
  const patch=[]
  for(let j=bottom;j<=top;j++)for(let i=lo;i<=hi;i++){
   const k=j*(nx+1)+i,old=soil.field[k],d=Math.hypot(i*cell-x,j*cell-y)-r
   if(d>cell||i*cell<=.4||i*cell>=11.6||j*cell<=.55||j*cell>=7.7)continue
   const value=Math.fround(fill?Math.max(old,-d):Math.min(old,d))
   if(value!==old){patch.push([k,old]);soil.field[k]=value}
  }
  if(!patch.length)return false
  const mask=[]
  for(let j=bottom;j<top;j++)for(let i=lo;i<hi;i++){
   const k=(ny-1-j)*nx+i
   mask.push([k,f.solid[k]])
   f.solid[k]=+(soil.valueAt((i+.5)*cell,(j+.5)*cell)>0)
  }
  // Displacement probes must see the proposed terrain, including edge cells.
  f.refreshFaces(lo,hi,bottom,top)
  if(fill&&(push?!displace(f,safe,patch,mask,...domain.toGrid(x,y)):f.particles.some(p=>!safe(p.x,p.y)))){
   for(const [k,v] of patch)soil.field[k]=v
   for(const [k,v] of mask)f.solid[k]=v
   f.refreshFaces(lo,hi,bottom,top)
   rejected++;return false
  }
  domain.particleIndex.invalidate();domain.terrainVersion++;return true
 }
 function path(){
  const [a,b,y,r]=cave?[3.5,8,4.45,.46]:dam?[5.6,6.4,1.65,1.09]:[3.8,8.2,1.22,.49]
  return {a,b,y,r}
 }
 const inBasin=p=>p.x*cell>6.6&&height-p.y*cell<2
 function breach(){
  job=null
  const {a,b,y,r}=path()
  for(let x=a;x<=b;x+=r/2)edit(x,y,r)
  if(cave)for(let t=y;t>3.25;t-=r/2)edit(b,t,r)
 }
 function drill(radius){
  const {a,b,y}=path()
  job={x:a,y,b,r:radius,next:time,kind:'drill'};status='Drilling'
 }
 function plug(x,y,r){
  job={x,y,r:0,b:r,next:time,kind:'plug'};status='Growing plug'
 }
 function advanceBrush(){
  if(!job||time<job.next)return
  const j=job;j.next=time+.025
  if(j.kind==='drill'){
   const advance=3.6*.025
   edit(j.x,j.y,j.r)
   if(cave&&j.x>=j.b&&j.y>3.3)j.y-=advance
   else if(cave&&j.x<j.b)j.x=Math.min(j.b,j.x+advance)
   else j.x+=advance
   if(j.x>j.b){job=null;status='Tunnel open'}
  }else{
   j.r=Math.min(j.b,j.r+cell*.12)
   const before=rejected
   edit(j.x,j.y,j.r,true,true)
   if(before!==rejected){job=null;status='Plug stopped · no local space'}
   else if(j.r>=j.b){job=null;status='Plug complete'}
  }
 }
 // Increase drag only in the tail of a dam surge. Blend using the
 // previous step's RMS speed (m/s), without clamping individual particles.
 let speed2=Infinity
 function step(options={}){
  const {gravity=9.81,drag=0}=options
  rig?.step(options)
  advanceBrush()
  f.gravity=gravity/cell
  if(drag){
   const calm=dam&&!spring.rate&&!drain.rate?Math.max(0,1-speed2/1.2**2):0
   const decay=Math.exp(-drag*(1+1.65*calm)*f.dt)
   let energy=0
   for(const p of f.particles){
    p.vx*=decay;p.vy*=decay
    if(dam)energy+=p.vx*p.vx+p.vy*p.vy
   }
   speed2=energy*cell*cell/Math.max(1,f.particles.length)
  }else speed2=Infinity
  rest.solve(domain,options.sleep&&!rig&&!job&&!spring.rate&&!drain.rate&&!options.nu)
  fx.step(f.dt);time+=f.dt
  if(!rig&&!falls&&first===null&&scene!=='vessels'&&!tank&&f.particles.some(cave?inBasin:p=>p.x*cell>6.5))first=time
 }
 return {rest,rig,inBasin,f,domain,fx,soil,spring,drain,edit,breach,step,drill,plug,get job(){return job},get status(){return status},get time(){return time},get first(){return first},get rejected(){return rejected}}
}
