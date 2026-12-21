// Staggered grid projection. Pressure is stored as p/(density*cell²).
// Air is atmospheric at half a cell, solid faces carry no flux.
// relax: draw under-dense cells below the surface back to nominal density,
// rock contact included. Off by default. Body fixtures keep f.bodies.
const SAMPLES=4,MIN_OPEN=.3,REST_DENSITY=.98,RELAX_GAIN=.022,RELAX_LIMIT=.008
// Share of each cell-centred density stencil that particles can occupy.
// The bilinear splat spreads one cell over its 3x3 block with these weights.
function openStencil(f,open,area){
 const {nx,ny,soil,solid}=f,stride=nx+1,v=soil.field
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
  const k=j*nx+i,n=(ny-1-j)*stride+i
  if(solid[k]){area[k]=0;continue}
  const a=v[n],b=v[n+1],c=v[n+stride],d=v[n+stride+1]
  if(Math.max(a,b,c,d)<0){area[k]=1;continue}
  let free=0
  for(let q=0;q<SAMPLES;q++)for(let p=0;p<SAMPLES;p++){
   const x=(p+.5)/SAMPLES,y=(q+.5)/SAMPLES
   if((a*(1-x)+b*x)*(1-y)+(c*(1-x)+d*x)*y<=0)free++
  }
  area[k]=free/(SAMPLES*SAMPLES)
 }
 for(let j=1;j<ny-1;j++)for(let i=1,k=j*nx+1;i<nx-1;i++,k++){
  open[k]=(36*area[k]+6*(area[k-1]+area[k+1]+area[k-nx]+area[k+nx])+
   area[k-nx-1]+area[k-nx+1]+area[k+nx-1]+area[k+nx+1])/64
 }
}
export function projector({sweeps=48,omega=1.76,tolerance=.003,compression=.01,gain=.055,relax=false}={}){
 let state,open,area,terrain
 return (f,dt)=>{
  const {nx:N,kind,pressure:p,rho,u,v}=f
  const A=f.openU,C=f.openV
  const fresh=!state||state.size!==p.length
  if(fresh){
   const size=p.length,alloc=()=>new Float32Array(size)
   state={size,faces:new Int32Array(size),wet:new Int32Array(size),L:alloc(),R:alloc(),T:alloc(),B:alloc(),target:alloc(),factor:alloc()}
  }
  const {faces,wet,L,R,T,B,target,factor}=state
  if(relax&&(fresh||terrain!==f.soil.version)){
   if(fresh){open=new Float32Array(p.length);area=new Float32Array(p.length)}
   openStencil(f,open,area);terrain=f.soil.version
  }
  let count=0
  for(let k=0;k<kind.length;k++){
   if(kind[k]!==1){p[k]=0;continue}
   faces[count]=k+Math.floor(k/N);wet[count++]=k
   const l=L[k]=2-kind[k-1],r=R[k]=2-kind[k+1],t=T[k]=2-kind[k-N],b=B[k]=2-kind[k+N]
   const face=faces[count-1]
   factor[k]=omega/Math.max(.25,l*A[face]+r*A[face+1]+t*C[k]+b*C[k+N])
   target[k]=Math.min(.04,gain*Math.max(0,rho[k]/f.ppc-1-compression))/dt
   if(f.bodies&&l===1&&r===1&&t===1&&b===1&&rho[k]<f.ppc*.98)target[k]=Math.max(-.008,.022*(rho[k]/f.ppc-.98))/dt
   if(relax&&l<2&&r<2&&t<2&&b<2&&open[k]>=MIN_OPEN){
    const density=rho[k]/(f.ppc*open[k])
    if(density<REST_DENSITY)target[k]=Math.max(-RELAX_LIMIT,RELAX_GAIN*(density-REST_DENSITY))/dt
   }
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
