// Display waves are keyed to simulation time. Never touch solver particles.
export function surfaceWaves(){
 const rings=[]
 let owner,version,impact=0,lastWet=0,previous=-1
 function sync(e){
  if(owner===e.domain&&version===e.domain.terrainVersion)return
  owner=e.domain;version=owner.terrainVersion;rings.length=0
  impact=e.fx.impacts;lastWet=e.rig?.wet||0;previous=-1
 }
 function emit(e,x,y,z,power=1){
  sync(e)
  const {f}=e,h=f.cell
  // Follow the nearest local top within the tapped column, including caves.
  let top=-Infinity
  for(const p of f.particles){
   const py=8-(p.y-.25)*h
   if(Math.abs(p.x*h-x)<h*.85&&py<y+1.1&&py>top)top=py
  }
  if(!Number.isFinite(top)||Math.abs(y-top)>1.1)return false
  function reach(sign){
   let d=0
   while(d<2.6&&!e.soil.isGround(x+sign*d,top-.08))d+=h*.5
   return x+sign*d
  }
  const left=reach(-1),right=reach(1)
  if(right-left<h)return false
  if(rings.length===4)rings.shift()
  rings.push({x,y:top,z,start:e.time,power,left,right})
  return true
 }
 function update(e,enabled){
  sync(e)
  if(!enabled){rings.length=0;lastWet=e.rig?.wet||0;impact=e.fx.impacts;return rings}
  if(previous===e.time)return rings
  previous=e.time
  while(rings.length&&e.time-rings[0].start>1.3)rings.shift()
  const rig=e.rig
  if(rig?.free){
   if(lastWet<.035&&rig.wet>=.035){
    const node=rig.bodies.reduce((a,b)=>a.y-a.r<b.y-b.r?a:b)
    emit(e,node.x,rig.level,e.f.thickness*.5,Math.min(1.3,.55+Math.abs(node.vy)*.18))
   }
   lastWet=rig.wet
  }
  if(e.fx.impacts!==impact){
   const hit=e.fx.ripples?.at(-1)
   if(hit&&e.time-(rings.at(-1)?.start??-2)>.14)
    emit(e,hit.x*e.f.cell,8-hit.y*e.f.cell,e.f.thickness*.5,Math.min(1,hit.power))
   impact=e.fx.impacts
  }
  return rings
 }
 return {emit,update}
}
