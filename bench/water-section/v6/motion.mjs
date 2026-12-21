// Rendering owns the interpolated points. Physics and conservation metrics
// always read the latest completed state. Never extrapolate during a stall.
export function motionView(world){
 const previous=[],particles=[],nodes=[],oldNodes=[]
 const display=Object.create(world),grid=Object.create(world.f)
 Object.defineProperty(display,'time',{value:0,writable:true})
 display.f=grid;grid.particles=particles
 const rig=world.rig
 if(rig?.free){
  display.rig=Object.create(rig)
  display.rig.bodies=nodes
  display.rig.spine=rig.spine.map((p,i)=>nodes[i]=Object.create(p))
 }
 let start=0,span=0,oldTime=0,version=-1,oldIn,oldOut,oldLevel
 function reset(){span=0}
 function capture(){
  oldTime=world.time;version=world.domain.terrainVersion
  const f=world.f
  oldIn=f.input;oldOut=f.output
  previous.length=f.particles.length
  for(let i=0;i<previous.length;i++){
   const p=f.particles[i],a=previous[i]??={}
   a.x=p.x;a.y=p.y
  }
  if(rig?.free){
   oldLevel=rig.level
   for(let i=0;i<rig.bodies.length;i++){
    const p=rig.bodies[i],a=oldNodes[i]??={}
    a.x=p.x;a.y=p.y
   }
  }
 }
 function begin(now,duration){
  const f=world.f
  start=now;span=world.time>oldTime&&version===world.domain.terrainVersion&&
    oldIn===f.input&&oldOut===f.output&&previous.length===f.particles.length?duration:0
 }
 function sample(now){
  if(!span||now>=start+span){reset();return world}
  const t=Math.max(0,(now-start)/span),u=1-t
  const f=world.f
  display.time=oldTime*u+world.time*t
  particles.length=previous.length
  for(let i=0;i<previous.length;i++){
   const a=previous[i],b=f.particles[i],p=particles[i]??={}
   p.x=a.x*u+b.x*t;p.y=a.y*u+b.y*t
   p.vx=b.vx;p.vy=b.vy
   if(f.blocked(p.x,p.y)){p.x=b.x;p.y=b.y}
  }
  if(rig?.free){
   const r=display.rig
   r.elapsed=display.time;r.level=oldLevel*u+rig.level*t
   for(let i=0;i<rig.bodies.length;i++){
    const a=oldNodes[i],b=rig.bodies[i],p=nodes[i]??=Object.create(b)
    p.x=a.x*u+b.x*t;p.y=a.y*u+b.y*t
   }
   r.grip=rig.grip?{...rig.grip,node:nodes[rig.bodies.indexOf(rig.grip.node)]}:null
  }
  return display
 }
 return {capture,begin,sample,reset,get active(){return span>0}}
}
