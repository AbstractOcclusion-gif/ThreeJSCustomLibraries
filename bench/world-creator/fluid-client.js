// Keep one batch in flight. All terrain changes come from accepted stamps,
// so the mesh can never get ahead of collision or rejected wet fills.
export function fluidClient(runtime,doc,reshape,report,spawn){
 const water=runtime.experimentalFluid,{fluid:f,soil,domain,effects}=water
 const worker=spawn()
 const original={},queue=[]
 let init={doc,origin:soil.origin,size:soil.size,field:soil.field},steps=0,flight=null,buffer,closed=false,timer
 for(const op of ['dig','fill','splash','setBoundaryOpen','step']){
  original[op]=runtime[op]
  runtime[op]=(...args)=>{
   if(op==='step'){steps=Math.min(12,steps+1);return}
   queue.push([op,...args])
   if(op==='setBoundaryOpen')return original[op](...args)
   return true
  }
 }
 function close(){
  closed=true;clearTimeout(timer);worker.terminate()
  Object.assign(runtime,original);delete f.remoteRest
 }
 function fail(reason){
  if(closed)return
  close()
  f.rest.wake()
  for(const batch of [flight,{commands:queue,steps}]){
   if(!batch)continue
   for(const [op,...args] of batch.commands)original[op](...args)
   for(let i=0;i<batch.steps;i++)original.step()
  }
  // Say why. A blocked worker, a script error and a slow reply need different fixes.
  reshape();report('Water worker unavailable ('+reason+'). Continuing on the main thread.')
 }
 worker.onerror=event=>{event.preventDefault();fail(event.message?'error: '+event.message:'could not start')}
 worker.onmessageerror=()=>fail('unreadable reply')
 worker.onmessage=({data:s})=>{
  if(closed)return
  clearTimeout(timer)
  if(s.idle){f.time=s.time;buffer=s.buffer;flight=null;flush();return}
  const {data,count,terrain,accepted}=s
  if(terrain){
   for(const [op,...args] of accepted)soil[op](...args)
   f.solid.set(terrain.solid);domain.terrainVersion=terrain.version
   f.refreshFaces(0,f.nx,0,f.ny);water.bed.refresh()
  }
  let i=0
  f.particles.length=count
  for(let n=0;n<count;n++){
   const p=f.particles[n]??={}
   p.x=data[i++];p.y=data[i++];p.vx=data[i++];p.vy=data[i++]
  }
  domain.particleIndex.invalidate()
  f.time=s.time;f.input=s.input;f.output=s.output;f.remoteRest=s.stats
  for(const [id,volume,carry,serial] of s.boundaries)Object.assign(domain.boundaries.get(id),{volume,carry,serial})
  for(const key of s.fields){
   const end=i+f.nx*f.ny
   effects[key].set(data.subarray(i,end));i=end
  }
  effects.air=s.air;effects.spray=s.spray;effects.impacts=s.impacts
  if(!terrain&&flight.commands.some(c=>c[0]==='fill'))report('No fill applied (occupied by water or already solid).')
  buffer=data.buffer;flight=null
  if(terrain)reshape()
  flush()
 }
 function flush(){
  if(closed||flight||(!init&&!steps&&!queue.length))return
  flight={steps,commands:queue.splice(0)};steps=0
  timer=setTimeout(fail,10000,'no reply in 10 s')
  try{worker.postMessage({...flight,init,buffer},buffer?[buffer]:[]);init=null;buffer=null}
  catch(error){fail('send failed: '+error.message)}
 }
 return {close,flush,get active(){return !closed}}
}
