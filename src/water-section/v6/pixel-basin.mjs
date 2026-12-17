import {appendPuddles} from './puddles.mjs'
import {spillEdges,fitWindow,visibleHead} from './spill-edge.mjs'
// Fixed world-space pixels, independent of screen resolution and camera.
// Sample the very same segments that form the visible terrain side walls.
export function rasterBed(domain,soil,cache){
 const {cell,nx}=domain.fluid,dx=cell/16
 if(cache.bed?.version===soil.version&&cache.bed.soil===soil)return cache.bed
 const columns=Array.from({length:nx*16+1},()=>[])
 const segments=[]
 soil.outline((a,b,c,d)=>{
  segments.push([a,b,c,d])
  if(a===c)return
  const start=Math.ceil((Math.min(a,c)-domain.left)/dx)
  const end=Math.floor((Math.max(a,c)-domain.left)/dx)
  for(let i=start;i<=end;i++){
   columns[i]?.push(b+(d-b)*(domain.left+i*dx-a)/(c-a))
  }
 })
 for(const ys of columns)ys.sort((a,b)=>b-a)
 return cache.bed={columns,segments,edges:spillEdges(segments,cell),dx,version:soil.version,soil}
}

// Every outline crossing in the basin's columns up to one cell above its
// level. An edit that reshapes the basin changes it; one elsewhere, or in
// the air or roof above, does not.
function bedKey(bed,domain,l,r,level){
 let key=0
 const start=Math.ceil((l-domain.left)/bed.dx),end=Math.floor((r-domain.left)/bed.dx)
 const top=level+domain.fluid.cell
 for(let i=start;i<=end;i++)for(const y of bed.columns[i]??[])if(y<=top)key+=y+1
 return key
}

