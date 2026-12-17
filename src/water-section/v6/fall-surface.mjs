// Display coordinates in cells, Y down. Work in the existing half-cell
// contour, so the cut, shell and optics consume the same falling sheet.
const FALL_SPEED=.6, LINK=2.2, HALF_WIDTH=.375, ALIGN=.82
const BAND=.85, FOOTPRINT=.48, CONTACT=.32, EPS=.001

// Cache distances only along the visible outline. The soil field is signed
// but is not a distance (a steep slope can have a very large gradient).
function shore(domain,bed,w,h){
 if(bed.shore)return bed.shore
 const {cell}=domain.fluid
 const distance=new Float32Array(w*h).fill(Infinity),nodes=[]
 for(const [a,b,c,d] of bed.segments){
  const x=(a-domain.left)/cell,y=(domain.top-b)/cell
  const dx=(c-a)/cell,dy=(b-d)/cell,len=dx*dx+dy*dy
  if(!len)continue
  const i0=Math.max(0,Math.ceil(2*(x+Math.min(0,dx)-BAND)))
  const j0=Math.max(0,Math.ceil(2*(y+Math.min(0,dy)-BAND)))
  for(let j=j0;j<h&&j<=2*(y+Math.max(0,dy)+BAND);j++)
   for(let i=i0;i<w&&i<=2*(x+Math.max(0,dx)+BAND);i++){
    const u=i/2-x,v=j/2-y,k=j*w+i
    const t=Math.max(0,Math.min(1,(u*dx+v*dy)/len))
    const gap=Math.hypot(u-t*dx,v-t*dy)
    if(gap>BAND||gap>=distance[k])continue
    if(distance[k]===Infinity)nodes.push(k)
    distance[k]=gap
   }
 }
 for(const k of nodes)if(bed.soil.isGround(domain.left+k%w*cell/2,domain.top-Math.floor(k/w)*cell/2))
  distance[k]=-Math.max(EPS,distance[k])
 return bed.shore={distance,nodes}
}

export function fallingSheet(field,w,h,domain,bed){
 const {fluid:f,particleIndex:index}=domain
 const min=FALL_SPEED/f.cell

 const {distance,nodes}=shore(domain,bed,w,h)
 // Connect consecutive samples only along their common trajectory. A
 // missed link leaves a droplet. Never predict a continuation into air.
 let p,next,best
 function follow(q,d2){
  if(q.vy<min||q.y<=p.y||d2>=best)return
  const a=q.x-p.x,b=q.y-p.y
  if(a*p.vx+b*p.vy<ALIGN*Math.sqrt(d2*(p.vx*p.vx+p.vy*p.vy))||
     a*q.vx+b*q.vy<ALIGN*Math.sqrt(d2*(q.vx*q.vx+q.vy*q.vy)))return
  for(let i=1;i<4;i++)if(f.blocked(p.x+a*i/4,p.y+b*i/4))return
  best=d2;next=q
 }
 for(p of f.particles){
  if(p.vy<min)continue
  next=null;best=LINK*LINK
  index.visit(p.x,p.y,LINK,follow)
  if(!next)continue
  const dx=next.x-p.x,dy=next.y-p.y
  const left=Math.max(0,Math.ceil(2*(Math.min(p.x,next.x)-HALF_WIDTH)))
  const right=Math.min(w-1,2*(Math.max(p.x,next.x)+HALF_WIDTH))
  for(let j=Math.max(0,Math.ceil(2*(p.y-HALF_WIDTH)));j<h&&j<=2*(next.y+HALF_WIDTH);j++)
   for(let i=left;i<=right;i++){
    const k=j*w+i,u=i/2-p.x,v=j/2-p.y
    if(distance[k]<0)continue
    const t=Math.max(0,Math.min(1,(u*dx+v*dy)/best))
    const value=HALF_WIDTH-Math.hypot(u-t*dx,v-t*dy)
    if(value>field[k]&&!f.blocked(i/2,j/2))field[k]=value
   }
 }
 // The missing-rock density correction and stretched kernel can close
 // a vent. Bound them by the nearest actual footprint at fast edges only.
 let near,fast,x,y
 function sample(q,d2){
  if(q.vy>=min)fast=true
  if(d2<near&&!f.blocked((q.x+x)/2,(q.y+y)/2))near=d2
 }
 for(const k of nodes){
  if(distance[k]<0){field[k]=Math.min(field[k],distance[k]);continue}
  if(field[k]<0)continue
  x=(k%w)/2;y=Math.floor(k/w)/2
  near=Infinity;fast=false
  index.visit(x,y,LINK,sample)
  // At a steep wall the field interpolates diagonally from a wet
  // node to rock. Bound its positive side even in a break in the jet.
  if(!fast){
   field[k]=Math.min(field[k],distance[k]+EPS)
   continue
  }
  const radius=Math.sqrt(near)
  const limit=radius<CONTACT?distance[k]+EPS:Math.min(FOOTPRINT-radius,distance[k]-EPS)
  field[k]=Math.min(field[k],Math.max(-.5,limit))
 }
}
