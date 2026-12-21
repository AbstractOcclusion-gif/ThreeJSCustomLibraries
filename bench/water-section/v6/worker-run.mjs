import {experiment} from './experiment.mjs'
import {diffuse} from './viscosity.mjs'
// One solver owner. Recycle snapshots of particles and display grids,
// and send terrain only after an edit. No SharedArrayBuffer or server needed.
export function solverLoop(send){
 let world,version
 return ({init,commands,steps,cfg,buffer,gridBuffer,grip})=>{
  if(init){
   const a=init.anatomy
   const model=a?{...a,radius:u=>a.radii[Math.round(u*(a.radii.length-1))]}:null
   world=experiment(init.scene,init.cell,model)
   world.f.dt=init.dt;version=world.domain.terrainVersion
  }
  const {f,fx,domain}=world
  const started=performance.now()
  world.spring.rate=cfg.spring;world.drain.rate=cfg.drain
  if(world.rig?.free)world.rig.grip=grip?{...grip,node:world.rig.bodies[grip.index]}:null
  for(const [op,...args] of commands){
   if(op==='kick')world.rig.kick()
   else if(op==='dive')for(const p of world.rig.bodies)p.vy=-4
   else world[op](...args)
  }
  for(let i=0;i<steps;i++){
   diffuse(domain,cfg.nu);world.step(cfg)
  }
  const {time,first,rejected,status,job}=world
  const state={time,first,rejected,status,job,stats:world.rest.stats,steps,cost:performance.now()-started}
  if(world.rig?.free){
   const {angle,omega,wet,level,roll,elapsed,mood,bodies}=world.rig
   state.pose={angle,omega,wet,level,roll,elapsed,mood,
    nodes:bodies.map(({x,y,vx,vy,wet})=>({x,y,vx,vy,wet}))}
  }
  if(version!==domain.terrainVersion){
   version=domain.terrainVersion
   state.terrain={version,field:world.soil.field,solid:f.solid}
  }
  const n=f.particles.length*4
  const points=buffer?.byteLength>=n*4?new Float32Array(buffer,0,n):new Float32Array(n)
  let i=0
  for(const p of f.particles){
   points[i++]=p.x;points[i++]=p.y;points[i++]=p.vx;points[i++]=p.vy
  }
  const {pressure,rho,kind,gravity,input,output,iterUsed,residual}=f
  const {air,spray,impacts,ripples,foam,sediment,wet,vx,vy,fall,ripple}=fx
  // Alternate display buffers. The solver retains its mutable grids.
  const fluid={pressure,rho,kind,gravity,input,output,iterUsed,residual}
  const effects={air,spray,impacts,ripples,foam,sediment,wet,vx,vy,fall,ripple}
  const bytes=kind.byteLength+9*pressure.byteLength
  const slab=gridBuffer?.byteLength===bytes?gridBuffer:new ArrayBuffer(bytes)
  let offset=0
  function pack(group,key){
   const src=group[key],copy=new src.constructor(slab,offset,src.length)
   copy.set(src);group[key]=copy;offset+=src.byteLength
  }
  pack(fluid,'pressure');pack(fluid,'rho')
  for(const key of ['foam','sediment','wet','vx','vy','fall','ripple'])pack(effects,key)
  pack(fluid,'kind')
  send({...state,points,fluid,effects},[points.buffer,slab])
 }
}
