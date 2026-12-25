import {Group,MathUtils,Vector3} from 'three';
import {createPrecipitation} from '../../../src/weather/three/precipitation.js';
import {createGlassRain} from '../../demo-flyby/glass-rain.js';
import {stroke} from '../../demo-flyby/harbour-lightning.js';

const {smoothstep}=MathUtils;
const DROP_COUNT=960, INTERVAL_S=11.8;
export function rainReach(km,baseM) {
  return 1-smoothstep(km,baseM*.001+.38,baseM*.001+1.65);
}

// A diffuse in-cloud pulse. Keep it on simulation time, tied to the
// storm rather than the frame rate, and honour the local accessibility switch.
export function stormPulse(f,sky,enabled) {
  if(!enabled || !f?.stream || !f.started || f.orbit || sky.storm<.2)return 0;
  return stroke((f.time+4.3)%INTERVAL_S)*sky.storm*(1-smoothstep(f.eye.y,3000,6000));
}
export function aircraftWeather(scene,signal){
  const group=new Group(),env={wind:new Vector3()}, rig={position:new Vector3()};
  const rain=createPrecipitation(group,{count:DROP_COUNT,radius:19,height:25,floorHeight:-100});
  const meshes=group.children.slice();
  const glass=createGlassRain(group,meshes);
  scene.add(group);
  const lens=document.getElementById('bayLens');
  let prior=null;
  signal.addEventListener('abort',()=>{glass.dispose();rain.dispose();scene.remove(group)},{once:true});
  return (s,camera,dt,daylight)=>{
    const f=s.plane;
    if(f!==prior){glass.clear();prior=f;}
    group.visible=!!f.stream;
    if(!group.visible)return;
    const {sky}=s, reach=rainReach(s.km,sky.base);
    env.snow=(sky.weights.snowy||0)*reach;
    env.rain=sky.rain*(1-(sky.weights.snowy||0))*reach;
    env.daylight=daylight;
    const wind=sky.localWind;
    env.wind.set(wind?.x||0,0,wind?.y||0);
    rain.update(dt,env,camera.position);
    for(const mesh of meshes)if(mesh.visible){
      const u=mesh.material.uniforms;
      u.uVelocity.value.sub(f.sim.vel);
      u.uOffset.value.addScaledVector(f.sim.vel,-dt);
    }
    rig.quaternion=f.sim.q;
    // The cockpit surface is fitted to the Cessna model. Other aircraft
    // use the lens projection until they have calibrated windscreen points.
    glass.update(dt,camera,rig,!!(f.cabin&&!f.jet&&!f.hover),env.rain,lens.checked,daylight);
    f.glassWet=glass.visible;
    f.precipitation=rain.instanceCount;
  };
}
