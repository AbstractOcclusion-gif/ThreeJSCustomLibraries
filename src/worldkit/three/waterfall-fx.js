import * as THREE from 'three'

// All lengths below are in cells, speeds in m/s. One unlit particle batch
// at the front of the slab. No render target, material capture or FX writes.
const MAX_MARKS=512, MIN_DESCENT=.75, MAX_GAP=4.5, MAX_SIDE=.85
const TRAIL_SECONDS=.155, PROBE=.25, FRONT_BIAS=.003, MIST_LIMIT=12
const TRACE_LIFE=.38, TRACE_STEP=1/30, TRACE_COUNT=240, TRACE_PER_STEP=20
const SPARSE_LIFE=.64, POOL_LIFE=.52, NEAR_RADIUS=3
const saturate=x=>Math.min(1,Math.max(0,x))

export function waterfallFX(scene,fluid,view,front){
 const {domain,effects}=fluid,{fluid:f,left,top}=domain
 const cell=f.cell,geometry=new THREE.BufferGeometry()
 const position=new THREE.BufferAttribute(new Float32Array(MAX_MARKS*18),3)
 const ink=new THREE.BufferAttribute(new Float32Array(MAX_MARKS*24),4)
 geometry.setAttribute('position',position);geometry.setAttribute('ink',ink)
 const material=new THREE.ShaderMaterial({
  transparent:true,depthWrite:false,side:THREE.DoubleSide,
  vertexShader:`attribute vec4 ink;
   varying vec4 mark;
   void main(){
    mark=ink;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
  fragmentShader:`varying vec4 mark;
   void main(){
    float t=mark.y;
    float width=mix(.35,1.,smoothstep(0.,.78,t));
    float u=mark.x/width;
    float edge=max(0.,1.-u*u);
    float fade=smoothstep(0.,.55,t)*(1.-smoothstep(.76,1.,t));
    float core=1.-smoothstep(.0,.32,abs(u+.16));
    float white=clamp(mark.w+.32*core+.13*t,0.,1.);
    // Values above one select a soft oval in the same batch.
    if(mark.w>1.){
     vec2 p=vec2(mark.x,2.*t-1.);
     edge=1.-smoothstep(.04,1.,dot(p,p));
     fade=1.;
     white=mark.w-1.;
    }
    vec3 tint=mix(vec3(.055,.38,.43),vec3(.84,1.,.98),white);
    gl_FragColor=vec4(tint,edge*fade*mark.z);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 })
 material.forceSinglePass=true
 const mesh=new THREE.Mesh(geometry,material)
 mesh.name='Waterfall particles'
 mesh.renderOrder=5;mesh.frustumCulled=false;mesh.visible=false
 geometry.setDrawRange(0,0);scene.add(mesh)
 let used=0,stamp,terrain,priorGain
 function vertex(x,y,z,u,t,alpha,white){
  position.setXYZ(used,left+x*cell,top-y*cell,z)
  ink.setXYZW(used++,u,t,alpha,white)
 }
 // Reject any piece that straddles the signed bed. Shorten tails before
 // giving up, so the first flecks can still leave a convex lip.
 function streak(x,y,dx,dy,width,alpha,white,z){
  if(used>=MAX_MARKS*6||alpha<.012)return
  const length=Math.hypot(dx,dy)
  if(length<.025)return
  const nx=-dy/length*width,ny=dx/length*width
  const steps=Math.ceil(length/PROBE)
  let t=1
  for(let i=0;i<=steps;i++){
   const a=x-dx*i/steps,b=y-dy*i/steps
   if(f.blocked(a,b)||f.blocked(a+nx,b+ny)||f.blocked(a-nx,b-ny)){
    if(i<2)return
    t=(i-1)/steps;break
   }
  }
  const a=x-t*dx,b=y-t*dy
  vertex(a-nx,b-ny,z,-1,0,alpha,white);vertex(a+nx,b+ny,z,1,0,alpha,white)
  vertex(x+nx,y+ny,z,1,1,alpha,white);vertex(a-nx,b-ny,z,-1,0,alpha,white)
  vertex(x+nx,y+ny,z,1,1,alpha,white);vertex(x-nx,y-ny,z,-1,1,alpha,white)
 }
 function wet(x,y){
  const s=view.surface
  if(x<0||y<0||x>=f.nx||y>=f.ny)return false
  return s.field[Math.round(y*s.detail)*s.width+Math.round(x*s.detail)]>=0
 }
 function air(x,y){return !f.blocked(x,y)&&!wet(x,y)}
 let drop,ux,uy,reach,upstream,near
 function preceding(q,d2){
  if(d2<NEAR_RADIUS*NEAR_RADIUS&&q.vy*cell>=MIN_DESCENT)near++
  if(q.y>=drop.y||q.vy*cell<MIN_DESCENT||d2>=reach)return
  const dx=drop.x-q.x,dy=drop.y-q.y
  if(dx*ux+dy*uy<.85*Math.sqrt(d2)||Math.abs(dx*uy-dy*ux)>MAX_SIDE)return
  if(q.vx*dx+q.vy*dy<.8*Math.sqrt(d2*(q.vx*q.vx+q.vy*q.vy)))return
  reach=d2;upstream=q
 }
 // Thin jets arrive in discrete packets. Retain a short path of exposed
 // samples, one per cell per interval. A fading set of staggered strokes
 // follows that path between packets. Old points never seed new points.
 const contacts=[]
 const traces=Array.from({length:TRACE_COUNT},()=>({})),seen=new Set()
 let cursor=0,lastTrace=-Infinity,record=false
 function resetTraces(){
  for(const q of traces)q.at=undefined
  contacts.length=0;lastTrace=-Infinity;cursor=0
 }
 function remember(p){
  if(!record||seen.size>=TRACE_PER_STEP)return
  const k=Math.floor(p.x)+f.nx*Math.floor(p.y)
  if(seen.has(k))return
  seen.add(k)
  const q=traces[cursor]
  cursor=(cursor+1)%TRACE_COUNT
  q.x=p.x;q.y=p.y;q.vx=p.vx;q.vy=p.vy;q.at=f.time
  // Count descending neighbours in the existing query, including p.
  // Only extend the path where individual packets are far apart.
  q.thin=saturate((6-near)/3)
 }
 function strands(gain){
  for(const q of traces){
   if(q.at===undefined)continue
   const age=f.time-q.at
   const life=TRACE_LIFE+(SPARSE_LIFE-TRACE_LIFE)*q.thin
   if(age>life||age<=0)continue
   const phase=age/life
   const dt=TRACE_STEP*(.2+.65*phase)
   const x=q.x+dt*q.vx,y=q.y+dt*q.vy
   if(f.blocked(x,y)||(!air(x-1,y)&&!air(x+1,y)))continue
   const opacity=gain*(1-phase*phase*(1-q.thin*(1-phase)))*saturate(q.vy*cell/3)
   const bend=Math.sin(q.at*28+q.x*3)
   const len=TRACE_STEP*(3.1+q.thin)
   streak(x,y,q.vx*len,q.vy*len,.24,opacity*.40,.02,front+FRONT_BIAS)
   streak(x+.14*bend,y,q.vx*len*.72,q.vy*len*.72,.074,opacity*.48,.6,front+FRONT_BIAS)
   if(used>=MAX_MARKS*6)break
  }
 }
 // Find the receiving waterline beside a fast jet. A fitted pool has
 // an exact plane. Else require open air over slower water on one side.
 function poolEdge(x,y){
  const wx=left+x*cell
  const fits=view.surface.fits
  if(fits)for(const fit of fits){
   const h=(top-fit.level)/cell
   if(wx>=fit.x[0]&&wx<=fit.x[1]&&Math.abs(h-y)<.6)return h
  }
  // A single wet neighbour may just be the edge of a sloping sheet.
  for(let sign=-1;sign<=1;sign+=2)
   if(bank(x+sign,y)&&bank(x+2*sign,y))return y
 }
 function bank(x,y){
  const k=effects.index(x,y)
  return k>=0&&Math.abs(effects.vy[k])*cell<=.95&&wet(x,y)&&wet(x,y+.5)&&
   !f.blocked(x,y+.5)&&air(x,y-.8)
 }
 function stream(p,gain){
  const down=p.vy*cell
  if(down<MIN_DESCENT)return
  const {x,y,vx,vy}=p,speed=Math.hypot(vx,vy)
  ux=vx/speed;uy=vy/speed
  const open=air(x+uy,y-ux)||air(x-uy,y+ux)
  // Reject submerged currents and the enclosed part of a pressure jet.
  if(!open&&!air(x,y-1))return
  drop=p;upstream=null;reach=MAX_GAP*MAX_GAP;near=0
  domain.particleIndex.visit(x,y,MAX_GAP,preceding)
  if(open&&vy>Math.abs(vx)&&down>1.1)remember(p)
  const gap=Math.sqrt(reach)
  const sparse=saturate((gap-.5)/1.3)
  const energy=saturate((down-MIN_DESCENT)/2.8)
  const strength=gain*saturate((down-MIN_DESCENT)/.65)
  const phase=3.7*x+1.6*y-f.time*12
  const side=Math.sin(phase),wave=Math.cos(phase*.73+2*x)
  const z=front+FRONT_BIAS
  // Restrict longer streaks to measured pairs. Isolated packets get
  // a short velocity tail and keep their original P2 bead.
  const length=upstream?Math.min(speed*TRAIL_SECONDS,gap*1.35+.32):Math.min(1.35,speed*.06)
  const dx=upstream?(x-upstream.x)*length/gap:ux*length
  const dy=upstream?(y-upstream.y)*length/gap:uy*length
  const width=.12+.21*sparse
  streak(x,y,dx,dy,width,strength*(.22+.42*sparse),.12+.18*energy,z)
  const drift=.16*side
  streak(x+uy*drift,y-ux*drift,dx*.81,dy*.81,.065+.035*energy,
   strength*(.36+.14*wave),.53+.16*side,z+.001)
  if(energy>.25){
   const offset=.28*wave
   streak(x+uy*offset,y-ux*offset,ux*.38,uy*.38,.065,
    strength*energy*.65,.82,front-.22*(1+side))
  }
  // Keep the landing spray at the first receiving interface. Test
  // both banks of the stream so an open fall beside a wall can land.
  if(energy<.35||uy<.6)return
  const travel=Math.min(2.5,speed*.08)
  for(let d=PROBE;d<=travel;d+=PROBE){
   const a=x+ux*d,b=y+uy*d,k=effects.index(a,b)
   if(k<0)return
   const rock=f.blocked(a,b)
   if(!rock&&(!wet(a,b)||!wet(a,b+.75)))continue
   const level=rock?b:poolEdge(a,b)
   if(level===undefined)continue
   if(!air(a-.8,b-.65)&&!air(a+.8,b-.65))return
   if(d>.6)streak(a-ux*PROBE,b-uy*PROBE,ux*d,uy*d,.17,strength*.5,.35,z)
   let hit=contacts.find(q=>q.rock===rock&&Math.abs(a-q.x)<1.4&&Math.abs(level-q.y)<1)
   if(!hit){
    if(contacts.length>=MIST_LIMIT)return
    hit={x:a,y:level,rock,life:rock?TRACE_LIFE:POOL_LIFE}
    contacts.push(hit)
   }
   if(hit.at===f.time)return
   hit.at=f.time;hit.energy=energy
   hit.x+=(a-hit.x)*.25;hit.y=level
   return
  }
 }
 function foam(q,weight,z){
  // Small scallops spread out along the interface. Retire each fleck
  // where the pool drops away, the bank rises or the jet covers it.
  for(let j=0;j<12;j++){
   const t=(f.time*1.85+j*.381966)%1,sign=j%2?1:-1
   const x=q.x+sign*(.09+t*(1+.2*(j%3))),y=q.y-.04
   if(!wet(x,y+.35)||!air(x,y-.35))continue
   const radius=.20+.16*(1-t)
   streak(x+radius,y,2*radius,0,.09+.09*(1-t),weight*.76*(1-t*t),1.96,z)
   if(j>=6)continue
   const h=.25+.7*t*q.energy
   if(air(x,y-h))streak(x+.56,y-h,.56*2,0,.32+.43*t,
    weight*.18*4*t*(1-t),1.8,z)
  }
 }
 function mist(gain){
  for(const q of contacts){
   const age=(f.time-q.at)/q.life
   const fade=1-(q.rock?age:age*age)
   const weight=fade*q.energy*gain,z=front+FRONT_BIAS
   if(q.rock?!f.blocked(q.x,q.y+.5):!wet(q.x,q.y+.5))continue
   if(!q.rock)foam(q,weight,z)
   for(let j=0;j<8;j++){
    const t=(f.time*3+j*.381966)%1,sign=j%2?1:-1
    const dx=sign*(.32+t*(.65+.14*(j%3))),dy=.14+1.9*t*(1-t)*q.energy
    const a=q.x+dx,b=q.y-dy
    if(!air(a,b))continue
    if(j<4)streak(a,b,dx*.7,-dy,.32,weight*.38,.7,z)
    else streak(a,b,sign*.08,.42*(t-.5),.055,weight*.84,.84,z)
   }
  }
 }
 function update(gain=1){
  const asleep=(f.remoteRest??f.rest.stats).all
  if(!gain||asleep||!view.surface||!f.particles.length){
   if(stamp!==undefined)resetTraces()
   mesh.visible=false;geometry.setDrawRange(0,0);stamp=undefined
   return
  }
  if(stamp===f.time&&terrain===domain.terrainVersion&&priorGain===gain)return
  if(terrain!==domain.terrainVersion||f.time<stamp)resetTraces()
  record=f.time-lastTrace>=TRACE_STEP-1e-6
  if(record){seen.clear();lastTrace=f.time}
  stamp=f.time;terrain=domain.terrainVersion;priorGain=gain
  used=0
  for(let i=contacts.length-1;i>=0;i--)if(f.time-contacts[i].at>contacts[i].life)contacts.splice(i,1)
  for(const p of f.particles){
   if(used>=MAX_MARKS*6)break
   stream(p,gain)
  }
  // The worker already transports ballistic spray. Use its actual
  // trajectories and depth instead of spawning a second simulation.
  if(used||contacts.length)for(const p of effects.spray){
   if(used>=MAX_MARKS*6)break
   if(!air(p.x,p.y))continue
   const dt=Math.min(.034,.65/Math.max(1,Math.hypot(p.vx,p.vy)))
   streak(p.x,p.y,p.vx*dt,p.vy*dt,.074,gain*.67*saturate(p.life*7),.76,p.z)
  }
  mist(gain)
  strands(gain)
  mesh.visible=used>0;geometry.setDrawRange(0,used)
  if(used)for(const attr of [position,ink]){
   attr.clearUpdateRanges();attr.addUpdateRange(0,used*attr.itemSize);attr.needsUpdate=true
  }
 }
 return {mesh,update,dispose(){mesh.removeFromParent();geometry.dispose();material.dispose()}}
}
