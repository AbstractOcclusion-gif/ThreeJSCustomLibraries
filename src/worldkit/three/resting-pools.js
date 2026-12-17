import {surfaceImpacts} from './surface-impacts.js'
import {createSectionView} from './section-view.js'

// Read upward crossings in the reconstructed V6 field. Keep each scan
// line independent so a cave and a lake can occupy the same X interval.
export function poolSpans(surface,domain,soil){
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

// One independent optical capture per level. Limit the number of captures
// on mobile. All remaining spans keep their existing V6 material.
export function restingPools({renderer,scene,camera,sky,z,fluid,view}){
 const {domain,soil}=fluid,f=domain.fluid,cell=f.cell/2
 const state={enabled:true,blend:0,count:0,failed:false}
 const layers=[],impacts=surfaceImpacts(scene,fluid,view,z)
 let version=-1,elapsed=0,previous=[]
 function clear(){
  for(const entry of layers)entry.section.dispose()
  layers.length=0;state.count=state.blend=elapsed=0;previous=[]
 }
 function fail(error){clear();state.failed=true;console.warn('WaterKit resting surface unavailable',error)}
 // Confirm stable position twice before allocating an optical capture.
 function reconcile(){
  const next=poolSpans(view.surface,domain,soil).slice(0,3)
  const matches=(a,b)=>Math.abs(a.level-b.level)<cell*.36&&
   Math.abs(a.x[0]-b.x[0])<cell*1.6&&Math.abs(a.x[1]-b.x[1])<cell*1.6
  for(let i=layers.length-1;i>=0;i--){
   const layer=layers[i],b=next.find(b=>matches(b,layer.basin))
   if(b){layer.basin.level=b.level;layer.misses=0;continue}
   if(++layer.misses<3)continue
   layer.section.dispose();layers.splice(i,1)
  }
  for(const basin of next){
   if(layers.length>=3||layers.some(l=>Math.abs(l.basin.level-basin.level)<cell*2&&
      l.basin.x[0]<basin.x[1]&&l.basin.x[1]>basin.x[0])||
      !previous.some(b=>matches(b,basin)))continue
   const section=createSectionView({renderer,scene,camera,sky,basins:[basin],z,cell,rippleMode:'enhanced',causticSegmentsMax:96})
   const mesh=section.water.surface
   layers.push({section,basin,mesh,blend:0,misses:0})
   // Use only the original ribbon. The V6 cut already includes the cave
   // bed, vertical faces and any occluded pockets beneath this surface.
   const columns=Math.max(1,Math.ceil((basin.x[1]-basin.x[0])/cell))
   const rows=Math.max(1,Math.ceil((z[1]-z[0])/cell))
   mesh.geometry.setDrawRange(0,columns*rows*6)
   mesh.renderOrder=4
   const mat=mesh.material
   mat.transparent=true;mat.depthWrite=false
   mat.uniforms.poolBlend={value:0}
   const end=mat.fragmentShader.lastIndexOf('}')
   mat.fragmentShader='uniform float poolBlend;\n'+mat.fragmentShader.slice(0,end)+'\n gl_FragColor.a *= poolBlend;\n}'
   mat.needsUpdate=true
  }
  previous=next;state.count=layers.length
 }
 function update(dt,strength=1){
  if(version!==domain.terrainVersion){
   clear();impacts.clear();version=domain.terrainVersion
  }
  impacts.update()
  if(state.failed)return
  if(!state.enabled){clear();return}
  try{
   elapsed+=dt
   if(elapsed>=.16){elapsed=0;reconcile()}
   state.blend=0
   for(const layer of layers){
    const {section,mesh,basin}=layer
    const t=layer.blend=Math.min(1,layer.blend+dt*2.5)
    state.blend=Math.max(state.blend,t)
    // Taper displacement to zero along all four seams.
    section.update(dt,0)
    const pos=mesh.geometry.attributes.position
    const columns=Math.max(1,Math.ceil((basin.x[1]-basin.x[0])/cell))
    const rows=Math.max(1,Math.ceil((z[1]-z[0])/cell))
    let changed=false
    for(let i=0;i<(columns+1)*(rows+1);i++){
     const y=impacts.height(basin,pos.getX(i),pos.getZ(i))
     if(Math.abs(y-pos.getY(i))>1e-6){pos.setY(i,y);changed=true}
    }
    if(changed)pos.needsUpdate=true
    mesh.position.y=basin.level+.001
    mesh.material.uniforms.poolBlend.value=t*t*(3-2*t)
   }
  }catch(error){fail(error)}
 }
 function render(time,settings){
  if(!layers.length)return
  const visible=view.shell.visible
  try{
   view.shell.visible=false
   for(const {mesh} of layers)mesh.visible=false
   for(const {section,mesh} of layers){
    mesh.visible=true
    section.render(time,{...settings,waveTime:time,waveHeight:0,
     rippleStrength:Math.min(settings.rippleStrength??1,.65),
     refraction:Math.min(settings.refraction??.5,.09)})
    mesh.visible=false
   }
  }catch(error){fail(error)}
  finally{
   view.shell.visible=visible
   for(const {mesh} of layers)mesh.visible=true
  }
 }
 function tap(x,y,depth,power,impact=true){
  if(!state.enabled||!layers.length||version!==domain.terrainVersion)return false
  const hit=layers.find(({basin:b})=>x>=b.x[0]&&x<=b.x[1]&&Math.abs(y-b.level)<.32)
  if(!hit)return false
  impacts.emit(x,y,depth,Math.min(1,power),impact,hit.basin)
  hit.section.ripples.splash(x,Math.max(z[0]+cell,Math.min(z[1]-cell,depth)),Math.min(1,power)*.45,.3)
  return true
 }
 function swim(x,y,depth,entering,speed=0,exiting=false){
  const impact=entering||exiting
  const power=Math.min(1,(impact?.62:.28)+speed*.13)
  if(tap(x,y,depth,power,impact))return true
  impacts.emit(x,y,depth,power,impact)
  return false
 }
 const api={state,update,render,tap,swim,dispose(){impacts.dispose();clear();delete fluid.pools}}
 fluid.pools=api
 return api
}
