// Fixed closed flume for the depth experiment. Cell occupancy is authoritative.
// Explicit local head-driven fluxes, no PIC/FLIP momentum or surface tracking.
export function flume(nz=4){
 if(![1,4,8].includes(nz))throw Error('Use 1, 4 or 8 slices')
 const nx=48,ny=14,dx=.2,dz=1.6/nz,unit=dx*dx*dz,dt=1/60
 const floor=nx*nz,N=floor*ny,first=13,second=31
 const fill=new Float64Array(N),head=new Float64Array(N)
 const out=new Float64Array(N),incoming=new Float64Array(N)
 const source=new Int32Array(N*3),target=new Int32Array(N*3),request=new Float64Array(N*3)
 const edges=[first,second]
 let time=0,arrival=null,across=0,transfers=0,initial=0
 for(let y=0;y<11;y++)for(let z=0;z<nz;z++)for(let x=0;x<first;x++){
  fill[x+z*nx+y*floor]=1;initial++
 }
 // A single averaged layer can represent aperture area but loses gate position.
 function opening(x,z,offset){
  if(x!==first&&x!==second)return 1
  if(nz===1)return .5
  const rear=z>=nz/2
  return +(rear===(x===second&&offset))
 }
 function offer(a,b,distance,aperture,gravity){
  if(!aperture)return
  let diff=head[a]-head[b]
  if(diff<0){const t=a;a=b;b=t;diff=-diff}
  if(fill[a]<=0||fill[b]>=1||diff<=1e-10)return
  const q=dt*aperture*Math.sqrt(2*gravity*diff)/distance
  const v=Math.min(q*.48,fill[a],1-fill[b],diff/(6*dx))
  source[transfers]=a;target[transfers]=b;request[transfers++]=v
  out[a]+=v;incoming[b]+=v
 }
 function step({offset=true,cross=true,gravity=9.81}={}){
  transfers=0;out.fill(0);incoming.fill(0)
  for(let y=ny-1;y>=0;y--)for(let i=0;i<floor;i++){
   const k=i+y*floor
   head[k]=y*dx+dx*fill[k]
   if(y<ny-1&&fill[k]>.99)head[k]=Math.max(head[k],head[k+floor])
  }
  for(let y=0;y<ny;y++)for(let z=0;z<nz;z++)for(let x=0;x<nx;x++){
   const k=x+z*nx+y*floor
   if(x+1<nx)offer(k,k+1,dx,opening(x+1,z,offset),gravity)
   if(cross&&z+1<nz)offer(k,k+nx,dz,1,gravity)
   if(y>0&&fill[k]>0&&fill[k-floor]<1)offer(k,k-floor,dx,1,gravity)
  }
  for(let i=0;i<transfers;i++){
   const a=source[i],b=target[i]
   request[i]*=Math.min(1,.7*fill[a]/out[a],(1-fill[b])/incoming[b])
  }
  for(let i=0;i<transfers;i++){
   const v=request[i],a=source[i],b=target[i]
   fill[a]-=v;fill[b]+=v
   if(Math.abs(a-b)===nx){
    if(Math.floor(Math.max(a,b)%floor/nx)===nz/2)across+=v*unit
   }
  }
  time+=dt
  if(arrival===null){
   let total=0
   for(let i=second;i<N;i+=nx)total+=fill[i]
   if(total*unit>.001)arrival=time
  }
 }
 function snapshot(){
  const columns=new Float32Array(floor),section=new Float32Array(nx*ny)
  let sum=0,downstream=0
  for(let i=0;i<N;i++){
   sum+=fill[i]
   if(i%nx>=second)downstream+=fill[i]
   columns[i%floor]+=fill[i]*dx
   section[Math.floor(i/floor)*nx+i%nx]+=fill[i]/nz
  }
  return {columns,section,time,arrival,across,downstream:downstream*unit,volume:sum*unit,error:(sum-initial)*unit}
 }
 return {step,snapshot,nx,ny,nz,fill,edges,dt,opening}
}
