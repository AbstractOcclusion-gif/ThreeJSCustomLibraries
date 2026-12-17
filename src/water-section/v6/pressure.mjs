// Staggered grid projection. Pressure is stored as p/(density*cell²).
// Air is atmospheric at half a cell, solid faces carry no flux.
// relax: also draw under-dense interior cells back to nominal density.
// Off by default. Body fixtures have always enabled it through f.bodies.
export function projector({sweeps=48,omega=1.76,tolerance=.003,compression=.01,gain=.055,relax=false}={}){
 let state
 return (f,dt)=>{
  const {nx:N,kind,pressure:p,rho,u,v}=f
  const A=f.openU,C=f.openV
  const fresh=!state||state.size!==p.length
  if(fresh){
   const size=p.length,alloc=()=>new Float32Array(size)
   state={size,faces:new Int32Array(size),wet:new Int32Array(size),L:alloc(),R:alloc(),T:alloc(),B:alloc(),target:alloc(),factor:alloc()}
  }
  const {faces,wet,L,R,T,B,target,factor}=state
  let count=0
  for(let k=0;k<kind.length;k++){
   if(kind[k]!==1){p[k]=0;continue}
   faces[count]=k+Math.floor(k/N);wet[count++]=k
   const l=L[k]=2-kind[k-1],r=R[k]=2-kind[k+1],t=T[k]=2-kind[k-N],b=B[k]=2-kind[k+N]
   const face=faces[count-1]
   factor[k]=omega/Math.max(.25,l*A[face]+r*A[face+1]+t*C[k]+b*C[k+N])
   target[k]=Math.min(.04,gain*Math.max(0,rho[k]/f.ppc-1-compression))/dt
   if((relax||f.bodies)&&l===1&&r===1&&t===1&&b===1&&rho[k]<f.ppc*.98)target[k]=Math.max(-.008,.022*(rho[k]/f.ppc-.98))/dt
   if(fresh)p[k]=kind[k-N]===1?p[k-N]+f.gravity:.5*f.gravity
   const a=face,q=p[k]*dt
   u[a]-=l*q;u[a+1]+=r*q;v[k]-=t*q;v[k+N]+=b*q
  }
  for(let it=1;it<=sweeps;it++){
   let peak=0
   for(let i=0;i<count;i++){
    const k=wet[i],a=faces[i]
    const d=u[a+1]*A[a+1]-u[a]*A[a]+v[k+N]*C[k+N]-v[k]*C[k]-target[k]
    peak=Math.max(peak,Math.abs(d))
    const q=d*factor[k]
    p[k]-=q/dt
    u[a]+=q*L[k];u[a+1]-=q*R[k];v[k]+=q*T[k];v[k+N]-=q*B[k]
   }
   f.iterUsed=it
   if(peak<tolerance)break
  }
  let residual=0
  for(let i=0;i<count;i++){
   const k=wet[i],a=faces[i]
   residual=Math.max(residual,Math.abs(u[a+1]*A[a+1]-u[a]*A[a]+v[k+N]*C[k+N]-v[k]*C[k]-target[k]))
  }
  f.residual=residual
 }
}
