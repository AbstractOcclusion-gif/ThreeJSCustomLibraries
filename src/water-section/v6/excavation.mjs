import {Fluid} from '../experimental-fluid/fluid.js'
// Binary active cells plus linearly clipped open lengths on individual faces.
export function aperture(a,b){
 if(a<=0&&b<=0)return 1
 if(a>=0&&b>=0)return 0
 return Math.min(a,b)/(Math.min(a,b)-Math.max(a,b))
}
export class TerrainFluid extends Fluid{
 attach(soil){
  this.soil=soil
  this.edge=new Uint8Array(this.nx*this.ny)
  this.bodyCells=new Uint8Array(this.edge.length)
  this.openU=new Float32Array(this.u.length)
  this.openV=new Float32Array(this.v.length)
  this.refreshFaces(0,this.nx,0,this.ny)
 }
 refreshFaces(lo,hi,bottom,top){
  const n=this.nx,stride=n+1,v=this.soil.field
  for(let j=bottom;j<=top;j++)for(let i=lo;i<=hi;i++){
   const k=j*stride+i
   if(i<n&&j<this.ny)this.edge[(this.ny-1-j)*n+i]=+(Math.max(v[k],v[k+1],v[k+stride],v[k+stride+1])>=0)
   if(j<this.ny)this.openU[(this.ny-1-j)*stride+i]=aperture(v[k],v[k+stride])
   if(i<n)this.openV[(this.ny-j)*n+i]=aperture(v[k],v[k+1])
  }
 }
 blocked(x,y){
  if(x<0||y<0||x>=this.nx||y>=this.ny)return true
  const k=Math.floor(y)*this.nx+Math.floor(x)
  if(this.solid[k])return true
  if(this.bodyCells[k])for(const b of this.bodies){
   const dx=x*this.cell-b.x
   if(Math.abs(dx)<b.r&&dx*dx+((this.ny-y)*this.cell-b.y)**2<b.r*b.r)return true
  }
  return !!this.edge[k]&&this.soil.valueAt(this.soil.origin[0]+x*this.cell,this.soil.origin[1]+(this.ny-y)*this.cell)>0
 }
}
// A growing plug can shift nearby particles by at most 1.18 cells per step.
// Stage all changes. A blocked particle cancels the entire increment.
export function displace(f,safe,patch,mask,x,y){
 const old=new Map(patch),prior=new Map(mask)
 // Never push through an existing wall into a disconnected void.
 function clear(a,b){
  const k=Math.floor(b)*f.nx+Math.floor(a)
  if(prior.get(k)??f.solid[k])return false
  const j=f.ny-b,i=Math.floor(a),row=Math.floor(j),u=a-i,v=j-row
  const w=f.nx+1,n=row*w+i,get=t=>old.get(t)??f.soil.field[t]
  return ((1-u)*get(n)+u*get(n+1))*(1-v)+((1-u)*get(n+w)+u*get(n+w+1))*v<=0
 }
 const moves=[],occupancy=new Map(),key=(a,b)=>Math.floor(b)*f.nx+Math.floor(a)
 for(const p of f.particles)if(safe(p.x,p.y)){
  const k=key(p.x,p.y);occupancy.set(k,(occupancy.get(k)||0)+1)
 }
 for(const p of f.particles){
  if(safe(p.x,p.y))continue
  let found=false
  const angle=Math.atan2(p.y-y,p.x-x)
  search:for(const distance of [.1,.25,.45,.65,.85,1.05,1.18])for(const offset of [0,.45,-.45,.9,-.9,1.3,-1.3]){
   const a=p.x+distance*Math.cos(angle+offset),b=p.y+distance*Math.sin(angle+offset)
   if(!safe(a,b))continue
   let reachable=true
   for(let j=1;j<=8;j++)if(!clear(p.x+(a-p.x)*j/8,p.y+(b-p.y)*j/8)){reachable=false;break}
   if(!reachable)continue
   const k=key(a,b),count=occupancy.get(k)||0
   if(count>=2*f.ppc)continue
   occupancy.set(k,count+1);moves.push([p,a,b]);found=true;break search
  }
  if(!found)return false
 }
 for(const [p,a,b] of moves){
  p.vx+=(a-p.x)*6;p.vy+=(b-p.y)*6;p.x=a;p.y=b
 }
 return true
}
