import * as THREE from 'three'
import {waterBudget} from '../water-section/v6/optics.mjs'

// A screen history belongs to exactly one camera pose and terrain version.
// Reconstruct in linear light. Store view depth in alpha to reject old walls.
export const temporalVertex=`
varying vec2 vUv;
void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`
export const temporalFragment=`
varying vec2 vUv;
uniform sampler2D frameMap,priorMap;
uniform highp sampler2D depthMap;
uniform vec2 pixel,jitter,planes;
uniform float retention;
void main(){
 vec2 uv=clamp(vUv-jitter,pixel*.5,1.-pixel*.5);
 vec3 c=texture2D(frameMap,uv).rgb;
 float d=texture2D(depthMap,uv).r;
 float z=planes.x*planes.y/(planes.y-d*(planes.y-planes.x));
 gl_FragColor=vec4(c,z);
 if(retention<=0.)return;
 vec4 old=texture2D(priorMap,vUv);
 float confidence=1.-smoothstep(.015,.085,abs(z-old.a)/max(z,.01));
 float delta=length(old.rgb-c)/(.3+length(c));
 confidence*=1.-smoothstep(.06,.38,delta);
 if(confidence<.01)return;
 vec2 x=vec2(pixel.x,0.),y=vec2(0.,pixel.y);
 vec3 a=texture2D(frameMap,uv-x).rgb,b=texture2D(frameMap,uv+x).rgb;
 vec3 e=texture2D(frameMap,uv-y).rgb,f=texture2D(frameMap,uv+y).rgb;
 vec3 lo=min(c,min(min(a,b),min(e,f))),hi=max(c,max(max(a,b),max(e,f)));
 gl_FragColor.rgb=mix(c,clamp(old.rgb,lo,hi),retention*confidence);
}`
const display=`
uniform sampler2D resolved;
varying vec2 vUv;
void main(){
 gl_FragColor=vec4(texture2D(resolved,vUv).rgb,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`
const pattern=[[-.125,-.375],[.375,-.125],[.125,.375],[-.375,.125]]
export function creatorTemporal(renderer){
 const budget=waterBudget()
 const world=new THREE.Scene(),ortho=new THREE.OrthographicCamera(-1,1,1,-1,0,1)
 const options={type:THREE.HalfFloatType,depthBuffer:false}
 const low=new THREE.WebGLRenderTarget(1,1,{...options,depthBuffer:true,depthTexture:new THREE.DepthTexture(1,1)})
 let prior=new THREE.WebGLRenderTarget(1,1,options),next=new THREE.WebGLRenderTarget(1,1,options)
 const uniforms={frameMap:{value:low.texture},priorMap:{value:null},depthMap:{value:low.depthTexture},
  pixel:{value:[1,1]},jitter:{value:[0,0]},planes:{value:[0,1]},retention:{value:0}}
 const pass={vertexShader:temporalVertex,depthTest:false,depthWrite:false}
 const resolve=new THREE.ShaderMaterial({...pass,uniforms,fragmentShader:temporalFragment,toneMapped:false})
 const present=new THREE.ShaderMaterial({...pass,uniforms:{resolved:{value:null}},fragmentShader:display})
 const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),resolve)
 quad.frustumCulled=false;world.add(quad)
 let pose='',phase=0,lastDomain,scale=1
 function render(scene,camera,domain,dt){
  budget.observe(dt)
  const {width:w,height:h}=renderer.domElement
  scale=budget.scale
  const x=Math.max(1,Math.round(w*scale)),y=Math.max(1,Math.round(h*scale))
  camera.updateMatrixWorld()
  const p=camera.projectionMatrix,keys=[w,h,x,y,domain.terrainVersion,...camera.matrixWorld.elements,...p.elements].join('/')
  const valid=lastDomain===domain&&keys===pose&&dt<.15
  lastDomain=domain;pose=keys
  low.setSize(x,y);prior.setSize(w,h);next.setSize(w,h)
  const [jx,jy]=valid?pattern[phase++%4]:[0,0]
  const px=p.elements[8],py=p.elements[9],target=renderer.getRenderTarget()
  try{
   p.elements[8]=px-2*jx/x;p.elements[9]=py-2*jy/y
   camera.projectionMatrixInverse.copy(p).invert()
   renderer.setRenderTarget(low);renderer.render(scene,camera)
   uniforms.priorMap.value=prior.texture;uniforms.depthMap.value=low.depthTexture
   uniforms.pixel.value=[1/x,1/y];uniforms.jitter.value=[jx/x,jy/y]
   uniforms.planes.value=[camera.near,camera.far];uniforms.retention.value=valid?.62:0
   quad.material=resolve;renderer.setRenderTarget(next);renderer.render(world,ortho)
   present.uniforms.resolved.value=next.texture;quad.material=present
   renderer.setRenderTarget(target);renderer.render(world,ortho)
   const swap=prior;prior=next;next=swap
  }finally{
   p.elements[8]=px;p.elements[9]=py;camera.projectionMatrixInverse.copy(p).invert()
   renderer.setRenderTarget(target)
  }
  return scale
 }
 function dispose(){
  for(const item of [low,prior,next,quad.geometry,resolve,present])item.dispose()
 }
 return {render,dispose}
}
