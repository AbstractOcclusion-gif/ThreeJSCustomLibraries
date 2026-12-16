// Guided full-depth circular cross sections. Heights, velocities and radii
// are SI, positive up. The surrounding free surface is measured from particles.
export function fraction(y,r,water){
 const a=Math.max(-1,Math.min(1,(water-y)/r))
 return .5+(Math.asin(a)+a*Math.sqrt(1-a*a))/Math.PI
}
export function drum(x,y,r,density,name){
 return {x,y,r,density,name,vx:0,vy:0,wet:0,lift:0,volume:0,held:false,target:null}
}
function median(a){
 if(!a.length)return 0
 a.sort((x,y)=>x-y)
 return a[a.length>>1]
}
export function instruments(domain,scene,external=null){
 const f=domain.fluid,h=f.cell,gate=scene==='snail'
 const bodies=external??(gate?[drum(6.14,2.1,.56,610,'Snail')]:[drum(3.35,5.25,.78,460,'Cork'),drum(8.5,4.7,.68,1420,'Ballast')])
 const top=new Float32Array(f.nx),terrain=f.solid.slice()
 const state={bodies,gate,latched:gate,head:0,level:0,initial:null,release:null,elapsed:0,displaced:0}
 function surface(lo,hi){
  const values=[]
  for(let i=0;i<top.length;i++){
   const x=(i+.5)*h
   if(x>lo&&x<hi&&top[i])values.push(top[i])
  }
  return median(values)
 }
 function read(){
  top.fill(0)
  for(const p of f.particles){
   const i=Math.floor(p.x);top[i]=Math.max(top[i],(f.ny-p.y+.25)*h)
  }
  state.level=gate?surface(.7,5.3):median([surface(.7,2.25),surface(4.55,7.3),surface(9.65,11.3)])
  if(state.initial===null)state.initial=state.level
  state.downstream=surface(6.7,11.2)
  if(gate&&state.latched)state.head=f.gravity*h*Math.max(0,state.level-Math.max(2.1,state.downstream))
 }
 // Use the same signed solid for the pressure mask and the liquid exclusion.
 function mark(){
  f.solid.set(terrain);f.bodyCells.fill(0)
  for(const b of bodies){
   const r=b.r/h,x=b.x/h,y=f.ny-b.y/h
   for(let j=Math.max(1,Math.floor(y-r));j<=Math.min(f.ny-2,y+r);j++)
    for(let i=Math.max(1,Math.floor(x-r));i<=Math.min(f.nx-2,x+r);i++)
    {
     const k=j*f.nx+i
     f.bodyCells[k]=1
     if((i+.5-x)**2+(j+.5-y)**2<r*r)f.solid[k]=1
    }
  }
 }
 // Redirect particles swept by a moving wall in the wall's local frame.
 function sweep(b){
  const x=b.x/h,y=f.ny-b.y/h,R=b.r/h,staged=[]
  for(const p of f.particles){
   const a=p.x-x,c=p.y-y
   if(Math.abs(a)>R+1||Math.abs(c)>R+1)continue
   const d=Math.hypot(a,c)
   if(d>R+.12&&!f.solid[Math.floor(p.y)*f.nx+Math.floor(p.x)])continue
   const angle=Math.atan2(c,a)
   let found=false
   search:for(const extra of [.14,.27,.5,.75,1])for(const offset of [0,.12,-.12,.25,-.25,.45,-.45]){
    const nx=Math.cos(angle+offset),ny=Math.sin(angle+offset)
    const u=x+(R+extra)*nx,v=y+(R+extra)*ny
    if(Math.hypot(u-p.x,v-p.y)>1.45||f.blocked(u,v))continue
    if(terrain[Math.floor((v+p.y)/2)*f.nx+Math.floor((u+p.x)/2)])continue
    const relative=(p.vx-b.vx/h)*nx+(p.vy+b.vy/h)*ny
    staged.push({p,u,v,nx,ny,relative})
    found=true;break search
   }
   if(!found)return false
  }
  for(const {p,u,v,nx,ny,relative} of staged){
   p.x=u;p.y=v
   if(relative<0){p.vx-=relative*nx;p.vy-=relative*ny}
  }
  return true
 }
 function step({gravity=9.81,density=460,threshold=16}={}){
  const dt=f.dt;state.elapsed+=dt
  read()
  state.displaced=0
  for(const b of bodies){
   const onRail=gate&&b.x<6.95
   if(!gate&&b===bodies[0])b.density=density
   const level=gate?state.downstream:state.level
   const V=Math.PI*b.r*b.r*f.thickness
   b.wet=fraction(b.y,b.r,level)
   b.volume=b.wet*V;b.lift=1000*gravity*b.volume
   state.displaced+=b.volume
   const prevX=b.x,prevY=b.y
   if(gate){
    const dp=gravity*Math.max(0,state.level-Math.max(2.1,state.downstream))
    state.head=dp
    if(state.latched&&(state.manual||dp>=threshold)){state.latched=false;state.release=state.elapsed;state.releaseHead=dp}
    if(state.latched)continue
    if(onRail)b.vx+=dp*1000*.86*f.thickness*dt/(V*b.density)
    else b.vx*=Math.exp(-dt*(.24+2*b.wet))
    b.x+=Math.min(.24*h,b.vx*dt)
    if(b.x>11.48-b.r){b.x=11.48-b.r;b.vx*=-.23}
    if(!onRail&&b.x<6.95){b.x=6.95;b.vx=0}
   }
   if(!onRail){
    const acc=gravity*(b.wet*1000/b.density-1)
    b.vy=(b.vy+acc*dt)*Math.exp(-dt*(.12+5*b.wet))
    if(b.target!==null)b.vy=Math.max(-3,Math.min(3,10*(b.target-b.y)))
    b.y+=Math.max(-.24*h,Math.min(.24*h,b.vy*dt))
    const low=.55+b.r+h*.75,high=7.7-b.r-h*.75
    if(b.y<low||b.y>high){b.y=Math.max(low,Math.min(high,b.y));b.vy=0}
   }
   if(prevX===b.x&&prevY===b.y)continue
   mark()
   if(!sweep(b)){
    b.x=prevX;b.y=prevY;b.vx=b.vy=0;mark()
    state.rejected=(state.rejected||0)+1
   }
  }
  state.expected=state.displaced/(11.2*f.thickness)
  domain.particleIndex.invalidate()
 }
 function localLevel(x,r){
  const reach=r+2.5*h
  return surface(x-reach,x+reach)
 }
 function current(x,y,r){
  let vx=0,vy=0,count=0
  const [a,b]=domain.toGrid(x,y)
  domain.particleIndex.visit(a,b,r/h+1.6,p=>{count++;vx+=p.vx;vy+=p.vy})
  return {x:vx*h/(count||1),y:-vy*h/(count||1)}
 }
 // Stage all particle moves together against the union of the new hulls.
 function commitMotion(){
  mark()
  const moves=[]
  for(const p of f.particles){
   if(!f.blocked(p.x,p.y))continue
   let best=Infinity,move=null
   for(const b of bodies){
    const x=b.x/h,y=f.ny-b.y/h,R=b.r/h
    if(Math.hypot(p.x-x,p.y-y)>R+1.4)continue
    const theta=Math.atan2(p.y-y,p.x-x)
    for(const offset of [0,.16,-.16,.34,-.34,.62,-.62,.92,-.92]){
     const nx=Math.cos(theta+offset),ny=Math.sin(theta+offset)
     for(const delta of [.14,.43,.72,1.05]){
      const u=x+(R+delta)*nx,v=y+(R+delta)*ny,d=Math.hypot(u-p.x,v-p.y)
      if(d>=best||d>1.75||f.blocked(u,v))continue
      const rel=Math.min(0,(p.vx-b.vx/h)*nx+(p.vy+b.vy/h)*ny)
      move={p,u,v,nx,ny,rel};best=d
     }
    }
   }
   if(!move){
    for(const b of bodies){b.x=b.oldX;b.y=b.oldY;b.vx=0;b.vy=0}
    mark();state.rejected=(state.rejected||0)+1
    return
   }
   moves.push(move)
  }
  for(const {p,u,v,nx,ny,rel} of moves){p.x=u;p.y=v;p.vx-=nx*rel;p.vy-=ny*rel}
  domain.particleIndex.invalidate()
 }
 f.bodies=bodies
 mark()
 return Object.assign(state,{step,read,mark,current,localLevel,commitMotion})
}
