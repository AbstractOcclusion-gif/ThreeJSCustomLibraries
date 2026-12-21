// Track air-facing strips in world space, independently of particle order
// and triangulation. Only the displayed cut and shell move between uploads.
// Simulation, optical sampling and the fitted WaterKit ribbons stay current.
const MAX_GAP=.1,MIN_UP=.58,MAX_TRAVEL=.42,MIN_AREA=.1,HALF_RESPONSE_SPEED=1.1
export function surfaceHistory(domain){
 const {fluid:f,left,top}=domain
 const bins=Array.from({length:f.nx+1},()=>[])
 const matches=new Map()
 let last,field,time,version,duration,age,count=0
 let indices=new Uint32Array(0),deltas=new Float32Array(0)
 const bin=x=>Math.max(0,Math.min(f.nx,Math.floor((x-left)/f.cell)))
 // Identical world coordinates on the front, back and strip ends.
 const key=(x,y)=>Math.round((x-left)*65536/f.cell)+Math.round((top-y)*65536/f.cell)*(f.nx+1)*65536
 function index(mesh){
  for(const list of bins)list.length=0
  const p=mesh.positions
  for(let i=mesh.capLength;i<mesh.dynamicEnd;i+=mesh.strip){
   const dx=p[i+3]-p[i],dy=p[i+4]-p[i+1]
   if(dx<=0||Math.abs(dy)>dx)continue
   for(let b=bin(p[i]);b<=bin(p[i+3]);b++)bins[b].push(i)
  }
 }
 // Both snapshots must have submerged support and an open surface.
 // Reject a new sheet, falling thread, roof or intervening air pocket.
 function supported(s,x,y){
  const u=Math.round((x-left)*s.detail/f.cell),v=(top-y)*s.detail/f.cell
  const k=u+Math.ceil(v)*s.width
  return s.field[k+s.width]>=0&&s.field[k-2*s.width]<0
 }
 function match(mesh,i,previous,s,old){
  const x=mesh.positions[i],y=mesh.positions[i+1],id=key(x,y)
  if(matches.has(id)||mesh.normals[i+1]<MIN_UP||!supported(s,x,y))return
  const p=previous.positions,n=previous.normals
  let best=MAX_TRAVEL*f.cell,offset=-1,ratio=0,delta=0
  for(const j of bins[bin(x)]){
   if(x<p[j]||x>p[j+3])continue
   const t=(x-p[j])/(p[j+3]-p[j])
   const dy=p[j+1]+t*(p[j+4]-p[j+1])-y
   if(Math.abs(dy)>=best||Math.min(n[j+1],n[j+4])<MIN_UP)continue
   best=Math.abs(dy);offset=j;ratio=t;delta=dy
  }
  if(offset<0||!supported(old,x,y+delta))return
  // The interpolation segment must stay in the same air/water interval.
  if(f.soil.isGround(x,y+delta*.5)||f.soil.isGround(x,Math.min(y,y+delta)-f.cell*.35))return
  const speed=best/duration
  const gain=1/(1+(speed/HALF_RESPONSE_SPEED)**2)
  matches.set(id,{delta:delta*gain,offset,ratio,gain})
 }
 function guard(p,end){
  // Vertical offsets give a linear signed area throughout interpolation.
  // Reject all copies of a problematic corner, then recheck its neighbours.
  for(let pass=0;pass<4;pass++){
   let rejected=false
   for(let i=0;i<end;i+=18){
    const a=key(p[i],p[i+1]),b=key(p[i+3],p[i+4]),c=key(p[i+6],p[i+7])
    const da=matches.get(a)?.delta??0,db=matches.get(b)?.delta??0,dc=matches.get(c)?.delta??0
    if(!da&&!db&&!dc)continue
    const u=p[i+3]-p[i],v=p[i+6]-p[i]
    const area=u*(p[i+7]-p[i+1])-v*(p[i+4]-p[i+1])
    if(area+u*(dc-da)-v*(db-da)>=MIN_AREA*area)continue
    matches.delete(a);matches.delete(b);matches.delete(c);rejected=true
   }
   if(!rejected)return
  }
  matches.clear()
 }
 function remember(i,q,mesh,prev,row){
  const k=4*count
  indices[count++]=i;deltas[k]=q.delta
  if(row<0)return
  // All Z rows share the cap displacement. Blend the actual previous
  // normals at this depth so reflections do not jump ahead of the shape.
  const a=q.offset+row,b=a+(row%18===15?-3:3),n=prev.normals
  for(let c=0;c<3;c++)deltas[k+1+c]=q.gain*(n[a+c]+q.ratio*(n[b+c]-n[a+c])-mesh.normals[i+c])
 }
 function capture(mesh,s){
  const prev=last,old=field
  count=age=0;matches.clear()
  duration=f.time-time;time=f.time
  const valid=version===domain.terrainVersion&&duration>0&&duration<=MAX_GAP
  version=domain.terrainVersion
  last=(f.remoteRest??f.rest.stats).all?null:mesh
  field=last?s:null
  if(!last||!prev||!valid||mesh.strip!==prev.strip)return
  index(prev)
  const p=mesh.positions,start=mesh.capLength
  for(let i=start;i<mesh.dynamicEnd;i+=mesh.strip){
   match(mesh,i,prev,s,old);match(mesh,i+3,prev,s,old)
  }
  if(!matches.size)return
  guard(p,start)
  if(!matches.size)return
  if(indices.length<mesh.dynamicEnd/3){
   const capacity=Math.ceil(mesh.dynamicEnd/3*1.25)
   indices=new Uint32Array(capacity);deltas=new Float32Array(4*capacity)
  }
  for(let i=0;i<start;i+=3){
   const q=matches.get(key(p[i],p[i+1]))
   if(q)remember(i,q,mesh,prev,-1)
  }
  // Extruded quad order A0 B0 B1 A0 B1 A1. At the last row
  // the two endpoint normals are stored in reverse order.
  for(let i=start;i<mesh.dynamicEnd;i+=mesh.strip){
   const a=matches.get(key(p[i],p[i+1])),b=matches.get(key(p[i+3],p[i+4]))
   if(!a&&!b)continue
   for(let j=0;j<mesh.strip;j+=18){
    const next=j+18===mesh.strip?j+15:j+18
    if(a){
     remember(i+j,a,mesh,prev,j)
     remember(i+j+9,a,mesh,prev,j)
     remember(i+j+15,a,mesh,prev,next)
    }
    if(b){
     remember(i+j+3,b,mesh,prev,j)
     remember(i+j+6,b,mesh,prev,next)
     remember(i+j+12,b,mesh,prev,next)
    }
   }
  }
 }
 function advance(dt,cut,shell){
  if(!count)return
  const fresh=age===0
  age+=dt
  const weight=version===domain.terrainVersion?Math.max(0,1-age/duration):0
  const a=cut.geometry.attributes,b=shell.geometry.attributes
  for(let j=0;j<count;j++){
   const i=indices[j],k=4*j,isCut=i<last.capLength
   const at=isCut?i:i-last.capLength,attrs=isCut?a:b
   attrs.position.array[at+1]=last.positions[i+1]+weight*deltas[k]
   if(!isCut)for(let c=0;c<3;c++)attrs.normal.array[at+c]=last.normals[i+c]+weight*deltas[k+1+c]
  }
  // Three clears update ranges after each draw. Do not upload unused
  // capacity or dense, fitted strips on intermediate frames.
  function dirty(attr,end){
   if(!fresh&&!attr.updateRanges.length)attr.addUpdateRange(0,end)
   attr.needsUpdate=true
  }
  dirty(a.position,last.capLength)
  dirty(b.position,last.dynamicEnd-last.capLength)
  dirty(b.normal,last.dynamicEnd-last.capLength)
  if(!weight)count=0
 }
 return {capture,advance}
}
