import {createExperimentalWorldFluid} from '../../src/worldkit/experimental-fluid-runtime.js'
import {createSoil,createBedProfile} from '../../src/water-section/soil.js'

// A command batch ends at a fixed-step boundary. Transfer snapshots only,
// never detach a grid that belongs to the pressure or whitewater solver.
export function creatorLoop(send){
 let water,lastFull=-Infinity,wasStill=false
 const fields=['foam','sediment','wet','vx','vy','fall','ripple']
 return ({init,commands,steps,buffer})=>{
  if(init){
   const {doc,origin,size,field}=init
   const soil=createSoil({origin,size,cell:doc.settings.cell,heightAt:()=>origin[1]})
   soil.field.set(field)
   water=createExperimentalWorldFluid({doc,soil,bed:createBedProfile(soil,doc.bounds.y[1]),createSoil,anchors:doc.fluidAnchors})
  }
  const {fluid:f,effects:fx,domain}=water,accepted=[]
  for(const [op,...args] of commands){
   if(op==='dig'||op==='fill'){
    if(water[op](...args))accepted.push([op,...args])
   }else if(op==='setBoundaryOpen'||op==='splash')water[op](...args)
  }
  for(let n=0;n<steps;n++)water.step()
  // No particle motion while sleeping. Refresh cosmetic grids at 5 Hz,
  // always delivering the first stationary state and any command response.
  const still=f.rest.stats.all
  if(still&&wasStill&&!commands.length&&!init&&f.time-lastFull<.2){
   send({idle:true,time:f.time,buffer},buffer?[buffer]:[])
   return
  }
  wasStill=still;lastFull=f.time
  const count=f.particles.length,grid=f.nx*f.ny
  const size=4*count+grid*fields.length
  const slab=buffer?.byteLength>=size*4?buffer:new ArrayBuffer((size+1024)*4)
  const data=new Float32Array(slab,0,size)
  let i=0
  for(const p of f.particles){data[i++]=p.x;data[i++]=p.y;data[i++]=p.vx;data[i++]=p.vy}
  for(const name of fields){data.set(fx[name],i);i+=grid}
  const {time,input,output}=f,{spray,air,impacts}=fx
  const boundaries=Array.from(domain.boundaries.values(),b=>[b.id,b.volume,b.carry,b.serial])
  send({data,count,fields,time,input,output,accepted,boundaries,stats:f.rest.stats,spray,air,impacts,
    terrain:accepted.length?{solid:f.solid,version:domain.terrainVersion}:null},[slab])
 }
}
