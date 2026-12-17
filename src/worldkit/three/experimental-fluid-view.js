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
function meshGeometry(positions,normals,colors){const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(positions),3));geometry.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(normals),3));geometry.setAttribute('color',new THREE.BufferAttribute(new Float32Array(colors),3));return geometry;}
function replaceGeometry(mesh,next){const previous=mesh.geometry;mesh.geometry=next;previous.dispose();}
export function createExperimentalFluidView({scene,domain,ground,effects=new FluidEffects(domain),settings={},onImpact=null}){
  if(!scene||!domain||effects.domain!==domain)throw Error('Fluid view requires a scene and matching fluid domain');
  const v6=domain.fluid.rest?worldSurface(domain,effects):null;
  const wet=v6&&ground?wetSection(ground,domain,effects):null;
  let sampledAt=-1;
  const sleepingRefreshHz=4;
  const look={...FLUID_VIEW_DEFAULTS,...settings},group=new THREE.Group(),base=new THREE.Color(),foamColor=new THREE.Color('#dbf6ed'),mudColor=new THREE.Color('#846145'),color=new THREE.Color();
  const shellMaterial=new THREE.MeshPhysicalMaterial({color:0xffffff,vertexColors:true,roughness:.13,metalness:0,ior:1.333,transmission:.65,thickness:.25,side:THREE.FrontSide});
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
  function refresh(){if(disposed)return;wet?.();sampledAt=domain.fluid.time;const f=domain.fluid,surface=v6?v6.surface():reconstructSurface(f,{detail:look.detail});lastSurface=surface;const local=createLocalOptics(surface,domain,{falloff:look.causticFalloff});const mesh=v6?v6.geometry(surface):extrudeSurface(surface,{cell:f.cell,thickness:f.thickness,left:domain.left,top:domain.top}),parts=[{p:[],n:[],c:[]},{p:[],n:[],c:[]}];
    for(let i=0;i<mesh.positions.length;i+=9){const part=parts[Math.abs(mesh.normals[i+2])>.5?1:0];for(let j=i;j<i+9;j+=3){const p=mesh.positions,n=mesh.normals,[x,y]=domain.toGrid(p[j],p[j+1]),sample=effects.sample(x,y),foam=clamp((sample.foam+(v6 ? .28*effects.sampleField(effects.ripple,x,y):0))*look.foam*(part===parts[0]?1:.24),0,1);const optical=local.sample(x,y);color.copy(base).multiplyScalar(.62+.38*optical.transmission).lerp(mudColor,sample.sediment*.7).lerp(foamColor,foam);part.p.push(p[j],p[j+1],p[j+2]);part.n.push(n[j],n[j+1],n[j+2]);part.c.push(color.r,color.g,color.b);}}
    replaceGeometry(shell,meshGeometry(parts[0].p,parts[0].n,parts[0].c));replaceGeometry(cut,meshGeometry(parts[1].p,parts[1].n,parts[1].c));
    lastOptics=look.caustics>0?local.trace(look.lightX,look.lightY):{lit:0,hits:[]};
    const light=buildBedCausticMesh(lastOptics.hits,domain),lightGeo=new THREE.BufferGeometry();
    lightGeo.setAttribute('position',new THREE.BufferAttribute(light.positions,3));lightGeo.setAttribute('energy',new THREE.BufferAttribute(light.energy,1));lightGeo.setAttribute('lightUV',new THREE.BufferAttribute(light.uv,2));replaceGeometry(caustics,lightGeo);elapsed=0;
  }
  function updateSpray(){const positions=[];for(const p of (v6?effects.spray.concat(effects.air):effects.spray)){const [x,y]=domain.toWorld(p.x,p.y);positions.push(x,y,p.z);}const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));replaceGeometry(spray,geometry);}
  setSettings();refresh();
  return {group,shell,cut,spray,caustics,effects,settings:look,setSettings,refresh,get surface(){return lastSurface;},get optics(){return lastOptics;},
    // Host calls this at each fixed step, AFTER domain.step. Do not call it a
    // second time if effects are already advanced by a different consumer.
    stepEffects(dt){if(disposed)return;effects.step(dt);if(onImpact&&effects.serial!==lastSpraySerial){lastSpraySerial=effects.serial;const p=effects.spray.at(-1);if(p){const [x,y]=domain.toWorld(p.x,p.y);onImpact({x,y,z:p.z});}}},
    update(dt){if(disposed)return;if(!Number.isFinite(dt)||dt<0)throw Error('Invalid view dt');clock+=dt;causticMaterial.uniforms.clock.value=clock;elapsed+=dt;const f=domain.fluid;
      const hz=(f.remoteRest??f.rest?.stats)?.all?Math.min(sleepingRefreshHz,look.refreshHz):look.refreshHz;
      const due=elapsed>=1/hz&&(!v6||sampledAt!==f.time||elapsed===Infinity);
      if(due)refresh();
      if(due||!v6)updateSpray();
    },
    dispose(){if(disposed)return;disposed=true;for(const m of [shell,cut,spray,caustics]){m.geometry.dispose();m.material.dispose();}group.removeFromParent();}
  };
}

