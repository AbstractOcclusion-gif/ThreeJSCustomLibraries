// Port indicators follow the world camera. Keep them out of the reflection pass.
export function flowMarkers(water){
 const markers=[]
 for(const b of water.domain.boundaries.values()){
  const el=document.createElement('span')
  el.style.cssText='position:absolute;pointer-events:none;transform:translate(-50%,-50%);border:1px solid currentColor;border-radius:20px;background:#102527cf;padding:2px 6px;font:600 10px system-ui'
  el.textContent=b.kind==='source'?'↓ IN':'⊗ OUT'
  document.getElementById('canvas').append(el)
  markers.push({b,el})
 }
 let point
 return {
  update(camera){
   point??=camera.position.clone()
   camera.updateMatrixWorld()
   for(const {b,el} of markers){
    point.set(b.x,b.y,water.fluid.thickness/2).project(camera)
    el.hidden=Math.abs(point.z)>1
    el.style.left=(50+50*point.x).toFixed(2)+'%'
    el.style.top=(50-50*point.y).toFixed(2)+'%'
    el.style.color=b.enabled?(b.kind==='source'?'#9df4ff':'#ffd89a'):'#a5aaa7'
   }
  },
  dispose(){for(const {el} of markers)el.remove()}
 }
}

export function installFlowControls(load){
 const byId=id=>document.getElementById(id)
 const panel=document.createElement('section')
 panel.innerHTML=`<h2>Flow test · V6.9P3a</h2>
 <div class="buttons"><button id="flow-steady">Steady</button><button id="flow-rim">At rim</button><button id="flow-cascade">Cascade</button><button id="flow-dry">Dry start</button><button id="flow-puddles">Puddles</button><button id="flow-pockets">Pockets</button></div>
 <div class="buttons"><button id="flow-wall">Wall fall</button><button id="flow-ledge">Sharp lip</button><button id="flow-curve">Round lip</button></div>
 <div class="buttons"><button id="flow-deep">Deep ports</button><button id="flow-linked">Linked</button><button id="flow-reverse">Backflow</button><button id="flow-plug">Plug</button></div>
 <label>Spring on reload<select><option value=".2">0.20 m³/s</option><option value=".4" selected>0.40 m³/s</option><option value=".6">0.60 m³/s</option><option value=".8">0.80 m³/s</option></select></label>
 <label>Drain on reload<select id="flow-out-rate"><option value="match">Match spring</option><option value=".02">0.02 m³/s</option><option value=".2">0.20 m³/s</option><option value=".4">0.40 m³/s</option><option value=".6">0.60 m³/s</option><option value=".8">0.80 m³/s</option></select></label>
 <label>Waterfall FX<select id="waterfall-fx"><option value="0">Off</option><option value=".55">Light</option><option value="1" selected>Natural</option><option value="1.5">Vivid</option></select></label>
 <div class="buttons" id="flow-ports"></div><div class="note" style="margin-top:5px;font-variant-numeric:tabular-nums"></div>`
 byId('fluid-course').parentElement.after(panel)
 const rate=panel.querySelector('select'),meter=panel.querySelector('.note')
 const drain=byId('flow-out-rate')
 const modes=['steady','rim','cascade','dry','puddles','pockets','wall','ledge','curve','deep','linked','reverse','plug']
 const ports=[byId('fluid-source'),byId('fluid-drain')],home=ports[0].parentElement
 for(const mode of modes)byId('flow-'+mode).onclick=()=>load(mode,Number(rate.value),drain.value==='match'?Number(rate.value):Number(drain.value))
 let last,history=[]
 const falls=byId('waterfall-fx')
 falls.onchange=()=>{
  const pools=last?.experimentalFluid?.pools
  if(pools)pools.state.waterfall=Number(falls.value)
 }
 return (runtime,doc)=>{
  const w=runtime.experimentalFluid
  if(last!==runtime){
   last=runtime;history=[];falls.onchange()
   const mode=w&&doc.boundaries.length&&modes.find(m=>doc.id==='fluid-flow-'+m)
   for(const m of modes)byId('flow-'+m).classList.toggle('active',mode===m)
   if(mode){
    byId('flow-ports').append(...ports)
    meter.textContent='Measuring flow…'
    const inlet=doc.boundaries.find(b=>b.kind==='source')?.rate
    const outlet=doc.boundaries.find(b=>b.kind==='sink')?.rate
    rate.value=String(inlet).replace(/^0/,'')
    drain.value=outlet===inlet?'match':String(outlet).replace(/^0/,'')
   }else{
    home.append(...ports)
    meter.textContent='Choose a preset to start. Tap again to reload.'
   }
  }
  if(!w||ports[0].parentElement===home)return
  const {time,input,output}=w.fluid
  if(time===history.at(-1)?.time)return
  history.push({time,input,output})
  while(history.length>2&&time-history[1].time>=2)history.shift()
  const a=history[0],dt=time-a.time
  if(dt<.5)return
  meter.textContent='In '+((input-a.input)/dt).toFixed(2)+' · Out '+((output-a.output)/dt).toFixed(2)+' m³/s · Δ '+(Math.abs(input-output)<.005?0:input-output).toFixed(2)+' m³'
 }
}
