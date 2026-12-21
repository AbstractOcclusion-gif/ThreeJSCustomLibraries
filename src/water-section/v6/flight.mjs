// Grid coordinates, Y down. Only exposed particles can leave the grid
// projection. Retain the normal CFL limit, movement and collisions.
const MIN_FALL=1, LOOK_AHEAD=1, CLEARANCE=.18, SPARSE=1
export function freeFlight(f,p){
 const {nx,kind}=f
 const row=Math.floor(p.y),k=row*nx+Math.floor(p.x)
 if(kind[k+nx]===1||kind[k-nx]!==0||f.gravity<=0)return false
 const face=k+row
 if(kind[k-1]!==1&&kind[k+1]!==1&&f.rho[k]<=SPARSE){
  // On exact MAC faces a lone sample can give one side zero
  // weight. Its own pressure then produces a sideways impulse.
  // A jet beside a wall has the same one-sided stencil.
  const missing=!f.wv[k]||!f.wv[k+nx]||!f.wu[face]||!f.wu[face+1]
  if(p.vy>=0&&missing&&kind[k+nx]===0&&!f.blocked(p.x,p.y+CLEARANCE))return true
  if(p.vy>Math.abs(p.vx)&&p.vy*f.cell>=MIN_FALL&&(kind[k-1]===2||kind[k+1]===2)&&
     !f.blocked(p.x,p.y+LOOK_AHEAD))return true
 }
 // A convex lip recedes faster than the falling particle. Compare
 // terrain clearance along the arc, also sampling the half step to
 // avoid launching a sheet up a concave ramp. Keep confined jets
 // coupled to pressure until they have room overhead.
 const speed=Math.abs(p.vx)
 if(speed*speed<f.gravity*LOOK_AHEAD||Math.abs(p.vy)>speed)return false
 const dir=Math.sign(p.vx)
 if(kind[k+dir]===2||kind[k+dir+nx]===1||f.blocked(p.x,p.y-2*LOOK_AHEAD))return false
 if(!f.blocked(p.x,p.y+LOOK_AHEAD)||!f.blocked(p.x-dir*LOOK_AHEAD,p.y+LOOK_AHEAD))return false
 const {soil,cell}=f,wx=soil.origin[0]+p.x*cell,wy=soil.origin[1]+(f.ny-p.y)*cell
 const start=soil.valueAt(wx,wy)
 for(let d=LOOK_AHEAD/2;d<=LOOK_AHEAD;d+=LOOK_AHEAD/2){
  const t=d/speed,drop=p.vy*t+.5*f.gravity*t*t
  if(f.blocked(p.x+dir*d,p.y+drop+CLEARANCE)||
     soil.valueAt(wx+dir*d*cell,wy-drop*cell)>=start)return false
 }
 return true
}
