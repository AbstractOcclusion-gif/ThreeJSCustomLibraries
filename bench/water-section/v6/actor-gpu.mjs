// One transparent Three.js layer shared by all Creator families. The world
// projection comes from the active water view, including its slice offset.
let actorLayer,actorFailed=false
function actorScene(T,canvas){
 const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'})
 renderer.setClearColor(0,0)
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,80)
 camera.position.z=30
 const key=new T.DirectionalLight(0xfff2cf,2.1)
 key.position.set(-4,7,6)
 const rim=new T.DirectionalLight(0x80eaff,1.35)
 rim.position.set(1,3,-4)
 scene.add(key,rim,new T.HemisphereLight(0xe4faff,0x697999,1.65))
 const line={value:0},seen=new WeakSet()
 let current=null
 function tint(material){
  if(seen.has(material))return
  seen.add(material)
  const previous=material.onBeforeCompile
  material.onBeforeCompile=function(shader,gl){
   previous.call(this,shader,gl)
   shader.uniforms.poolLine=line
   shader.fragmentShader='uniform float poolLine;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
    float immersion=smoothstep(-1.5,2.5,poolLine-gl_FragCoord.y);
    outgoingLight=mix(outgoingLight,outgoingLight*vec3(.49,.81,.95)+vec3(.001,.043,.095),immersion);
    #include <opaque_fragment>`)
  }
  material.needsUpdate=true
 }
 function detach(){
  if(current)scene.remove(current)
  current=null;canvas.hidden=true
 }
 renderer.debug.onShaderError=()=>{actorFailed=true}
 canvas.addEventListener('webglcontextlost',()=>{actorFailed=true;detach()})
 canvas.addEventListener('webglcontextrestored',()=>{actorFailed=false;canvas.dispatchEvent(new Event('change'))})
 function paint(dst,root,screen,scale,level){
  const W=dst.canvas.clientWidth,H=dst.canvas.clientHeight
  const ratio=Math.min(2,dst.canvas.width/W,1280/W,960/H)
  const w=Math.round(W*ratio),h=Math.round(H*ratio)
  if(canvas.width!==w||canvas.height!==h)renderer.setSize(w,h,false)
  const [x,y]=screen(0,0)
  camera.left=-x/scale;camera.right=(W-x)/scale
  camera.top=y/scale;camera.bottom=(y-H)/scale
  camera.updateProjectionMatrix()
  line.value=(H-screen(0,level)[1])*h/H
  if(root!==current){detach();current=root;scene.add(root)}
  root.traverseVisible(obj=>{
   if(!obj.isMesh)return
   // Deforming spines can leave the bind-pose bounding sphere.
   obj.frustumCulled=false
   if(Array.isArray(obj.material))obj.material.forEach(tint)
   else tint(obj.material)
  })
  renderer.render(scene,camera)
  if(actorFailed||renderer.getContext().isContextLost())throw Error('Creature GPU unavailable')
  canvas.hidden=false
  return renderer.info.render.triangles
 }
 return {paint,detach}
}
export function hideActor(){actorLayer?.detach()}
export function gpuActor(dst,rig,root,screen,scale,composite){
 const surface=document.getElementById('actorGL')
 if(!rig.useGPU||!surface||actorFailed){hideActor();return null}
 try{
  actorLayer??=actorScene(rig.creator.T,surface)
  return actorLayer.paint(dst,root,screen,scale,composite?-100:rig.level)
 }catch(error){
  actorFailed=true;surface.hidden=true
  hideActor();console.warn('Using software creature renderer',error)
  return null
 }
}
