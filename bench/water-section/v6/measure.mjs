import {experiment} from './experiment.mjs'
export function readings(f){
 const h=f.cell,parts=f.particles
 let sum=0,L=[],R=[],err=0,n=0,dens=0
 const top=new Float64Array(f.nx)
 for(const p of parts){
  sum+=p.vx*p.vx+p.vy*p.vy
  const i=Math.floor(p.x);top[i]=Math.max(top[i],(f.ny-p.y)*h)
 }
 for(let i=0;i<f.nx;i++)if(top[i]){
  if(i*h<4)L.push(top[i])
  if(i*h>8)R.push(top[i])
 }
 const median=a=>a.sort((x,y)=>x-y)[a.length>>1]||0
 for(let j=0;j<f.ny;j++)for(let i=0;i<f.nx;i++){
  const k=j*f.nx+i
  if(f.kind[k]!==1||f.kind[k-1]!==1||f.kind[k+1]!==1||f.kind[k+f.nx]!==1||f.kind[k-f.nx]!==1)continue
  const ideal=f.gravity*h*(3.2-(f.ny-j-.5)*h)
  err+=Math.abs(f.pressure[k]*h*h-ideal)
  dens+=Math.abs(f.rho[k]/f.ppc-1);n++
 }
 return {rms:Math.sqrt(sum/Math.max(1,parts.length))*h,left:median(L),right:median(R),tankMAE:err/Math.max(1,n),densityError:dens/Math.max(1,n)}
}
