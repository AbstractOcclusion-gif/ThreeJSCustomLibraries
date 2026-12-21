import {flowMarkers} from './flow-controls.js'
import {cavePlayer} from './cave-player.js'
import InlineSolver from './fluid-thread.js?worker&inline'
import {fluidClient} from './fluid-client.js'
import {creatorTemporal} from './temporal.js'

export function spawnCreatorWorker(){
 return new InlineSolver()
}

// The controller is attached to a single Creator instance. Non-fluid
// documents always take the normal direct render path.
export function waterPerformance(view,report,restart){
 const box=document.createElement('div')
 box.style.cssText='display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;margin:8px 0'
 box.innerHTML='<label><input type="checkbox" checked> Worker · resets scene</label><label><input type="checkbox" checked> Temporal + adaptive</label><label><input type="checkbox" checked> Hybrid pools</label><label><input type="checkbox" checked> Refined rest · resets scene</label><label><input type="checkbox" checked> XZ waves</label><small aria-live="off"></small>'
 document.getElementById('fluid-tools').append(box)
 const [thread,temporal,hybrid,refined,xz]=box.querySelectorAll('input'),meter=box.querySelector('small')
 let markers,player,client,fluid,frames=0,stamp=0,scale=1,pass
 const renderer=view.renderer
 const originalTransmission=renderer.transmissionResolutionScale
 const supported=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float')
 if(!supported){temporal.disabled=true;temporal.checked=false;temporal.parentElement.title='Floating point render targets unavailable'}
 hybrid.onchange=()=>{if(fluid?.pools)fluid.pools.state.enabled=hybrid.checked}
 xz.onchange=()=>{if(fluid?.pools)fluid.pools.state.xz=xz.checked}
 thread.onchange=refined.onchange=restart
 temporal.onchange=release
 function release(){pass?.dispose();pass=null;scale=1}
 function close(){
  markers?.dispose();markers=null
  player?.dispose();player=null
  client?.close();client=null;release()
  if(fluid)delete fluid.temporalRender
  if(originalTransmission!==undefined)renderer.transmissionResolutionScale=originalTransmission
  fluid=null
 }
 function render(scene,camera,dt){
  markers?.update(camera)
  player?.show(scene)
  if(temporal.checked&&!renderer.getRenderTarget()&&!renderer.xr.isPresenting){
   try{
    pass??=creatorTemporal(renderer)
    scale=pass.render(scene,camera,fluid.domain,dt)
    return
   }catch(error){
    console.warn(error);release();temporal.checked=false
    report('Temporal rendering unavailable. Using direct rendering.')
   }
  }
  renderer.render(scene,camera)
 }
 function attach(runtime,doc){
  close()
  fluid=runtime.experimentalFluid
  if(!fluid)return
  if(originalTransmission!==undefined)renderer.transmissionResolutionScale=Math.min(.5,originalTransmission)
  frames=0;stamp=performance.now();meter.textContent='Starting water…'
  if(doc.id?.startsWith('fluid-flow-'))markers=flowMarkers(fluid)
  if(doc.id==='fluid-cave-course')player=cavePlayer(runtime,doc,view,()=>!!client?.active)
  if(fluid.pools)fluid.pools.state.enabled=hybrid.checked
  if(fluid.pools)fluid.pools.state.xz=xz.checked
  refined.checked=fluid.restPolicy==='refined-rest'
  fluid.temporalRender=render
  if(thread.checked){
   try{client=fluidClient(runtime,doc,()=>view.reshape(),report,spawnCreatorWorker)}
   catch(error){console.warn(error);thread.checked=false;report('Worker unavailable ('+error.message+'). Using the main thread.')}
  }
 }
 function frame(){
  if(!fluid)return
  player?.update();client?.flush()
  if(client&&!client.active)thread.checked=false
  const now=performance.now()
  frames++
  if(now-stamp<600)return
  meter.textContent=Math.round(1000*frames/(now-stamp))+' FPS · '+(client?.active?'worker':'main')+' · '+(pass?'temporal '+Math.round(scale*100)+'%':'direct')
  meter.textContent+=' · '+fluid.restPolicy+' rest'
  if((fluid.fluid.remoteRest??fluid.fluid.rest.stats).all)meter.textContent+=' · asleep'
  const pools=fluid.pools?.state
  if(pools)meter.textContent+=pools.failed?' · V6 fallback':pools.count?' · WaterKit ×'+pools.count+' '+Math.round(pools.blend*100)+'%':' · V6'
  stamp=now;frames=0
 }
 // The document carries the policy. The checkbox only chooses it for the next rebuild.
 return {close,frame,attach,get asyncEdits(){return !!client?.active},get rest(){return refined.checked?'refined-rest':'legacy'}}
}
