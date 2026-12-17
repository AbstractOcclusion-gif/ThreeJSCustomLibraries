// The oriented terrain outline has rock on its right. Follow only
// left-to-right floor segments. A ceiling or the open world edge cannot
// close a pool. Coalesce horizontal crest segments into one sill.
export function spillEdges(segments,cell){
 const nodes=new Map(),edges=[]
 const key=(x,y)=>Math.round(x/cell*1e6)+','+Math.round(y/cell*1e6)
 const epsilon=cell*1e-6
 for(const [x,y,a,b] of segments){
  if(a<=x+epsilon)continue
  const id=key(x,y)
  nodes.set(id,nodes.has(id)?null:{x,y,a,b})
 }
 for(const [x,y,a,b] of segments){
  if(a<=x+epsilon||b<=y+epsilon)continue
  let next=nodes.get(key(a,b))
  while(next&&Math.abs(next.b-b)<=epsilon)next=nodes.get(key(next.a,next.b))
  if(next&&next.b<b-epsilon)edges.push({left:a,right:next.x,y:b})
 }
 return edges
}

// Fit a slightly underestimated particle shell from above, staying on
// the same pair of banks. Never search across the first local spill.
const SEARCH_CELLS=.2, MAX_BANK_CELLS=2, CLEARANCE_CELLS=.09
export function fitWindow(banks,edges,span,cell){
 const reach=cell*SEARCH_CELLS,near=cell*MAX_BANK_CELLS
 const base=span.level,epsilon=cell*1e-5
 let lip=Infinity
 for(const edge of edges){
  if(edge.y>=lip||edge.y-base>reach||base-edge.y>cell*.75)continue
  const left=Math.abs(edge.right-span.x[0])<=near
  const right=Math.abs(edge.left-span.x[1])<=near
  if(!left&&!right)continue
  // Probe below the crest to resolve a level tangent against its own bank.
  const [a,b]=banks(edge.y-epsilon)
  if((left&&Math.abs(a-edge.right)<near)||(right&&Math.abs(b-edge.left)<near))lip=edge.y
 }
 const high=Math.min(base+reach,lip-epsilon)
 const [a,b]=banks(high),[l,r]=banks(Math.min(base,high))
 if(!Number.isFinite(b-a)||a>l+epsilon||b<r-epsilon||l-a>near||b-r>near){
  return {l,r,high:Math.min(base,high),lip}
 }
 return {l:a,r:b,high,lip}
}

export function visibleHead(head,lip,cell,width,unit){
 // Allow one outline sample of freeboard, bounded on
 // narrow pools. Fluid above capacity still has to flow over the lip.
 return Math.min(head,lip-Math.min(CLEARANCE_CELLS*cell,Math.max(unit/width,cell/16)))
}