// A single jet packet can briefly drive most particles over the speed
// threshold. Require sustained motion for two packet intervals at nominal
// flow, but release violent motion, drainage and capacity failures at once.
const ACTIVE_SHARE=.65, BREAK_SHARE=.85, BURST_SECONDS=.1, LOCAL_SHARE=.1
function fitBasin(domain,bed,span,blend,old,excluded){
 const {left,top,fluid:f}=domain,{columns,segments,dx}=bed
 const {cell,thickness}=f,seed=(span.x[0]+span.x[1])/2
 function banks(y){
  let l=-Infinity,r=Infinity
  for(const [a,b,c,d] of segments){
   if((b>y)===(d>y))continue
   const x=a+(c-a)*(y-b)/(d-b)
   if(x<seed)l=Math.max(x,l)
   else r=Math.min(x,r)
  }
  return [l,r]
 }
 const refined=f.restPolicy==='refined-rest'
 const window=refined?fitWindow(banks,bed.edges,span,cell):null
 const [l,r]=window?[window.l,window.r]:banks(span.level)
 const scan=window?.high??span.level
 // Keep open channels, waterfalls and shelves with large dry gaps dynamic.
 if(!Number.isFinite(r-l)||Math.abs(span.x[0]-l)>cell*4||Math.abs(span.x[1]-r)>cell*4)return
 const start=Math.ceil((l-left)/dx),end=Math.floor((r-left)/dx)
 const floor=[]
 for(let i=start;i<=end;i++){
  const y=columns[i]?.find(v=>v<=scan)
  if(y===undefined||span.level-y>span.level-span.bedAt(left+i*dx)+cell*2)return
  floor.push(y)
 }
 if(!floor.length)return
 const bedAt=x=>floor[Math.max(0,Math.min(floor.length-1,Math.round((x-left)/dx)-start))]
 // Predict only the contact location. Volume is admitted by the same
 // particle count as before, never by a forecast.
 let count=0,fast=0,falling=0,jetX=0,jetSpeed=0
 const now=f.time,gate=span.level+cell
 let approach=old?.approach
 if(approach&&now>approach.expires)approach=null
 for(const p of f.particles){
  if(excluded?.has(p))continue
  const x=left+p.x*cell,y=top-p.y*cell
  if(x<l||x>r)continue
  const down=p.vy*cell
  if(y>gate&&y<gate+cell*3&&down>.35){
   falling++;jetX+=x;jetSpeed+=down
   const eta=(y-gate)/down,hit=x+p.vx*cell*eta
   if(eta<.28&&hit>=l&&hit<=r&&(!approach||down>=approach.speed)){
    approach={x:hit,speed:down,expires:now+eta+.18}
   }
  }
  if((y<=gate||(old?.receiver&&y<gate+cell*.85&&Math.abs(down)<.55))&&y>=bedAt(x)-dx){
   count++
   if((p.vx*p.vx+p.vy*p.vy)*cell*cell>.35**2)fast++
  }
 }
 if(!count)return
 const unit=f.volume/(f.particles.length*thickness)
 const area=count*unit
 const delta=count-(old?.count??count)
 const localBurst=approach&&fast<=Math.max(3,count*LOCAL_SHARE)
 // A sustained jet can add many particles while the bed remains calm.
 // Keep a short tail between packets. A drain or terrain edit releases it.
 const previous=old?.lastJet??-Infinity
 const lastJet=falling>=2?now:previous
 // A jet can arrive during the optical transition. A measured quiet bed
 // may receive it before the end of the fade. Keep the original fade clock.
 const receiving=refined&&old?.primed&&falling>=2
 const busySince=fast>=count*ACTIVE_SHARE?(old?.busySince??now):undefined
 const burst=busySince!==undefined&&refined&&old?.stream&&fast<count*BREAK_SHARE&&now-busySince<BURST_SECONDS
 const primed=old?.locked||receiving||(refined&&old?.stream)
 const stream=!!primed&&now-lastJet<1.1&&(busySince===undefined||burst)&&delta>=-10
 const receiver=stream||!!(old?.receiver&&fast<=3&&Math.abs(delta)<=2)
 const small=(old?.locked||(refined&&stream))&&(receiver||(Math.abs(count-old.base)<=3&&(fast<=3||!!localBurst)))
 const due=now-(old?.lastHit??-Infinity)>=.16
 const hit=falling?{x:jetX/falling,speed:jetSpeed/falling}:approach
 // The net particle count can be constant. Credit only measured sink
 // removals in this fitted basin, never its requested rate.
 let removed=0
 if(refined)for(const b of domain.boundaries.values()){
  if(b.kind==='sink'&&b.x>=l&&b.x<=r&&b.y<=gate&&b.y>=bedAt(b.x))removed+=b.volume
 }
 const arrived=delta+Math.round((removed-(old?.removed??removed))/(unit*thickness))
 const impact=small&&due&&arrived>0&&hit?{x:hit.x,speed:hit.speed}:null
 const lastHit=impact?now:old?.lastHit
 const column=falling?jetX/falling:old?.column
 if(impact)approach=null
 const dt=Math.max(0,now-(old?.time??now))
 // Exact two-stage low-pass response in simulation seconds. Both
 // stages approach the measured area without oscillating on a step.
 let shown=area,filtered=area
 if(small&&old){
  const tau=receiver ? .15 : .095
  const u=dt/tau,decay=Math.exp(-u)
  const offset=old.filtered-area
  filtered=area+offset*decay
  shown=area+(old.shown-area+u*offset)*decay
  if(Math.abs(shown-area)+Math.abs(filtered-area)<unit*.002)shown=filtered=area
 }
 let low=span.level-cell,high=scan
 function capacity(y){
  let sum=0
  for(const v of floor)sum+=Math.max(0,y-v)
  return sum*dx
 }
 const full=capacity(high)
 if(capacity(low)>area||full<area*.995)return
 if(Number.isFinite(window?.lip)&&area>full+dx*dx)return
 for(let k=0;k<16;k++){
  const mid=(low+high)/2
  if(capacity(mid)<shown)low=mid
  else high=mid
 }
 // A changing set of shoreline columns can move the sampled head
 // abruptly during the handoff. Keep the first calm crossing as the
 // starting point while the ledger target continues to follow flow.
 const startHead=refined&&blend<1&&old&&Math.abs(old.startHead-span.level)<dx*2?
  old.startHead:span.level
 const head=startHead+blend*((low+high)/2-startHead)
 const level=refined?visibleHead(head,window.lip,cell,r-l,unit):head,[a,b]=banks(level)
 if(a<l-dx||b>r+dx||b-a<(r-l)*.65)return
 const points=[[a,level]]
 for(let i=start;i<=end;i++){
  const x=left+i*dx
  if(x<=a||x>=b)continue
  if(floor[i-start]>level+dx)return
  points.push([x,Math.min(level,floor[i-start])])
 }
 points.push([b,level])
 if(points.length<3)return
 return {x:[a,b],level,startHead,bedAt,points,area,l,r,source:span,count,fast,shown,filtered,receiver,column,lastJet,lastHit,stream,approach,impact,small,time:now,busySince,removed,lip:window?.lip,primed:count>=8&&fast<=3,
  bedKey:f.restPolicy==='refined-rest'?bedKey(bed,domain,l,r,level):0}
}

