// Merge occupied columns across short gaps. Stacked pools share one wake
// group. A four-column dry buffer keeps pressure and particle stencils apart.
export function poolSleep(f,{settleContacts=false}={}){
 // Isolated grid-edge oscillations can keep an otherwise resting pool awake.
 // Require bounded motion of every particle for a full second.
 let anchors=new WeakMap(),held=0
 function stationary(){
  if(!settleContacts||!f.particles.length)return false
  let stable=true
  for(const p of f.particles){
   const ref=anchors.get(p)
   if(!ref||(p.x-ref.x)**2+(p.y-ref.y)**2>.075**2||
      (p.vx*p.vx+p.vy*p.vy)*f.cell*f.cell>.16**2){stable=false;break}
  }
  if(!stable){
   held=0
   for(const p of f.particles){
    let ref=anchors.get(p)
    if(!ref){ref={};anchors.set(p,ref)}
    ref.x=p.x;ref.y=p.y
   }
  }else held+=f.dt
  return held>=1
 }
 const {nx,ny}=f
 const count=new Int32Array(nx),peak=new Float64Array(nx),age=new Float64Array(nx)
 const asleep=new Uint8Array(nx),active=[],saved=new Float32Array(nx*ny*2)
 let version=-1,gravity,all=false,regions=0,sleeping=0,resting=0
 function wake(){
  held=0;all=false;age.fill(0);asleep.fill(0);regions=sleeping=resting=0
 }
 function classify(){
  count.fill(0);peak.fill(0);asleep.fill(0)
  for(const p of f.particles){
   const x=Math.floor(p.x)
   count[x]++;peak[x]=Math.max(peak[x],p.vx*p.vx+p.vy*p.vy)
  }
  regions=sleeping=resting=0
  for(let x=0;x<nx;){
   if(!count[x]){age[x++]=0;continue}
   let end=x,quiet=Infinity,n=0
   for(let i=x;i<nx&&i<=end+4;i++)if(count[i]){
    end=i;n+=count[i]
    quiet=Math.min(quiet,peak[i]*f.cell*f.cell<.003**2?age[i]+f.dt:0)
   }
   regions++
   age.fill(quiet,x,end+1)
   if(quiet>=.5){
    asleep.fill(1,x,end+1);resting+=n;sleeping++
   }
   x=end+1
  }
  all=regions>0&&regions===sleeping
 }
 function solve(domain,enabled){
  if(!enabled||version!==domain.terrainVersion||gravity!==f.gravity){
   wake();version=domain.terrainVersion;gravity=f.gravity
   domain.step();return
  }
  if(!all){
   classify()
   if(!all&&stationary()){
    all=true;sleeping=regions;resting=f.particles.length
    for(const p of f.particles)p.vx=p.vy=0
   }
  }
  if(!sleeping){domain.step();return}
  if(all){f.iterUsed=0;return}
  // Keep the original particle ledger intact outside the solve. Restore
  // hydrostatic pressure and density where the active grid was cleared.
  const parts=f.particles
  active.length=0
  for(const p of parts)if(!asleep[Math.floor(p.x)])active.push(p)
  for(let k=0;k<f.kind.length;k++)if(asleep[k%nx]){
   saved[2*k]=f.pressure[k];saved[2*k+1]=f.rho[k]
  }
  f.particles=active
  try{domain.step()}finally{f.particles=parts}
  for(let k=0;k<f.kind.length;k++)if(asleep[k%nx]){
   f.pressure[k]=saved[2*k];f.rho[k]=saved[2*k+1]
  }
  for(const p of parts)if(asleep[Math.floor(p.x)])f.kind[Math.floor(p.y)*nx+Math.floor(p.x)]=1
 }
 return {solve,wake,get stats(){return {regions,sleeping,resting,all}}}
}
