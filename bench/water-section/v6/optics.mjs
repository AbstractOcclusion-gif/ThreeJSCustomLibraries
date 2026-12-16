// The lab has a closed collision rim. Admit light just below its top, then
// attenuate along a slanted column through water, terrain and moving hulls.
export function lightGrid(e,work){
 const {f,fx}=e,{nx,ny}=f,n=nx*ny
 if(work.grid?.length!==4*n||work.top?.length!==nx){
  work.grid=new Uint8ClampedArray(4*n)
  work.top=new Float32Array(nx)
 }
 const {grid,top}=work
 top.fill(ny)
 for(const p of f.particles){
  const i=Math.floor(p.x)
  top[i]=Math.min(top[i],p.y-.25)
 }
 const start=Math.ceil(.31/f.cell),attenuation=Math.exp(-.32*f.cell)
 for(let j=0,k=0;j<ny;j++)for(let i=0;i<nx;i++,k++){
  const up=(k-nx)*4+2
  const sun=j<start?255:f.solid[k]?0:(.69*grid[up]+.31*(i?grid[up-4]:0))
  // Velocity is stored in grid cells per second, centred exactly on 128.
  grid[k*4]=128+2*fx.vx[k]
  grid[k*4+1]=128+2*fx.vy[k]
  grid[k*4+2]=sun*(j>top[i]?attenuation:1)
  grid[k*4+3]=255*top[i]/ny
 }
 return grid
}

// Only the liquid integration is rescaled. The CPU terrain cache, screen
// projection, number of solver ticks and final creature pass stay fixed.
export function waterBudget(){
 const scales=[.56,.68,.8,.9,1]
 let index=2,slow=0,fast=0,frames=0,seconds=0
 function reset(){index=2;slow=fast=frames=seconds=0}
 function observe(dt){
  if(dt<=0||dt>.25)return
  frames++;seconds+=dt
  if(seconds<.8)return
  const rate=frames/seconds
  slow=rate<34?slow+1:0;fast=rate>49?fast+1:0
  if(slow>=2){index=Math.max(0,index-1);slow=0}
  if(fast>=4){index=Math.min(scales.length-1,index+1);fast=0}
  frames=seconds=0
 }
 return {observe,reset,get scale(){return scales[index]}}
}