// Use the nearest raster bed below downward-facing wet edges. Apply
// identical offsets to shared cap and shell vertices to keep seams closed.
function movingBed(mesh,domain,bed){
 const {cell}=domain.fluid,{top}=domain
 const offsets=new Map(),edges=mesh.edges
 // A nearby outline is not evidence that an airborne sheet touches it.
 // Verify a local footprint, using the same snapshot as the mesh.
 const {fluid:f,particleIndex}=domain
 const check=f.restPolicy==='refined-rest'&&particleIndex
 const reach=.5/Math.sqrt(f.ppc)+.05
 let supported,bedY
 function support(p){
  if(supported||p.y>bedY||bedY-p.y>reach+.5)return
  if(f.blocked(p.x,p.y+reach))supported=true
 }
 function contact(x,y){
  const column=bed.columns[Math.round(x*cell/bed.dx)]
  if(!column)return
  const height=top-y*cell
  for(const floor of column){
   const gap=(height-floor)/cell
   if(gap<-.08)continue
   if(gap>=.65)break
   if(check&&gap>0){
    // A downward-facing cave roof cannot act as the local floor.
    if(!f.soil.isGround(domain.left+x*cell,floor-bed.dx*.5))return
    bedY=y+gap;supported=false
    particleIndex.visit(x,bedY,.55,support)
    if(!supported)return
   }
   const t=Math.max(0,Math.min(1,(.65-gap)/.45))
   let ys=offsets.get(x)
   if(!ys){ys=new Map();offsets.set(x,ys)}
   // The nearest raster column may be on the far side of a steep
   // wall. Validate the actual continuous vertex, including the path.
   const target=y+gap*t*t*(3-2*t)
   if(check&&gap>0){
    const wx=domain.left+x*cell
    if(f.soil.isGround(wx,top-(target-1e-5)*cell)||
       f.soil.isGround(wx,top-(target+y)*cell/2))return
   }
   ys.set(y,Math.fround(target))
   break
  }
 }
 for(let k=0;k<edges.length;k+=4){
  const x=edges[k],y=edges[k+1],b=edges[k+2],v=edges[k+3]
  if(x-b<=Math.abs(y-v)*.25)continue
  contact(x,y);contact(b,v)
 }
 // A steep bank may pull a short edge across the adjacent triangle.
 // Reject unsafe offsets on all copies of the vertex, including the shell.
 const a=mesh.front
 const moved=i=>offsets.get(a[i])?.get(a[i+1])??a[i+1]
 for(let pass=0;pass<4;pass++){
  let unsafe=false
  for(let i=0;i<a.length;i+=6){
   const dx=a[i+2]-a[i],ex=a[i+4]-a[i]
   const y=moved(i)
   const area=dx*(moved(i+4)-y)-ex*(moved(i+2)-y)
   const original=dx*(a[i+5]-a[i+1])-ex*(a[i+3]-a[i+1])
   if(area>=original*.1)continue
   for(let j=i;j<i+6;j+=2)offsets.get(a[j])?.delete(a[j+1])
   unsafe=true
  }
  if(!unsafe)break
  if(pass===3)return mesh
 }
 for(const array of [mesh.front,edges])for(let i=0;i<array.length;i+=2){
  const y=offsets.get(array[i])?.get(array[i+1])
  if(y!==undefined)array[i+1]=y
 }
 return mesh
}

