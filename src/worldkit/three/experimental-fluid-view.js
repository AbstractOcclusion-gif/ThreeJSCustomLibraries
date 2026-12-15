// Opt-in Three.js consumer of the experimental XY fluid domain. It does not
// install a solver in createWorldRuntime or change the legacy presentation.
// A single-level channel capture cannot represent stacked liquid interfaces;
// this adapter deliberately uses a separate volume material until that optical
// pass supports independent surface depths. The legacy Water controls can
// drive the supported settings below; unsupported settings remain untouched.
import * as THREE from 'three';
import {reconstructSurface,extrudeSurface,traceCaustics} from '../../water-section/experimental-fluid/surface.js';
import {FluidEffects} from '../../water-section/experimental-fluid/effects.js';
export const FLUID_VIEW_DEFAULTS=Object.freeze({detail:2,refreshHz:15,foam:.8,refraction:.8,clarity:1.86,caustics:1.7,pondColor:'#377e68',lightX:0,lightY:-1});
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
function meshGeometry(positions,normals,colors){const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(positions),3));geometry.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(normals),3));geometry.setAttribute('color',new THREE.BufferAttribute(new Float32Array(colors),3));return geometry;}
function replaceGeometry(mesh,next){const previous=mesh.geometry;mesh.geometry=next;previous.dispose();}
export function createExperimentalFluidView({scene,domain,effects=new FluidEffects(domain),settings={},onImpact=null}){
  if(!scene||!domain||effects.domain!==domain)throw Error('Fluid view requires a scene and matching fluid domain');
  const look={...FLUID_VIEW_DEFAULTS,...settings},group=new THREE.Group(),base=new THREE.Color(),foamColor=new THREE.Color('#dbf6ed'),mudColor=new THREE.Color('#846145'),color=new THREE.Color();
  const shellMaterial=new THREE.MeshPhysicalMaterial({color:0xffffff,vertexColors:true,roughness:.13,metalness:0,ior:1.333,transmission:.65,thickness:.25,side:THREE.FrontSide});
  const cutMaterial=new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.32,transparent:true,opacity:.77,depthWrite:false,side:THREE.FrontSide});
  const shell=new THREE.Mesh(new THREE.BufferGeometry(),shellMaterial),cut=new THREE.Mesh(new THREE.BufferGeometry(),cutMaterial);
  const spray=new THREE.Points(new THREE.BufferGeometry(),new THREE.PointsMaterial({color:0xc9f5ff,size:.045,transparent:true,opacity:.85,depthWrite:false}));
  // Refracted section-plane ray hits are diagnostic points at the exposed cut.
  // This is NOT a full 3D caustic projection or a light source in the scene.
  const caustics=new THREE.Points(new THREE.BufferGeometry(),new THREE.PointsMaterial({color:0xccf5cf,size:.09,transparent:true,opacity:.7,depthWrite:false,blending:THREE.AdditiveBlending,vertexColors:true}));
  shell.frustumCulled=cut.frustumCulled=spray.frustumCulled=caustics.frustumCulled=false;cut.renderOrder=2;caustics.renderOrder=3;group.add(shell,cut,spray,caustics);scene.add(group);
  let disposed=false,elapsed=Infinity,lastSpraySerial=0,lastSurface=null,lastOptics=null;
  function setSettings(patch={}){Object.assign(look,patch);shellMaterial.transmission=clamp(look.refraction,0,1)*.86;shellMaterial.attenuationColor.set(look.pondColor);shellMaterial.attenuationDistance=Math.max(.08,look.clarity);shellMaterial.thickness=domain.fluid.thickness*.5;cutMaterial.opacity=clamp(.9-look.clarity*.07,.45,.9);base.set(look.pondColor);caustics.material.opacity=clamp(look.caustics*.42,0,1);caustics.visible=look.caustics>0;elapsed=Infinity;}
  function refresh(){if(disposed)return;const f=domain.fluid,surface=reconstructSurface(f,{detail:look.detail});lastSurface=surface;const mesh=extrudeSurface(surface,{cell:f.cell,thickness:f.thickness,left:domain.left,top:domain.top}),parts=[{p:[],n:[],c:[]},{p:[],n:[],c:[]}];
    for(let i=0;i<mesh.positions.length;i+=9){const part=parts[Math.abs(mesh.normals[i+2])>.5?1:0];for(let j=i;j<i+9;j+=3){const p=mesh.positions,n=mesh.normals,[x,y]=domain.toGrid(p[j],p[j+1]),sample=effects.sample(x,y),foam=clamp(sample.foam*look.foam*(part===parts[0]?1:.24),0,1);color.copy(base).lerp(mudColor,sample.sediment*.7).lerp(foamColor,foam);part.p.push(p[j],p[j+1],p[j+2]);part.n.push(n[j],n[j+1],n[j+2]);part.c.push(color.r,color.g,color.b);}}
    replaceGeometry(shell,meshGeometry(parts[0].p,parts[0].n,parts[0].c));replaceGeometry(cut,meshGeometry(parts[1].p,parts[1].n,parts[1].c));
    lastOptics=look.caustics>0?traceCaustics(surface,domain,{lightX:look.lightX,lightY:look.lightY}):{lit:0,hits:[]};const positions=[],colors=[];
    for(const hit of lastOptics.hits){const [x,y]=domain.toWorld(hit.x,hit.y),v=clamp(hit.energy,0,1);positions.push(x,y,f.thickness/2+.004);colors.push(v,v,v);}
    const lightGeo=new THREE.BufferGeometry();lightGeo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));lightGeo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));replaceGeometry(caustics,lightGeo);elapsed=0;
  }
  function updateSpray(){const positions=[];for(const p of effects.spray){const [x,y]=domain.toWorld(p.x,p.y);positions.push(x,y,p.z);}const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));replaceGeometry(spray,geometry);}
  setSettings();refresh();
  return {group,shell,cut,spray,caustics,effects,settings:look,setSettings,refresh,get surface(){return lastSurface;},get optics(){return lastOptics;},
    // Host calls this at each fixed step, AFTER domain.step. Do not call it a
    // second time if effects are already advanced by a different consumer.
    stepEffects(dt){if(disposed)return;effects.step(dt);if(onImpact&&effects.serial!==lastSpraySerial){lastSpraySerial=effects.serial;const p=effects.spray.at(-1);if(p){const [x,y]=domain.toWorld(p.x,p.y);onImpact({x,y,z:p.z});}}},
    update(dt){if(disposed)return;if(!Number.isFinite(dt)||dt<0)throw Error('Invalid view dt');elapsed+=dt;if(elapsed>=1/look.refreshHz)refresh();updateSpray();},
    dispose(){if(disposed)return;disposed=true;for(const m of [shell,cut,spray,caustics]){m.geometry.dispose();m.material.dispose();}group.removeFromParent();}
  };
}
