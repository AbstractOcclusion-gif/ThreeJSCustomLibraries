// At most one batch in flight. UI edits stay ordered behind that batch.
export function threadedView(source,scene,model,receive,failed,anatomy,beforeUpdate){
 const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}))
 let worker
 try{worker=new Worker(url)}finally{URL.revokeObjectURL(url)}
 const view={...model},commands=[]
 const {f,fx,domain,soil}=view
 let pending=false,closed=false,buffer,liveGrid,gridBuffer,timer,init={scene,cell:f.cell,dt:f.dt,anatomy}
 function close(){
  closed=true;clearTimeout(timer);worker.terminate()
 }
 function fail(){
  if(closed)return
  close();failed()
 }
 worker.onerror=event=>{event.preventDefault();fail()}
 worker.onmessageerror=fail
 worker.onmessage=({data})=>{
  if(closed)return
  clearTimeout(timer)
  const {terrain,points,fluid,effects,stats,cost,steps,pose,...info}=data
  beforeUpdate?.()
  if(pose){
   const {nodes,...values}=pose
   Object.assign(view.rig,values)
   nodes.forEach((v,i)=>Object.assign(view.rig.bodies[i],v))
   view.rig.mark()
  }
  if(terrain){
   domain.terrainVersion=terrain.version
   soil.field.set(terrain.field);f.solid.set(terrain.solid)
   f.refreshFaces(0,f.nx,0,f.ny)
  }
  gridBuffer=liveGrid;liveGrid=fluid.pressure.buffer
  Object.assign(view,info);Object.assign(f,fluid);Object.assign(fx,effects)
  f.particles.length=points.length/4
  for(let i=0,k=0;i<points.length;i+=4,k++){
   const p=f.particles[k]??={}
   p.x=points[i];p.y=points[i+1];p.vx=points[i+2];p.vy=points[i+3]
  }
  domain.particleIndex.invalidate()
  view.rest={stats}
  buffer=points.buffer;pending=false
  receive(cost,steps)
 }
 for(const op of ['edit','breach','plug','drill'])view[op]=(...args)=>commands.push([op,...args])
 function submit(steps,cfg){
  if(closed||pending||(!steps&&!commands.length&&!init))return false
  pending=true
  timer=setTimeout(fail,8000)
  try{
   const g=view.rig?.grip
   const grip=g?{index:view.rig.bodies.indexOf(g.node),x:g.x,y:g.y}:null
   worker.postMessage({init,cfg,steps,grip,commands:commands.splice(0),buffer,gridBuffer},[buffer,gridBuffer].filter(Boolean))
   init=buffer=gridBuffer=undefined
  }catch{fail();return false}
  return true
 }
 return {view,submit,close,impulse:op=>commands.push([op])}
}