// Seconds for a fitted basin to take over from the shell under the eased policy.
const FIT_EASE=1.2
function fitEase(elapsed,duration){
 const t=Math.max(0,Math.min(1,elapsed/duration))
 return t*t*t*(10+t*(6*t-15))
}
// Substitute only closed, single-bed basins. Keep all other V6 contours.
export function pixelBasins(surface,domain,soil,cache,triangulate,shallow){
 const puddles=shallow?.strips,excluded=puddles?.length?shallow.owned:null
 if(!soil.outline||!domain.fluid.particles.length)return surface
 const spans=poolSpans(surface,domain,soil)

 const bed=rasterBed(domain,soil,cache),fits=[],optical=[]
 const {width:w,height:h,field,detail,calm}=surface
 const {left,top,fluid:f}=domain,step=f.cell/detail
 // A dig anywhere used to drop every fit and restart its blend from the
 // particle shell. The eased policy keeps basins whose own bed is intact.
 const eased=f.restPolicy==='refined-rest'
 const now=f.time,tracks=(cache.tracks??[]).filter(q=>{
  if(q.version===domain.terrainVersion)return true
  if(!eased||!q.fit||q.fit.bedKey!==bedKey(bed,domain,q.fit.l,q.fit.r,q.fit.level))return false
  q.version=domain.terrainVersion
  return true
 })
 // Bridge a short break in the reconstructed waterline at contact.
 // Edits, sustained flow and larger volume changes invalidate the hold.
 for(const track of tracks){
  const q=track.fit
  if(!q?.locked&&!(eased&&(q?.primed||q?.stream)))continue
  const overlaps=s=>s.x[0]<q.x[1]&&s.x[1]>q.x[0]&&Math.abs(s.level-q.level)<f.cell*(q.receiver?2.3:1)
  const visible=spans.some(s=>overlaps(s)&&s.x[1]-s.x[0]>.75*(q.x[1]-q.x[0]))
  // Move the scan window up with a filling pool, without moving the
  // physical boundary or adding any predicted water to the ledger.
  const source=q.locked&&q.level>q.source.level-f.cell*.22?
   {x:q.x,level:Math.min(q.level+f.cell*.38,q.lip??Infinity),bedAt:q.bedAt}:q.source
  const candidate=fitBasin(domain,bed,source,q.locked?1:fitEase(now-track.start,FIT_EASE),q,excluded)
  if(!visible&&now-track.seen>.4&&!candidate?.receiver)continue
  // A local draw can briefly split the calm mask before the first
  // impact. Bridge just that sample if the missing water was metered.
  const draw=eased&&!visible&&q.primed&&candidate&&candidate.removed>q.removed&&
   candidate.fast<=candidate.count*LOCAL_SHARE&&now-q.time<BURST_SECONDS&&
   q.count-candidate.count===Math.round((candidate.removed-q.removed)/f.unit)
  if(!candidate?.small&&!draw)continue
  for(let i=spans.length-1;i>=0;i--)if(overlaps(spans[i]))spans.splice(i,1)
  spans.push({...source,held:candidate,seen:visible||candidate.receiver?now:track.seen})
 }
 cache.tracks=[]
 const remaining=spans.length?field.slice():null
 for(const span of spans){
  const old=tracks.find(t=>t.version===domain.terrainVersion&&
    t.x[0]<span.x[1]&&t.x[1]>span.x[0]&&Math.abs(t.level-span.level)<f.cell)
  const start=old?.start??now
  const track={x:span.x,level:span.level,start,version:domain.terrainVersion,seen:span.seen??now}
  cache.tracks.push(track)
  const settled=(f.remoteRest??f.rest.stats).all
  // The shell cannot hold the thin wedges at the banks, so it stands a
  // little above the fitted level. A slower hand-over reads as settling.
  const duration=eased?FIT_EASE:.62
  const t=settled&&!old?1:Math.min(1,Math.max(0,(now-start)/duration))
  if(t===1)track.start=Math.min(start,now-duration)
  const fit=span.held??fitBasin(domain,bed,span,fitEase(t,1),old?.fit,excluded)
  if(!fit||fits.some(q=>q.r>fit.l&&q.l<fit.r&&Math.abs(q.level-fit.level)<f.cell)){
   optical.push(span);continue
  }
  fit.locked=t===1&&fit.count>=8&&(fit.fast<=3||fit.small)
  fit.base=fit.small&&fit.shown!==fit.area?(old?.fit?.base??fit.count):fit.count
  track.fit=fit
  fits.push(fit);optical.push(fit)
  for(let i=Math.max(0,Math.floor((fit.l-left)/step));i<=Math.min(w-1,Math.ceil((fit.r-left)/step));i++){
   const x=left+i*step,bottom=fit.bedAt(x)
   for(let j=Math.max(0,Math.floor((top-span.level)/step)-2);j<h&&top-j*step>=bottom-step;j++){
    const k=j*w+i,y=top-j*step
    // Keep an incoming column down to the contact plane, while clearing
    // the noisy particle skin elsewhere.
    const radial=fit.stream?Math.abs(x-fit.column)/f.cell:Infinity
    const contact=Math.min(1.5-radial,1+(y-fit.level)/step)
    const fade=Math.min(1,Math.max(0,contact))
    remaining[k]=(remaining[k]+1)*fade*fade*(3-2*fade)-1
    field[k]=x<fit.x[0]||x>fit.x[1]?-1:Math.min(fit.level-y,y-bottom)/step
   }
  }
 }
 const mesh=movingBed(fits.length?triangulate(remaining,w,h,detail):surface,domain,bed)
 if(!fits.length&&!puddles?.length)return mesh
 const front=Array.from(mesh.front),edges=Array.from(mesh.edges)
 if(puddles?.length)appendPuddles(puddles,front,edges)
 for(const {level,points} of fits){
  const y=(top-level)/f.cell
  for(let i=1;i<points.length;i++){
   const a=(points[i-1][0]-left)/f.cell,b=(points[i][0]-left)/f.cell
   const u=(top-points[i-1][1])/f.cell,v=(top-points[i][1])/f.cell
   front.push(a,y,b,y,b,v,a,y,b,v,a,u)
   edges.push(a,y,b,y,b,v,a,u)
  }
 }
 return {...surface,calm,puddleStart:mesh.edges.length,front:new Float32Array(front),edges:new Float32Array(edges),optical,fits}
}
// Read upward crossings in the reconstructed V6 field. Keep each scan
// line independent so a cave and a lake can occupy the same X interval.
export function poolSpans(surface,domain,soil){
 if(surface.optical)return surface.optical
 const {width:w,height:h,detail,field}=surface
 const step=domain.fluid.cell/detail,tolerance=.45*step
 const result=[]
 let previous=[]
 for(let i=0;i<w;i++){
  const x=domain.left+i*step,current=[]
  for(let j=1,k=w+i;j<h-1;j++,k+=w){
   if(field[k]<0||field[k-w]>=0||(surface.calm&&!surface.calm[k]))continue
   const y=domain.top-step*(j-field[k]/(field[k]-field[k-w]))
   if(soil.isGround(x,y+step*.6)||soil.isGround(x,y))continue
   let end=k+w
   while(end<field.length&&field[end]>=0)end+=w
   const bottom=domain.top-step*((end-i)/w-1)
   let run=previous.find(r=>!current.includes(r)&&Math.abs(y-r.first)<tolerance)
   if(!run){run={first:y,x0:x,levels:[],beds:[]};result.push(run)}
   run.levels.push(y);run.beds.push(bottom);current.push(run)
  }
  previous=current
 }
 return result.filter(r=>r.levels.length>=6).map(r=>{
  const n=r.levels.length,level=r.levels.reduce((a,b)=>a+b)/n
  // Refine sub-grid contact without extending over open air.
  function bank(x,dir){
   let a=x,b=x+dir*step
   if(!soil.isGround(b,level))return a
   for(let i=0;i<8;i++){
    const mid=(a+b)/2
    if(soil.isGround(mid,level))b=mid
    else a=mid
   }
   return a
  }
  return {x:[bank(r.x0,-1),bank(r.x0+step*(n-1),1)],level,bedAt(x){
   return r.beds[Math.max(0,Math.min(n-1,Math.round((x-r.x0)/step)))]
  }}
 }).sort((a,b)=>(b.x[1]-b.x[0])-(a.x[1]-a.x[0]))
}

