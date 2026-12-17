// Confirm each connected patch separately before putting its columns to
// sleep. The normal pressure solve can hold a sparse patch in mid-cell.
// Reuse the domain index only on transition, never on a sleeping frame.
const LINK=1, CONTACT_SLOP=.05, MAX_DROP=.04
export function bedSupport(f){
 const seen=new Set(),patch=[],free=[]
 let current
 function visit(p){
  if(seen.has(p)||f.blocked((p.x+current.x)*.5,(p.y+current.y)*.5))return
  patch.push(p);seen.add(p)
 }
 return function supported(domain,left,right){
  if(f.restPolicy!=='refined-rest'||f.gravity<=0)return true
  const r=domain.settings.particleRadius
  const halfSpacing=.5/Math.sqrt(f.ppc)
  seen.clear();free.length=0
  for(const seed of f.particles){
   if(seed.x<left||seed.x>=right||seen.has(seed))continue
   patch.length=0;patch.push(seed);seen.add(seed)
   let contact=false,packed=false
   for(const p of patch){
    current=p
    if(!contact){
     const y=p.y+CONTACT_SLOP
     // A filled row represents half a particle spacing below its
     // centres. Sparse remnants need the actual collision radius.
     if(!packed)packed=f.blocked(p.x,y+halfSpacing)
     contact=f.blocked(p.x,y+r)||f.blocked(p.x-r,y)||f.blocked(p.x+r,y)
    }
    domain.particleIndex.visit(p.x,p.y,LINK,visit)
   }
   if(!contact&&!(packed&&patch.length>=f.ppc))for(const p of patch)free.push(p)
  }
  if(!free.length)return true
  // Release the pressure lock in small collision-tested steps. Do not
  // project onto a distant floor or move the supported water below.
  const dy=Math.min(MAX_DROP,Math.sqrt(2*f.gravity*CONTACT_SLOP)*f.dt)
  for(const p of free)f.move(p,0,dy)
  domain.particleIndex.invalidate()
  return false
 }
}
