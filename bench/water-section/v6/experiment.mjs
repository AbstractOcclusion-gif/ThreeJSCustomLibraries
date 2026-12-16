import {projector} from './pressure.mjs'
import {createSoil} from '../../../src/water-section/soil.js'
import {Fluid} from '../../../src/water-section/experimental-fluid/fluid.js'
import {FluidDomain} from '../../../src/water-section/experimental-fluid/domain.js'
import {FluidEffects} from '../../../src/water-section/experimental-fluid/effects.js'
export const width=12,height=8,depth=1.6
export function experiment(scene='cave',cell=.16){
 const nx=Math.round(width/cell),ny=Math.round(height/cell),f=new Fluid(nx,ny,cell,depth)
 f.project=projector()
 const domain=new FluidDomain(f),soil=createSoil({size:[nx,ny],origin:[0,0],cell,heightAt:()=>0})
 const cave=scene==='cave',dam=scene==='dam',tank=scene==='tank'
 // Box field, positive inside. Keep the outside frame closed.
 function box(x,y,l,b,r,t){return Math.min(x-l,r-x,y-b,t-y)}
 for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
  const x=i*cell,y=j*cell
  let ground=Math.max(.4-x,x-11.6,.55-y,y-7.7)
  if(cave)ground=Math.max(ground,box(x,y,0,0,4.6,4.1),box(x,y,4.1,3.8,4.8,7.1),box(x,y,4,3.8,12,5.15),
    box(x,y,8.85,3.4,12,6.6),box(x,y,4,0,6.6,3.1))
  else if(!tank)ground=Math.max(ground,box(x,y,dam?5.7:4.2,0,dam?6.3:7.8,7))
  soil.field[j*(nx+1)+i]=ground
 }
 domain.syncSoil(soil)
 const safe=(x,y)=>{const r=domain.settings.particleRadius;return !f.blocked(x,y)&&!f.blocked(x-r,y)&&!f.blocked(x+r,y)&&!f.blocked(x,y-r)&&!f.blocked(x,y+r)}
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)for(const a of [.25,.75])for(const b of [.25,.75]){
  const [x,y]=domain.toWorld(i+a,j+b)
  const wet=cave?x<4.1&&y>4.1&&y<6.45:tank?y<3.2:x<5.7?y<5.4:scene==='vessels'&&y<2
  if(wet&&safe(i+a,j+b))f.add(i+a,j+b)
 }
 f.sealInitial()
 const spring=domain.addBoundary({id:'spring',kind:'source',x:2,y:7,radius:.35,rate:0})
 const drain=domain.addBoundary({id:'drain',kind:'sink',x:10,y:1,radius:.46,rate:0})
 const fx=new FluidEffects(domain)
 let time=0,first=null,rejected=0
 // Preview only changed field nodes and the neighbouring fluid mask.
 function edit(x,y,r,fill=false){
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
  if(fill&&f.particles.some(p=>!safe(p.x,p.y))){
   for(const [k,v] of patch)soil.field[k]=v
   for(const [k,v] of mask)f.solid[k]=v
   rejected++;return false
  }
  domain.terrainVersion++;return true
 }
 function breach(){
  const [a,b,y,r]=cave?[3.5,8,4.45,.46]:dam?[5.6,6.4,1.65,1.09]:[3.8,8.2,1.22,.49]
  for(let x=a;x<=b;x+=r/2)edit(x,y,r)
 }
 function step({gravity=9.81,drag=0}={}){
  f.gravity=gravity/cell
  if(drag){const decay=Math.exp(-drag*f.dt);for(const p of f.particles){p.vx*=decay;p.vy*=decay}}
  domain.step();fx.step(f.dt);time+=f.dt
  if(first===null&&scene!=='vessels'&&!tank&&f.particles.some(p=>p.x*cell>(cave?7:6.5)))first=time
 }
 return {f,domain,fx,soil,spring,drain,edit,breach,step,get time(){return time},get first(){return first},get rejected(){return rejected}}
}
