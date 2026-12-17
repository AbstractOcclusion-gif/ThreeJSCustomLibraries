// The XY slice has no lateral escape in Z. Dissipate part of a plunging
// jet's excess speed at the receiving sheet, before pressure projection.
// Coordinates in cells, positive Y down. Thresholds in metres per second.
const FALL_SPEED=1.55, SHEET_SPEED=.95, ENTRY_SPEED=.52, RETAIN=.045, PLUNGE_SPEED=2.5
// Limit entrainment to a short-lived patch of connected water. Keep
// the falling stream, adjacent cavities and outgoing surge independent.
const CONTACT_TIME=.22, CONTACT_DEPTH=5
export function softenEntry(p,f,fx,until){
 // Let oblique surges carry water through outlets and tunnels.
 if(p.vy*f.cell<=FALL_SPEED||Math.abs(p.vx)>=p.vy)return
 const {nx,cell}=f,{mass,vy}=fx
 const k=Math.floor(p.y)*nx+Math.floor(p.x),below=k+nx
 if((mass[k]>f.ppc&&p.vy*cell<PLUNGE_SPEED)||!mass[below]||!f.openV[below])return
 // Only a supported sheet on both sides qualifies. A narrow falling
 // column or the leading edge of a dry breach stays in free flight.
 const j=mass[k-1]&&mass[k+1]?k:below
 if(!mass[j-1]||!mass[j+1]||!mass[j+nx]||!f.openV[j+nx])return
 if(mass[j-nx-1]&&mass[j-nx+1]&&mass[j-nx])return
 const face=j+Math.floor(j/nx)
 if(!f.openU[face]||!f.openU[face+1])return
 const sheet=.5*(vy[j-1]+vy[j+1])
 if(Math.abs(sheet)*cell>SHEET_SPEED&&p.vy*cell<PLUNGE_SPEED)return
 const limit=Math.min(SHEET_SPEED/cell,Math.max(0,sheet))+ENTRY_SPEED/cell
 if(p.vy<=limit)return
 p.vy=limit+RETAIN*(p.vy-limit)
 const end=f.time+CONTACT_TIME
 for(let b=j;b<j+nx*CONTACT_DEPTH&&mass[b];b+=nx){
  if(b>j&&!f.openV[b])break
  until[b]=end
  const side=b+Math.floor(b/nx)
  if(mass[b-1]&&f.openU[side])until[b-1]=end
  if(mass[b+1]&&f.openU[side+1])until[b+1]=end
 }
}

// A surface tap is wide enough to displace the crest. Its downward
// reach is shorter so the impulse cannot lift a whole shallow column.
const SPLASH_RADIUS=2.2, SPLASH_DEPTH=1.15, SPLASH_SPEED=1.6
export function surfaceKick(f,effects,gx,gy,strength){
 const refined=f.restPolicy==='refined-rest'
 const kick=SPLASH_SPEED/f.cell
 let touched=false
 for(const p of f.particles){
  const dx=p.x-gx,dy=p.y-gy,r=Math.hypot(dx,dy)
  if(r>=SPLASH_RADIUS)continue
  let w=(1-r/SPLASH_RADIUS)*Math.min(strength,3)
  if(refined&&dy>0){
   if(dy>=SPLASH_DEPTH)continue
   const t=dy/SPLASH_DEPTH
   w*=1-t*t*(3-2*t)
  }
  p.vx+=dx/Math.max(r,.35)*kick*w
  p.vy-=kick*w
  touched=true
 }
 if(touched){
  f.rest.wake();effects.rebuild()
  effects.deposit(gx,gy,refined?SPLASH_DEPTH:SPLASH_RADIUS,Math.min(strength,1))
 }
 return touched
}
