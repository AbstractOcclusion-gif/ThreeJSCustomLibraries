// Adapt display work only. The clock reports simulated seconds per wall second.
export function pacing(profile,button,hud,report){
 const tiers=['eco','mobile','full']
 let level=1,fast=0,elapsed=0,frames=0,updates=0,sim=0,trial=null
 const tier=()=>profile.value==='auto'?tiers[level]:profile.value
 function reset(){
  elapsed=frames=updates=sim=fast=0
  trial=null
  button.textContent='Test 10 s'
  hud.textContent=tier()+' · ready'
 }
 function start(label,onWarm){
  reset()
  trial={label,onWarm,warm:1000,intervals:[],physics:0,draw:0,time:0,updates:0,sim:0}
  report.textContent=''
  button.textContent='Warming up'
 }
 function sample(dt,advance,physics,draw,target,adaptive){
  const ms=dt*1000
  elapsed+=ms;frames++;sim+=advance;if(advance>0)updates++
  if(elapsed>=1000){
   const rate=frames*1000/elapsed
   hud.textContent=tier()+' · '+rate.toFixed(1)+' fps · '+(updates*1000/elapsed).toFixed(0)+' updates/s · '+(sim*1000/elapsed).toFixed(2)+'× / '+target+'×'
   // Downshift promptly, require sustained headroom before upgrading.
   if(adaptive&&profile.value==='auto'&&!trial){
    fast=rate>49?fast+1:0
    if(rate<27&&level>0)level--
    else if(fast>=5&&level<2){level++;fast=0}
   }
   elapsed=frames=updates=sim=0
  }
  const t=trial
  if(!t)return
  if(t.warm>0){
   t.warm-=ms
   if(t.warm<=0)t.onWarm?.()
   return
  }
  if(advance>0)t.updates++
  t.intervals.push(ms);t.time+=ms;t.sim+=advance;t.physics+=physics;t.draw+=draw
  button.textContent='Stop · '+Math.ceil(Math.max(0,10000-t.time)/1000)+' s'
  if(t.time<10000)return
  const n=t.intervals.length,p95=t.intervals.sort((a,b)=>a-b)[Math.ceil(.95*n)-1]
  report.textContent=[typeof t.label==='function'?t.label():t.label,tier(),(1000*n/t.time).toFixed(1)+' fps','p95 '+p95.toFixed(1)+' ms',
   (1000*t.updates/t.time).toFixed(1)+' updates/s','physics '+(t.physics/n).toFixed(1)+' ms','draw '+(t.draw/n).toFixed(1)+' ms',
   (1000*t.sim/t.time).toFixed(2)+'× of '+target+'×'].join(' · ')
  reset()
 }
 return {start,reset,sample,tier,get testing(){return !!trial}}
}
