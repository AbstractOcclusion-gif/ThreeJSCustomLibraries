import {softenEntry} from './impact.mjs'
// Exponential decay in seconds. Use the previous RMS speed to ease into
// the stronger resting drag without changing individual velocity directions.
const PLUME_DECAY=16, LATERAL_DECAY=7, INCOMING_SPEED=2.8
export function poolDrag(f,effects){
 const until=effects?new Float32Array(f.nx*f.ny):null
 let version=f.soil?.version
 let speed2=Infinity
 return function damp(dt,drag,settle){
  if(!drag){speed2=Infinity;return}
  const calm=settle?Math.max(0,1-speed2/1.2**2):0
  const decay=Math.exp(-drag*(1+1.65*calm)*dt)
  if(version!==f.soil?.version){until?.fill(0);version=f.soil?.version}
  const plungeDecay=Math.exp(-dt*PLUME_DECAY)
  const lateralDecay=Math.exp(-dt*LATERAL_DECAY)
  let energy=0
  for(const p of f.particles){
   if(effects){
    const k=Math.floor(p.y)*f.nx+Math.floor(p.x)
    if(until[k]>f.time&&effects.mass[k]>=2&&p.vy*f.cell<INCOMING_SPEED){
     // Let the current turn sideways. Double drag only on the closed bed.
     if(!f.openV[k+f.nx])p.vx*=plungeDecay*plungeDecay
     else p.vx*=lateralDecay
     p.vy*=plungeDecay
    }
    softenEntry(p,f,effects,until)
   }
   p.vx*=decay;p.vy*=decay
   if(settle)energy+=p.vx*p.vx+p.vy*p.vy
  }
  speed2=settle?energy*f.cell*f.cell/Math.max(1,f.particles.length):Infinity
 }
}
