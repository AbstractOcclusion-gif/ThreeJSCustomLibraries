import {SECTION_RIPPLES} from './ripple-profile.js'
import * as THREE from 'three'

// One transparent batch for all expanding crests and ballistic drops.
// Simulation time drives the envelopes so pausing freezes the whole effect.
export function surfaceImpacts(scene,fluid,view,z){
 const {domain,soil}=fluid,f=domain.fluid
 const waves=[],drops=[],maxWaves=8,maxDrops=96,segments=40
 const geom=new THREE.BufferGeometry(),capacity=(maxWaves*2*segments+maxDrops)*6
 const position=new THREE.BufferAttribute(new Float32Array(capacity*3),3)
 const alpha=new THREE.BufferAttribute(new Float32Array(capacity),1)
 geom.setAttribute('position',position);geom.setAttribute('intensity',alpha)
 const material=new THREE.ShaderMaterial({transparent:true,side:THREE.DoubleSide,depthWrite:false,
  vertexShader:`attribute float intensity;varying float light;
   void main(){light=intensity;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying float light;
   void main(){gl_FragColor=vec4(.71,.97,1.,light);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`})
 const mesh=new THREE.Mesh(geom,material)
 mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=6;scene.add(mesh)
 let last=f.time,used=0
 function clear(){waves.length=drops.length=0;mesh.visible=false}
 function surfaceAt(x,y){
  const s=view.surface
  if(!s)return
  const i=Math.round((x-domain.left)*s.detail/f.cell)
  if(i<0||i>=s.width)return
  let best,dist=.42
  for(let j=1,k=i+s.width;j<s.height;j++,k+=s.width){
   const a=s.field[k-s.width],b=s.field[k]
   if(a>=0||b<0)continue
   const h=domain.top-(j-b/(b-a))*f.cell/s.detail
   if(Math.abs(h-y)<dist&&!soil.isGround(x,h+.04)){dist=Math.abs(h-y);best=h}
  }
  return best
 }
 function emit(x,y,depth,power,impact,basin,wave){
  const h=basin?.level??surfaceAt(x,y)
  if(h===undefined||Math.abs(y-h)>.42)return
  const q=Math.min(z[1]-.12,Math.max(z[0]+.12,depth))
  if(waves.length===maxWaves)waves.shift()
  waves.push({x,y:h,z:q,start:f.time,power,basin,wave})
  const n=impact?Math.ceil(12+power*12):Math.floor(power*7)
  for(let i=0;i<n&&drops.length<maxDrops;i++){
   const a=i*2.39996+f.time*5,s=(.7+Math.sin(7*i)*.34)*power
   drops.push({x:x+.15*Math.cos(a),y:h+.025,z:q+.11*Math.sin(a),h,
    vx:Math.cos(a)*(.65+s),vy:(impact?1.55:.5)+s*2,vz:Math.sin(a)*(.45+s),r:.018+.028*s})
  }
 }
 function crest(w,x,depth){
  const age=f.time-w.start,d=Math.hypot(x-w.x,depth-w.z)-age*1.72
  return .068*w.power*(1-age/1.35)**2*(Math.exp(-75*d*d)+.46*Math.exp(-90*(d+.27)**2))
 }
 function height(b,x,depth){
  let h=0
  for(const w of waves)if(w.basin===b)h+=crest(w,x,depth)
  return Math.min(.09,h)*Math.min(1,Math.max(0,7*Math.min(depth-z[0],z[1]-depth,x-b.x[0],b.x[1]-x)))
 }
 function point(x,y,d,a){position.setXYZ(used,x,y,d);alpha.setX(used++,a)}
 function update(){
  const dt=Math.max(0,f.time-last);last=f.time;used=0
  while(waves.length&&f.time-waves[0].start>=1.35)waves.shift()
  for(const w of waves){
   const age=f.time-w.start
   // The solver supplies the actual wave. Keep just a short contact
   // highlight on the first front, with no second procedural height.
   const life=w.wave ? .32 : 1.35
   if(age>=life)continue
   for(let band=0;band<(w.wave?1:2);band++){
    const r=age*(w.wave?SECTION_RIPPLES.speed:1.72)-band*.27
    if(r<.055)continue
    const a=(1-age/life)**2*w.power*(band?.49:.91)
    let prev=null
    for(let i=0;i<=segments;i++){
     const angle=i*Math.PI*2/segments,dx=Math.cos(angle),dz=Math.sin(angle)
     const x=w.x+r*dx,d=w.z+r*dz,b=w.basin
     if(d<z[0]+.04||d>z[1]-.04||(b&&(x<b.x[0]||x>b.x[1]))){prev=null;continue}
     const y=b?b.level+(w.wave?w.wave.height(x,d):height(b,x,d)):surfaceAt(x,w.y)
     if(y===undefined||soil.isGround(x,y+.015)){prev=null;continue}
     const width=.018+.014*w.power
     const outer=[x+dx*width,y+.018,d+dz*width,a],inner=[x-dx*width,y+.018,d-dz*width,a*.24]
     if(prev&&Math.abs(prev[0][1]-outer[1])<.1){
      point(...prev[0]);point(...outer);point(...inner);point(...prev[0]);point(...inner);point(...prev[1])
     }
     prev=[outer,inner]
    }
   }
  }
  for(let i=drops.length-1;i>=0;i--){
   const p=drops[i];p.x+=p.vx*dt;p.z+=p.vz*dt;p.y+=p.vy*dt-4.905*dt*dt;p.vy-=9.81*dt
   if(p.y<p.h||p.z<z[0]||p.z>z[1]||soil.isGround(p.x,p.y)){drops.splice(i,1);continue}
   const {x,y,z:d,r}=p,h=r*(1+Math.abs(p.vy)*.55)
   point(x-r,y,d,.65);point(x,y+h,d,.96);point(x+r,y,d,.75)
   point(x-r,y,d,.65);point(x,y-h,d,.34);point(x+r,y,d,.75)
  }
  mesh.visible=used>0;geom.setDrawRange(0,used)
  if(used)for(const attr of [position,alpha]){
   attr.clearUpdateRanges();attr.addUpdateRange(0,used*attr.itemSize);attr.needsUpdate=true
  }
 }
 return {emit,surfaceAt,update,height,clear,dispose(){mesh.removeFromParent();geom.dispose();material.dispose()}}
}
