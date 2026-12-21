import {waterfallFX} from './waterfall-fx.js'
import {poolDisplacement} from './pool-displacement.js'
import {surfaceImpacts} from './surface-impacts.js'
import {createSectionView} from './section-view.js'

import {poolSpans} from '../../water-section/v6/pixel-basin.mjs'
export {poolSpans}
const SWIM_REACH_CELLS=1.4, JET_INTERVAL=.42, JET_GAIN=.40
const ENTER_SECONDS=.72, EXIT_SECONDS=.24, CONFIRM_SECONDS=.16
const blendCurve=t=>t*t*t*(10+t*(6*t-15))
function samePool(a,b,cell){
 return Math.abs(a.level-b.level)<cell&&Math.abs(a.x[0]-b.x[0])<2*cell&&Math.abs(a.x[1]-b.x[1])<2*cell
}
// One independent optical capture per level. Limit the number of captures
// on mobile. All remaining spans keep their existing V6 material.
export function restingPools({renderer,scene,camera,sky,z,fluid,view}){
 const {domain,soil}=fluid,f=domain.fluid,cell=f.cell/2
 const falls=waterfallFX(scene,fluid,view,z[1])
 const state={waterfall:1,enabled:true,xz:true,blend:0,count:0,failed:false}
 const layers=[],impacts=surfaceImpacts(scene,fluid,view,z)
 let lastContactSurface,xz=state.xz
 let version=-1,elapsed=0,previous=[]
 function clear(){
  view.coveredTops.fill(0)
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
   if(b&&(!layer.basin.points||b.points)){layer.basin.level=b.level;layer.misses=0;continue}
   if(++layer.misses<3||layer.blend>0)continue
   layer.section.dispose();layers.splice(i,1)
  }
  for(const candidate of next){
   const basin={...candidate}
   if(layers.length>=3||layers.some(l=>Math.abs(l.basin.level-basin.level)<cell*2&&
      l.basin.x[0]<basin.x[1]&&l.basin.x[1]>basin.x[0])||
      !previous.some(b=>matches(b,basin)))continue
   const section=createSectionView({renderer,scene,camera,sky,basins:[basin],z,cell,...(xz?{frontReach:0,closedRipples:true}:{}),rippleMode:'enhanced',causticSegmentsMax:96})
   const mesh=section.water.surface

   // Use only the original ribbon. The V6 cut already includes the cave
   // bed, vertical faces and any occluded pockets beneath this surface.
   const columns=Math.max(1,Math.ceil((basin.x[1]-basin.x[0])/cell))
   const rows=Math.max(1,Math.ceil((z[1]-z[0])/cell))
   const count=(columns+1)*(rows+1),pos=mesh.geometry.attributes.position
   const weights=Float32Array.from({length:count},(_,i)=>(pos.getX(i)-basin.x[0])/(basin.x[1]-basin.x[0]))
   const wave=xz?poolDisplacement(section,basin,z,columns,rows):null
   layers.push({section,basin,mesh,weights,wave,blend:0,misses:0})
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
  falls.update(state.waterfall)
  if(xz!==state.xz){clear();impacts.clear();xz=state.xz}
  view.coveredTops.fill(0)
  if(version!==domain.terrainVersion){
   // A distant brush stroke can retain a validated refined-rest fit.
   // Keep its wave phase, but remove any layer with an edited bed.
   previous=[];impacts.clear();version=domain.terrainVersion
   for(let i=layers.length-1;i>=0;i--){
    const {basin,section}=layers[i]
    if(xz&&f.restPolicy==='refined-rest'&&basin.points&&view.surface?.fits?.some(q=>
      q.bedKey===basin.bedKey&&q.x[0]===basin.x[0]&&q.x[1]===basin.x[1]&&q.level===basin.level))continue
    section.dispose();layers.splice(i,1)
   }
   state.count=layers.length
   if(!layers.length)state.blend=elapsed=0
  }
  if(view.surface!==lastContactSurface){
   lastContactSurface=view.surface
   // A lost fit at a sill can mean actual overflow. The usual three
   // missed captures would leave a level ribbon across the moving cut.
   for(let i=layers.length-1;i>=0;i--){
    const {basin,section}=layers[i]
    if(!Number.isFinite(basin.lip))continue
    if(view.surface?.fits?.some(q=>samePool(q,basin,cell)))continue
    section.dispose();layers.splice(i,1)
   }
   state.count=layers.length
   for(const q of view.surface?.fits??[]){
    if(!q.impact)continue
    const {x,speed}=q.impact
    tap(x,q.level,(z[0]+z[1])/2,Math.min(.6,.22+speed*.09),false,q.stream)
   }
  }
  if(!xz||state.failed||!state.enabled)impacts.update()
  if(state.failed)return
  if(!state.enabled){clear();return}
  try{
   elapsed+=dt
   if(elapsed>=CONFIRM_SECONDS){elapsed%=CONFIRM_SECONDS;reconcile()}
   state.blend=0
   let slot=0
   for(const layer of layers){
    const {section,mesh,basin,wave}=layer
    // Taper displacement to zero along all four seams.
    if(!xz)section.update(dt,0)
    const pos=mesh.geometry.attributes.position
    // Keep the original tessellation and ripple state. Refit the two
    // endpoints to the same scan as the front cap on each new snapshot.
    const live=view.surface.fits?.find(q=>samePool(q,basin,cell))
    // Preserve the section and its wave phase across a brief missed
    // reconstruction. An edited bed or overtopped lip was removed above.
    const supported=live||(!basin.points&&!layer.misses)
    const t=layer.blend=Math.max(0,Math.min(1,layer.blend+
     (supported?dt/ENTER_SECONDS:-dt/EXIT_SECONDS)))
    const blend=Math.min(1,blendCurve(t))
    state.blend=Math.max(state.blend,blend)
    if(live){
     basin.points=live.points
     const bankMoved=basin.x[0]!==live.x[0]||basin.x[1]!==live.x[1]
     basin.level=live.level;basin.x=live.x;basin.lip=live.lip
     if(xz){
      const changed=bankMoved||basin.bedKey!==live.bedKey
      basin.bedAt=live.bedAt;basin.bedKey=live.bedKey
      if(changed)section.reshape()
     }
    }
    if(xz)section.update(dt,0)
    let changed=false
    for(let i=0;i<layer.weights.length;i++){
     const x=basin.x[0]+layer.weights[i]*(basin.x[1]-basin.x[0])
     if(Math.abs(x-pos.getX(i))>1e-6){pos.setX(i,x);changed=true}
     if(xz)continue
     const y=impacts.height(basin,pos.getX(i),pos.getZ(i))
     if(Math.abs(y-pos.getY(i))>1e-6){pos.setY(i,y);changed=true}
    }
    if(changed)pos.needsUpdate=true
    if(wave){
     const gain=Math.max(0,Math.min(strength,.8))
     wave.update(dt,gain)
     if(live&&live.shellEnd>live.shellFirst){
      view.coveredTops[slot++]=live.shellFirst
      view.coveredTops[slot++]=live.shellEnd
      view.coveredTops[slot++]=blend
     }
    }
    // Keep the ribbon's depth bias inside the reserved clearance.
    const bias=Number.isFinite(basin.lip)?Math.min(.001,(basin.lip-basin.level)*.5):.001
    mesh.position.y=basin.level+bias
    mesh.material.uniforms.poolBlend.value=blend
   }
   if(xz)impacts.update()
  }catch(error){fail(error)}
 }
 function render(time,settings){
  if(!layers.length)return
  const visible=view.shell.visible,showFalls=falls.mesh.visible
  try{
   view.shell.visible=false;falls.mesh.visible=false
   for(const {mesh} of layers)mesh.visible=false
   for(const {section,mesh} of layers){
    if(!mesh.material.uniforms.poolBlend.value)continue
    mesh.visible=true
    section.render(time,{...settings,waveTime:time,waveHeight:0,
     rippleStrength:xz?0:Math.min(settings.rippleStrength??1,.65),
     refraction:Math.min(settings.refraction??.5,.09)})
    mesh.visible=false
   }
  }catch(error){fail(error)}
  finally{
   view.shell.visible=visible;falls.mesh.visible=showFalls
   for(const {mesh} of layers)mesh.visible=true
  }
 }
 function tap(x,y,depth,power,impact=true,jet=false){
  if(!state.enabled||!layers.length||version!==domain.terrainVersion)return false
  const hit=layers.find(({basin:b})=>x>=b.x[0]&&x<=b.x[1]&&Math.abs(y-b.level)<.32)
  if(!hit||hit.misses&&hit.blend===0)return false
  // Keep the first strike. Repeated packets feed an existing wave.
  if(jet){
   if(f.time-hit.lastJet<JET_INTERVAL)power*=JET_GAIN
   hit.lastJet=f.time
  }
  impacts.emit(x,y,depth,Math.min(1,power),impact,hit.basin,hit.wave)
  const d=Math.max(z[0]+cell,Math.min(z[1]-cell,depth)),force=Math.min(1,power)*.45
  if(hit.wave)hit.wave.splash(x,d,force)
  else hit.section.ripples.splash(x,d,force,.3)
  return true
 }
 function swim(x,y,depth,entering,speed=0,exiting=false){
  const impact=entering||exiting
  let power=Math.min(1,(impact?.62:.28)+speed*.13)
  if(f.restPolicy==='refined-rest'){
   // Fade the stroke as the swimmer submerges. Entry and exit still
   // reach full strength at the air contact. A consumed deep stroke
   // must not fall through to the physical splash on an entry event.
   const h=impacts.surfaceAt(x,y)
   if(h===undefined)return true
   const t=Math.max(0,Math.min(1,(h-y)/(SWIM_REACH_CELLS*f.cell)))
   power*=1-t*t*(3-2*t)
   if(power<=0)return true
  }
  if(tap(x,y,depth,power,impact))return true
  impacts.emit(x,y,depth,power,impact)
  return false
 }
 const api={state,update,render,tap,swim,dispose(){falls.dispose();impacts.dispose();clear();delete fluid.pools}}
 fluid.pools=api
 return api
}
