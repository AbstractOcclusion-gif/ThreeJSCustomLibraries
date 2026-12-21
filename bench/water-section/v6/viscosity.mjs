// Equal particle masses. Symmetric pair impulses conserve linear momentum.
// A bounded local velocity diffusion approximation for the research bench.
export function diffuse(domain,nu){
 if(!nu)return
 const f=domain.fluid,index=domain.particleIndex
 const strength=Math.min(.25,nu*f.dt/(f.cell*f.cell))
 for(const p of f.particles)index.visit(p.x,p.y,1,(q,d)=>{
  if(q.x<p.x||q.x===p.x&&q.y<=p.y)return
  const w=strength*(1-d),x=w*(p.vx-q.vx),y=w*(p.vy-q.vy)
  p.vx-=x;p.vy-=y;q.vx+=x;q.vy+=y
 })
}
