import {surfaceHistory} from './surface-history.js';
import {worldSurface} from '../../water-section/v6/world-surface.mjs';
import {wetSection} from './wet-section.js';
// Opt-in Three.js consumer of the experimental XY fluid domain. It does not
// install a solver in createWorldRuntime or change the legacy presentation.
// A single-level channel capture cannot represent stacked liquid interfaces;
// this adapter deliberately uses a separate volume material until that optical
// pass supports independent surface depths. The legacy Water controls can
// drive the supported settings below; unsupported settings remain untouched.
import * as THREE from 'three';
import {reconstructSurface,extrudeSurface} from '../../water-section/experimental-fluid/surface.js';
import {createLocalOptics,buildBedCausticMesh} from '../../water-section/experimental-fluid/optics.js';
import {FluidEffects} from '../../water-section/experimental-fluid/effects.js';
export const FLUID_VIEW_DEFAULTS=Object.freeze({detail:2,refreshHz:15,foam:.8,refraction:.8,clarity:1.86,caustics:1.7,pondColor:'#377e68',lightX:0,lightY:-1,causticFalloff:.55});
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
// Keep GPU buffers alive across refreshes. Limit uploads and ray picking
// to the active prefix, even when a pond shrinks or drains completely.
function streamGeometry(mesh,count,channels){
 let g=mesh.geometry;
 if(!g.attributes.position||g.attributes.position.array.length<count*3){
  g=new THREE.BufferGeometry();
  const capacity=Math.max(16,Math.ceil(count*1.25));
  for(const [name,width] of Object.entries(channels))
   g.setAttribute(name,new THREE.BufferAttribute(new Float32Array(capacity*width),width));
  replaceGeometry(mesh,g);
 }
 g.setDrawRange(0,count);g.boundingSphere=null;g.boundingBox=null;
 for(const attr of Object.values(g.attributes)){
  attr.count=count;
  attr.clearUpdateRanges();
  if(count){attr.addUpdateRange(0,count*attr.itemSize);attr.needsUpdate=true;}
 }
 return g.attributes;
}
function replaceGeometry(mesh,next){const previous=mesh.geometry;mesh.geometry=next;previous.dispose();}
export function createExperimentalFluidView({scene,domain,ground,effects=new FluidEffects(domain),settings={},onImpact=null}){
  if(!scene||!domain||effects.domain!==domain)throw Error('Fluid view requires a scene and matching fluid domain');
  const v6=domain.fluid.rest?worldSurface(domain,effects):null;
  const wet=v6&&ground?wetSection(ground,domain,effects):null;
  const history=v6?surfaceHistory(domain):null;
  let sampledAt=-1,sampledTerrain;
  const sleepingRefreshHz=4;
  const look={...FLUID_VIEW_DEFAULTS,...settings},group=new THREE.Group(),base=new THREE.Color(),foamColor=new THREE.Color('#dbf6ed'),mudColor=new THREE.Color('#846145'),color=new THREE.Color();
  const shellMaterial=new THREE.MeshPhysicalMaterial({color:0xffffff,vertexColors:true,roughness:.13,metalness:0,ior:1.333,transmission:.65,thickness:.25,side:THREE.FrontSide});
  const coveredTops=new Float32Array(9); // first vertex, end vertex, ribbon weight per pool
  const reflectFlow=v6?flowReflection(shellMaterial,domain.fluid,coveredTops):null;
  const cutMaterial=new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.32,transparent:true,opacity:.77,depthWrite:false,side:THREE.FrontSide});
  const shell=new THREE.Mesh(new THREE.BufferGeometry(),shellMaterial),cut=new THREE.Mesh(new THREE.BufferGeometry(),cutMaterial);
  const spray=new THREE.Points(new THREE.BufferGeometry(),new THREE.PointsMaterial({color:0xc9f5ff,size:.045,transparent:true,opacity:.85,depthWrite:false}));
  // Actual bed-facing XYZ strips, projected from independent XY interfaces.
  // Refraction is still section-plane, extruded across the slab (not a full
  // 3D ray-traced light pass); a sealed roof contributes no mesh.
  const causticMaterial=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,uniforms:{clock:{value:0},strength:{value:look.caustics}},vertexShader:`attribute float energy; attribute vec2 lightUV; varying float e; varying vec2 q; void main(){e=energy;q=lightUV;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`uniform float clock,strength; varying float e; varying vec2 q; void main(){float a=sin(q.x*4.+q.y*2.7+clock*.8);float b=sin(q.y*4.3-q.x*3.-clock*.6);float lace=pow(1.-abs(a*b),5.);gl_FragColor=vec4(.65,.94,.83,clamp(e*strength,0.,.85)*lace*max(0.,1.-abs(q.x)));}`});
  const caustics=new THREE.Mesh(new THREE.BufferGeometry(),causticMaterial);
  shell.frustumCulled=cut.frustumCulled=spray.frustumCulled=caustics.frustumCulled=false;cut.renderOrder=2;caustics.renderOrder=3;group.add(shell,cut,spray,caustics);scene.add(group);
  let disposed=false,elapsed=Infinity,clock=0,lastSpraySerial=0,lastSurface=null,lastOptics=null;
  function setSettings(patch={}){Object.assign(look,patch);shellMaterial.transmission=clamp(look.refraction,0,1)*.86;shellMaterial.attenuationColor.set(look.pondColor);shellMaterial.attenuationDistance=Math.max(.08,look.clarity);shellMaterial.thickness=domain.fluid.thickness*.5;cutMaterial.opacity=clamp(.9-look.clarity*.07,.45,.9);base.set(look.pondColor);causticMaterial.uniforms.strength.value=look.caustics;caustics.visible=look.caustics>0;elapsed=Infinity;}
  // Lighting and foam are sampled in XY. Adjacent triangles and the
  // depth strips share a quarter-cell shading cache within each refresh.
  const shades=new Map();
  function upload(target,mesh,start,end,local,weight){
    const attrs=streamGeometry(target,(end-start)/3,{position:3,normal:3,color:3});
    attrs.position.array.set(mesh.positions.subarray(start,end));
    attrs.normal.array.set(mesh.normals.subarray(start,end));
    shades.clear();
    const rgb=attrs.color.array,f=domain.fluid,stride=4*f.nx+3;
    for(let i=start,j=0;i<end;i+=3,j+=3){
      const x=(mesh.positions[i]-domain.left)/f.cell,y=(domain.top-mesh.positions[i+1])/f.cell;
      const key=Math.round(4*x)+stride*Math.round(4*y),previous=shades.get(key);
      if(previous!==undefined){
        rgb[j]=rgb[previous];rgb[j+1]=rgb[previous+1];rgb[j+2]=rgb[previous+2];continue;
      }
      shades.set(key,j);
      const sample=effects.sample(x,y),pulse=v6 ? effects.sampleField(effects.ripple,x,y):0;
      const foam=clamp((sample.foam+.28*pulse)*look.foam*weight,0,1);
      const optical=local.sample(x,y);
      color.copy(base).multiplyScalar(.62+.38*optical.transmission).lerp(mudColor,sample.sediment*.7).lerp(foamColor,foam);
      rgb[j]=color.r;rgb[j+1]=color.g;rgb[j+2]=color.b;
    }
  }
  function refresh(){
    if(disposed)return;
    wet?.();sampledAt=domain.fluid.time;sampledTerrain=domain.terrainVersion;
    const f=domain.fluid,surface=v6?v6.surface():reconstructSurface(f,{detail:look.detail});
    coveredTops.fill(0);lastSurface=surface;
    const local=createLocalOptics(surface,domain,{falloff:look.causticFalloff});
    const mesh=v6?v6.geometry(surface):extrudeSurface(surface,{cell:f.cell,thickness:f.thickness,left:domain.left,top:domain.top});
    const split=mesh.capLength??surface.front.length*3;
    upload(cut,mesh,0,split,local,.24);
    upload(shell,mesh,split,mesh.positions.length,local,1);
    history?.capture(mesh,surface);
    lastOptics=look.caustics>0?local.trace(look.lightX,look.lightY):{lit:0,hits:[]};
    const light=buildBedCausticMesh(lastOptics.hits,domain,{zSegments:v6?4:8});
    const a=streamGeometry(caustics,light.positions.length/3,{position:3,energy:1,lightUV:2});
    a.position.array.set(light.positions);a.energy.array.set(light.energy);a.lightUV.array.set(light.uv);
    elapsed=0;
  }
  function updateSpray(){
    const particles=v6?effects.spray.concat(effects.air,lastSurface?.beads??[]):effects.spray;
    const a=streamGeometry(spray,particles.length,{position:3});
    let i=0;
    for(const p of particles){const [x,y]=domain.toWorld(p.x,p.y);a.position.setXYZ(i++,x,y,p.z);}
  }
  setSettings();refresh();
  return {group,shell,cut,spray,caustics,effects,coveredTops,settings:look,setSettings,refresh,get surface(){return lastSurface;},get optics(){return lastOptics;},
    // Host calls this at each fixed step, AFTER domain.step. Do not call it a
    // second time if effects are already advanced by a different consumer.
    stepEffects(dt){if(disposed)return;effects.step(dt);if(onImpact&&effects.serial!==lastSpraySerial){lastSpraySerial=effects.serial;const p=effects.spray.at(-1);if(p){const [x,y]=domain.toWorld(p.x,p.y);onImpact({x,y,z:p.z});}}},
    update(dt){if(disposed)return;if(!Number.isFinite(dt)||dt<0)throw Error('Invalid view dt');reflectFlow?.(dt);clock+=dt;causticMaterial.uniforms.clock.value=clock;elapsed+=dt;const f=domain.fluid;
      const hz=(f.remoteRest??f.rest?.stats)?.all?Math.min(sleepingRefreshHz,look.refreshHz):look.refreshHz;
      const due=sampledTerrain!==domain.terrainVersion||(elapsed>=1/hz&&(!v6||sampledAt!==f.time||elapsed===Infinity));
      if(due)refresh();
      history?.advance(dt,cut,shell);
      if(due||!v6)updateSpray();
    },
    dispose(){if(disposed)return;disposed=true;for(const m of [shell,cut,spray,caustics]){m.geometry.dispose();m.material.dispose();}group.removeFromParent();}
  };
}

// The moving shell uses the existing normal and view direction. Its
// procedural sky and dark shoreline require no mirror texture or capture.
function flowReflection(material,fluid,coveredTops){
 const gain={value:0}
 // The ordinary transmissive faces remain fully opaque in the blend
 // stage. Only upward-facing triangles of a confirmed fit relinquish it.
 material.transparent=true
 material.onBeforeCompile=shader=>{
  shader.uniforms.flowGlint=gain
  // Coverage is independent of the ripple clock. Keep all triangles on
  // the CPU for picking and let the vertex shader cull a fully owned lid.
  shader.uniforms.coveredTops={value:coveredTops}
  shader.vertexShader='uniform vec3 coveredTops[3];\nvarying float ribbonWeight;\n'+shader.vertexShader.replace('#include <project_vertex>',`
   #include <project_vertex>
   ribbonWeight=0.;
   if(normal.y > 0.999){
    float id=float(gl_VertexID);
    for(int slot=0;slot<3;slot++){
     vec3 span=coveredTops[slot];
     if(id>=span.x && id<span.y)ribbonWeight=span.z;
    }
    if(ribbonWeight>=1.)gl_Position=vec4(2.,2.,2.,1.);
   }`)
  shader.fragmentShader='varying float ribbonWeight;\nuniform float flowGlint;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
   vec3 flowEye=normalize(vViewPosition);
   vec3 flowN=inverseTransformDirection(normal,viewMatrix);
   vec3 flowRay=inverseTransformDirection(reflect(-flowEye,normal),viewMatrix);
   float flowGrazing=1.0-clamp(dot(normal,flowEye),0.0,1.0);
   float flowBank=.08+.055*sin(13.*flowRay.x)+.025*sin(33.*flowRay.x);
   float flowSky=smoothstep(flowBank-.055,flowBank+.075,flowRay.y);
   vec3 flowMirror=mix(vec3(.027,.095,.095),vec3(.46,.79,.88),flowSky);
   float flowRim=1.-smoothstep(.0,.045,abs(flowRay.y-flowBank-.08));
   float flowWeight=flowGlint*smoothstep(.15,.83,flowN.y)*(.08+.36*flowGrazing*flowGrazing);
   outgoingLight=mix(outgoingLight,flowMirror+vec3(.32,.43,.42)*flowRim,flowWeight);
   #include <opaque_fragment>
   gl_FragColor.a=1.-ribbonWeight;`)
 }
 return dt=>{
  const target=(fluid.remoteRest??fluid.rest.stats).all?0:1
  gain.value+=(target-gain.value)*(1-Math.exp(-dt*7))
 }
}
