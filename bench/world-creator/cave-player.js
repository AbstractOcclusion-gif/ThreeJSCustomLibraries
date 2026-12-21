import * as THREE from 'three'
import {caveBall} from './cave-ball.js'

// Striped survey buoy with a bright equator so rotation stays legible.
function buoyMesh(radius){
 const positions=[],colors=[],normals=[]
 function emit(i,j){
  const u=i*Math.PI/12,v=j*Math.PI/16,n=[Math.cos(u)*Math.sin(v),Math.cos(v),Math.sin(u)*Math.sin(v)]
  positions.push(...n.map(c=>c*radius));normals.push(...n)
  colors.push(...(j===8||j===7?[1,.92,.6]:j===6||j===9?[.04,.09,.13]:[1,.26,.025]))
 }
 for(let i=0;i<24;i++)for(let j=0;j<16;j++){
  emit(i,j);emit(i+1,j);emit(i,j+1)
  emit(i+1,j);emit(i+1,j+1);emit(i,j+1)
 }
 const geometry=new THREE.BufferGeometry()
 for(const [key,data] of Object.entries({position:positions,normal:normals,color:colors}))
  geometry.setAttribute(key,new THREE.BufferAttribute(new Float32Array(data),3))
 const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.31,emissive:0x341404,side:THREE.DoubleSide}))
 return mesh
}
export function cavePlayer(runtime,doc,view,asyncEdits){
 const ball=caveBall(runtime,doc,()=>view.reshape(),asyncEdits),mesh=buoyMesh(ball.p.radius)
 const hud=document.createElement('div')
 hud.style.cssText='position:fixed;z-index:99;pointer-events:none;display:flex;justify-content:space-between;align-items:end;gap:8px'
 hud.innerHTML='<div style="background:#092b40b8;border:2px solid #c7ffff80;width:96px;height:96px;border-radius:50%;position:relative;touch-action:none;pointer-events:auto"><div style="position:absolute;left:30px;top:30px;width:36px;height:36px;background:#a4f6dd;border-radius:50%;box-shadow:0 3px 8px #0005"></div></div><div style="display:grid;gap:6px;pointer-events:auto"><button>Respawn</button><button style="height:58px;background:#ffb756;color:#172734;font-weight:bold;touch-action:none">Hold DIG</button></div>'
 const pad=hud.firstElementChild,knob=pad.firstElementChild,[reset,dig]=hud.querySelectorAll('button')
 document.body.append(hud)
 function place(){
  const r=view.renderer.domElement.getBoundingClientRect()
  Object.assign(hud.style,{left:r.left+12+'px',width:Math.max(180,r.width-24)+'px',bottom:Math.max(8,innerHeight-r.bottom+12)+'px'})
 }
 const observer=new ResizeObserver(place)
 observer.observe(view.renderer.domElement);place()
 const keys=new Set()
 let stick=null,drill=null,x=0,y=0
 function clear(){keys.clear();stick=drill=null;x=y=0;knob.style.transform='';dig.style.filter=''}
 function steer(e){
  if(e.pointerId!==stick)return
  const b=pad.getBoundingClientRect(),a=e.clientX-b.left-b.width/2,c=e.clientY-b.top-b.height/2
  const r=Math.max(32,Math.hypot(a,c))
  x=a/r;y=-c/r;knob.style.transform='translate('+x*30+'px,'+(-y*30)+'px)'
 }
 pad.onpointerdown=e=>{stick=e.pointerId;pad.setPointerCapture(stick);steer(e)}
 pad.onpointermove=steer
 pad.onlostpointercapture=e=>{if(e.pointerId===stick){stick=null;x=y=0;knob.style.transform=''}}
 dig.onpointerdown=e=>{drill=e.pointerId;dig.setPointerCapture(drill);dig.style.filter='brightness(1.35)'}
 dig.onlostpointercapture=()=>{drill=null;dig.style.filter=''}
 reset.onclick=()=>{clear();ball.reset()}
 function key(e){
  if(e.type==='keyup'){keys.delete(e.code);return}
  if(e.target.matches?.('input,select,textarea,[contenteditable]')||e.ctrlKey||e.metaKey||e.altKey)return
  if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyE','KeyR'].includes(e.code)){
   e.preventDefault();keys.add(e.code);if(e.code==='KeyR')ball.reset()
  }
 }
 window.addEventListener('keydown',key);window.addEventListener('keyup',key);window.addEventListener('blur',clear)
 window.addEventListener('scroll',place,true)
 const pressed=(a,b)=>Number(keys.has(a)||keys.has(b))
 function update(){
  ball.advance({x:x+pressed('ArrowRight','KeyD')-pressed('ArrowLeft','KeyA'),y:y+pressed('ArrowUp','KeyW')-pressed('ArrowDown','KeyS'),dig:drill!==null||keys.has('KeyE')})
  const p=ball.p
  mesh.position.set(p.x,p.y,doc.settings.thickness*.5-p.radius-.025);mesh.rotation.z=p.angle
 }
 function dispose(){
  observer.disconnect();hud.remove();mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose()
  window.removeEventListener('keydown',key);window.removeEventListener('keyup',key);window.removeEventListener('blur',clear);window.removeEventListener('scroll',place,true)
 }
 return {update,dispose,show(scene){if(!mesh.parent)scene.add(mesh)}}
}
