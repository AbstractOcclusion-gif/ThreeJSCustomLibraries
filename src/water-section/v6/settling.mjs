import {softenEntry} from './impact.mjs'
// Exponential decay in seconds. Use the previous RMS speed to ease into
// the stronger resting drag without changing individual velocity directions.
export function poolDrag(f,effects){
 let speed2=Infinity
 return function damp(dt,drag,settle){
  if(!drag){speed2=Infinity;return}
  const calm=settle?Math.max(0,1-speed2/1.2**2):0
  const decay=Math.exp(-drag*(1+1.65*calm)*dt)
  let energy=0
  for(const p of f.particles){
   if(effects)softenEntry(p,f,effects)
   p.vx*=decay;p.vy*=decay
   if(settle)energy+=p.vx*p.vx+p.vy*p.vy
  }
  speed2=settle?energy*f.cell*f.cell/Math.max(1,f.particles.length):Infinity
 }
}
