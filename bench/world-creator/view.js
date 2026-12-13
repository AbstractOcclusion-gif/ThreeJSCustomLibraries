import * as THREE from 'three';
import {createBasicStage} from '../../src/stage/index.js';
import {proceduralSky} from '../../src/water/index.js';
import {createRocks,ROCK_DEFAULTS} from '../../src/rocks/index.js';
import {createAssetRegistry} from '../../src/worldkit/index.js';
import {createSectionGround} from '../water-section/scene.js';
import {createSectionView} from '../water-section/section-view.js';
import {createFloodView} from '../water-section/flood-view.js';
import {createFall} from '../water-section/fall.js';
import {createBenchPondSettings,waterMaterialControls,pondWindControls} from '../water/controls.js';
import {stageControls} from '../kit/controls.js';
import {createBenchPanel} from '../panel.js';
const LOOK=Object.freeze({fov:33,elevation:.12,frameHeight:8,margin:1.12,pixelRatio:1.25,rockColor:0x858573});
export function createWorldView(host,appearance) {
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,LOOK.pixelRatio));renderer.toneMapping=THREE.ACESFilmicToneMapping;
  host.append(renderer.domElement);
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(LOOK.fov,1,.1,500);
  const stage=createBasicStage({scene,ground:false}),sky=proceduralSky();
  const settings={...createBenchPondSettings(),godRays:0,bankFoam:.12,planarReflection:{...createBenchPondSettings().planarReflection,on:false}};
  const gui=createBenchPanel('Appearance');appearance.append(gui.domElement);gui.domElement.classList.remove('autoPlace');
  stageControls(gui,stage,{wind:false,onChange:()=>sky.setEnvironment(stage.environment)}).apply();
  waterMaterialControls(gui.addFolder('Water'),settings);pondWindControls(gui.addFolder('Wind ripples'),settings.windWaves);gui.close();
  const library=createAssetRegistry(),rockMaterial=new THREE.MeshStandardMaterial({color:LOOK.rockColor,roughness:.9});
  library.register({id:'nature.rock',label:'Procedural rock',category:'Nature',defaults:{...ROCK_DEFAULTS,environment:'woodland',mode:'boulder'},create:(params)=>createRocks({...params,material:rockMaterial})});
  let current=null,pan=.5,zoom=1,time=0;
  const ray=new THREE.Raycaster(),plane=new THREE.Plane(new THREE.Vector3(0,0,1),0),hit=new THREE.Vector3();
  function frame() {
    const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;
    if(current){const {doc}=current,[left,right]=doc.bounds.x,[bottom,top]=doc.bounds.y,half=Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
      const height=Math.max(LOOK.frameHeight,top-bottom)*LOOK.margin,span=right-left;
      const distance=Math.max(height/(2*half),span/(2*half*camera.aspect))*LOOK.margin/zoom;
      const center=left+pan*span,y=(bottom+top)/2;
      camera.position.set(center,y+distance*LOOK.elevation,distance+doc.settings.thickness/2);
      camera.lookAt(center,y,0);
    }
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
  }
  const resize=new ResizeObserver(frame);resize.observe(host);
  function disposeCurrent(c) {if(!c)return;for(const f of c.falls)f.dispose();c.flood?.dispose();c.water?.dispose();for(const a of c.assets)a.dispose();c.ground?.dispose();}
  function replace(runtime,doc) {
    const c={doc,runtime,assets:[],falls:[],ground:null,water:null,flood:null};
    const z=[-doc.settings.thickness/2,doc.settings.thickness/2],section={x:doc.bounds.x,z,bottom:doc.bounds.y[0]-25,far:-45,columns:runtime.soil.size[0]};
    // Reuse the water-section bench's field-based cut renderer and shared inland water.
    try{
      c.ground=createSectionGround(scene,runtime.soil,{section,land:runtime.heightAt});
      if(runtime.drawParts.length){
        c.water=createSectionView({renderer,scene,camera,sky,basins:runtime.drawParts,z,cell:doc.settings.cell});
        const views=c.water.views,stored=[...runtime.water.basins,...runtime.water.seas];
        c.flood=createFloodView({scene,flood:runtime.flood,soil:runtime.soil,basins:stored,views,z,gravity:doc.settings.gravity});
        for(const spill of runtime.water.spills)c.falls.push(createFall({scene,spill,z,pool:views.find(v=>v.basin===spill.to),gravity:doc.settings.gravity}));
      }
      for(const asset of doc.objects){const a=library.instantiate(asset,{runtime,scene});a.group.position.set(...asset.position);scene.add(a.group);c.assets.push(a);}
    }catch(error){disposeCurrent(c);throw error;}
    disposeCurrent(current);current=c;time=0;plane.constant=-z[1];frame();
  }
  return {renderer,library,replace,
    setCamera(p,z){pan=p;zoom=z;frame();},
    pick(event){const r=renderer.domElement.getBoundingClientRect();ray.setFromCamera({x:2*(event.clientX-r.left)/r.width-1,y:1-2*(event.clientY-r.top)/r.height},camera);return ray.ray.intersectPlane(plane,hit)?[hit.x,hit.y]:null;},
    reshape(){current.ground.refresh();current.water?.reshape();},
    splash(x){const v=current.water?.views.find(v=>v.contains(x));if(v)v.ripples.splash(x,0,.7);},
    render(dt){if(!current)return;time+=dt;stage.update(camera);current.flood?.update(dt);for(const f of current.falls)f.update(dt);current.water?.update(dt,settings.rippleStrength);current.water?.render(time,{...settings,waveTime:time});renderer.render(scene,camera);},
    dispose(){resize.disconnect();disposeCurrent(current);gui.destroy();stage.dispose();rockMaterial.dispose();renderer.dispose();renderer.domElement.remove();}
  };
}
