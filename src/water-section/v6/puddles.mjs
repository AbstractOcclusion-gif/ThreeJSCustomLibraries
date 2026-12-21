// A film thinner than a density sample may have no zero crossing at all.
// Collect only isolated, slow particles in contact with the same flat bed.
// Distances here are in solver cells, speed is in metres per second.
const CONTACT=.6, MAX_GAP=.7, SLIDE_SPEED=1, FALL_LIMIT=.55, NEIGHBOUR=2.04
const MARGIN=.9, TAPER=.5, MAX_DEPTH=.6, REST_CELL=1, MASK_ERROR=.5
export function flatPuddles(domain,bed,cache){
 const f=domain.fluid,{cell}=f,{columns,dx}=bed
 const state=cache.shallow??={seen:new Set(),group:[],owned:new Set(),strips:[]}
 const {seen,group,owned,strips}=state
 seen.clear();owned.clear();strips.length=0
 const scale=cell/dx,epsilon=cell*1e-5
 let floor,lo,hi,valid
 // Projection in a narrow, closed bottom row can balance gravity
 // anywhere in that cell. Only stationary particles may use its full
 // height. Keep the same limit if another pool wakes the worker.
 function reach(p){
  return f.time>0&&p.vx===0&&p.vy===0?REST_CELL:CONTACT
 }
 // The cell-centre solid mask rounds the scanned bed by half a cell.
 function clearance(p){
  return (reach(p)===REST_CELL?REST_CELL+MASK_ERROR:MAX_GAP)*cell+epsilon
 }
 function supported(p){
  if(Math.abs(p.vx)*cell>=SLIDE_SPEED||Math.abs(p.vy)*cell>=FALL_LIMIT)return false
  if(f.blocked(p.x,p.y+reach(p)))return true
  // Allow the top row of a two-deep film to ride on a lower sample.
  // A lone falling particle must still meet the original contact limit.
  if(!f.blocked(p.x,p.y+MAX_GAP))return false
  let stacked=false
  domain.particleIndex.visit(p.x,p.y,MAX_GAP,q=>{
   if(q.y>p.y+CONTACT/2&&Math.abs(q.x-p.x)<CONTACT/2&&f.blocked(q.x,q.y+CONTACT/2))stacked=true
  })
  return stacked
 }
 function neighbour(p){
  if(seen.has(p))return
  if(!supported(p)){valid=false;return}
  seen.add(p);group.push(p)
  lo=Math.min(lo,p.x);hi=Math.max(hi,p.x)
 }
 // Check the whole interval at the existing 16 samples per cell. A
 // missing floor, step or low roof ends the patch, even inside a cave.
 function raised(i){
  const column=columns[i]
  if(column)for(const y of column)if(y>floor+epsilon&&y<floor+(REST_CELL+MASK_ERROR)*cell)return true
  return false
 }
 function open(i){
  const column=columns[i]
  if(!column)return false
  let found=false
  for(const y of column){
   if(Math.abs(y-floor)<=epsilon)found=true
   else if(y>floor&&y<floor+(REST_CELL+MASK_ERROR)*cell)return false
  }
  return found
 }
 for(const seed of f.particles){
  if(seen.has(seed)||!supported(seed))continue
  group.length=0;valid=true;lo=hi=seed.x
  neighbour(seed)
  for(const p of group)domain.particleIndex.visit(p.x,p.y,NEIGHBOUR,neighbour)
  if(!valid)continue
  let low=Infinity,high=-Infinity
  for(const p of group){
   const y=domain.top-p.y*cell
   low=Math.min(low,y);high=Math.max(high,y-clearance(p))
  }
  floor=columns[Math.round((lo+hi)*scale/2)]?.find(v=>v<=low)
  if(floor===undefined||floor<high)continue
  let a=Math.round(lo*scale),b=Math.round(hi*scale)
  // In a narrow depression the end particles may rest on the banks.
  // Clip inward only over raised rock, never across a gap in the bed.
  while(a<b&&raised(a))a++
  while(b>a&&raised(b))b--
  if(a-lo*scale>MARGIN*scale||hi*scale-b>MARGIN*scale)continue
  for(let i=a;i<=b;i++)if(!open(i)){valid=false;break}
  if(!valid)continue
  while(a>Math.ceil((lo-MARGIN)*scale)&&open(a-1))a--
  while(b<Math.floor((hi+MARGIN)*scale)&&open(b+1))b++
  // Shorten the shoulders before giving up on a narrow flat shelf.
  // Never inflate a thin patch into a deep, free-standing column.
  const area=group.length*f.unit/f.thickness
  if(b-a<2)continue
  const bounded=raised(a-1)&&raised(b+1)
  const maxDepth=Math.min((bounded?REST_CELL:MAX_DEPTH)*cell,(b-a)*dx*.5)
  const taper=Math.min(Math.round(scale*TAPER),Math.floor((b-a)/2),
   Math.floor(b-a-area/(dx*maxDepth)))
  if(taper<1)continue
  // Each smoothstep shoulder integrates to half its width, including
  // after discretisation. Conserve area using the clipped footprint.
  const depth=area/((b-a-taper)*dx)
  for(const p of group)owned.add(p)
  strips.push({a,b,taper,scale,bottom:(domain.top-floor)/cell,depth:depth/cell})
 }
 return state
}

// Same wound front triangles and extruded edge pairs as the larger fits.
// The two tips have zero thickness, so each needs just one triangle.
export function appendPuddles(strips,front,edges){
 for(const {a,b,taper,scale,bottom,depth} of strips){
  let x=a/scale,y=bottom
  for(let i=a+1;i<=b;i++){
   const t=Math.min(1,(i-a)/taper,(b-i)/taper)
   const u=i/scale,v=bottom-depth*t*t*(3-2*t)
   if(i<b)front.push(x,y,u,v,u,bottom)
   if(i>a+1)front.push(x,y,u,bottom,x,bottom)
   edges.push(x,y,u,v,u,bottom,x,bottom)
   x=u;y=v
  }
 }
}
