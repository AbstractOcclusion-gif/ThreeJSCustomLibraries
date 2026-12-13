import * as THREE from 'three';
import {createBasicStage} from '../../src/stage/index.js';
import {proceduralSky} from '../../src/water/index.js';
import {createWorldLibrary} from './library.js';
import {createWorldComposition} from './composition.js';
import {createCritter,CRITTER_DEFAULTS} from '../water-section/critter.js';
import {createSectionProbes} from '../water-section/probes.js';
import {createCritterInput} from '../water-section/input.js';
import {critterControls} from '../water-section/controls.js';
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
  const assets=createWorldLibrary(stage),library=assets.registry;
  let current=null,pan=.5,zoom=1,time=0,follow=null,playInput=null,playPanel=null,followX=null,followY=null;
  const FOLLOW=Object.freeze({zoom:2.4,response:5,lookAhead:.65,digInterval:.12});
  let digClock=0,lastWidth=0,lastHeight=0;
  const ray=new THREE.Raycaster(),plane=new THREE.Plane(new THREE.Vector3(0,0,1),0),hit=new THREE.Vector3();
  function frame() {
    const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);if(w!==lastWidth||h!==lastHeight){renderer.setSize(w,h,false);lastWidth=w;lastHeight=h;}camera.aspect=w/h;
    if(current){const {doc}=current,[left,right]=doc.bounds.x,[bottom,top]=doc.bounds.y,half=Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
      const height=Math.max(LOOK.frameHeight,top-bottom)*LOOK.margin,span=right-left;
      const distance=follow?Math.max(LOOK.frameHeight/(2*half),LOOK.frameHeight/(2*half*camera.aspect))/FOLLOW.zoom*LOOK.margin:Math.max(height/(2*half),span/(2*half*camera.aspect))*LOOK.margin/zoom;
      const center=follow?followX:left+pan*span,y=follow?followY:(bottom+top)/2;
      camera.position.set(center,y+distance*LOOK.elevation,distance+doc.settings.thickness/2);
      camera.lookAt(center,y,0);
    }
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
  }
  const resize=new ResizeObserver(frame);resize.observe(host);
  function disposeCurrent(c) {if(!c)return;for(const f of c.falls)f.dispose();c.flood?.dispose();c.water?.dispose();for(const a of c.assets)a.dispose();c.ground?.dispose();c.composition?.dispose();}
  function stopTraversal(){playInput?.dispose();playInput=null;playPanel?.destroy();playPanel=null;follow?.dispose();follow=null;followX=followY=null;digClock=0;frame();}
  function replace(runtime,doc) {
    const c={doc,runtime,assets:[],falls:[],ground:null,water:null,flood:null,composition:null};
    const z=[-doc.settings.thickness/2,doc.settings.thickness/2],section={x:doc.bounds.x,z,bottom:doc.bounds.y[0]-25,far:-45,columns:runtime.soil.size[0]};
    // Reuse the water-section bench's field-based cut renderer and shared inland water.
    try{
      c.composition=createWorldComposition(scene,stage,runtime,doc);
      c.ground=createSectionGround(scene,runtime.soil,{section,land:runtime.heightAt,palette:c.composition.palette,maps:c.composition.groundMaps});
      if(runtime.drawParts.length){
        c.water=createSectionView({renderer,scene,camera,sky,basins:runtime.drawParts,z,cell:doc.settings.cell});
        const views=c.water.views,stored=[...runtime.water.basins,...runtime.water.seas];
        c.flood=createFloodView({scene,flood:runtime.flood,soil:runtime.soil,basins:stored,views,z,gravity:doc.settings.gravity});
        for(const spill of runtime.water.spills)c.falls.push(createFall({scene,spill,z,pool:views.find(v=>v.basin===spill.to),gravity:doc.settings.gravity}));
      }
      for(const asset of doc.objects){const a=library.instantiate(asset,{runtime,scene});a.group.position.set(...asset.position);scene.add(a.group);c.assets.push(a);}
    }catch(error){disposeCurrent(c);throw error;}
    stopTraversal();disposeCurrent(current);current=c;scene.fog=c.composition.fog;time=0;plane.constant=-z[1];frame();
  }
  return {renderer,library,replace,prepareModels:assets.prepare,
    setCamera(p,z){pan=p;zoom=z;frame();},
    startTraversal(){
      if(follow)return;
      const {runtime,doc,ground,water}=current,[left,right]=doc.bounds.x,[bottom,top]=doc.bounds.y;
      const startX=left+(right-left)*.13,startY=Math.min(top-.4,runtime.bed.bedAt(startX)+CRITTER_DEFAULTS.radius+.4);
      const views=water?.views??[],z=[-doc.settings.thickness/2,doc.settings.thickness/2];
      const probes=createSectionProbes({views,z,rippleStrength:()=>settings.rippleStrength,sampleEnvironment:runtime.sample});
      const platforms=current.assets.flatMap(asset=>(asset.platforms??[]).map(box=>({center:box.center.map((v,i)=>v+asset.group.position.getComponent(i)),half:box.half})));
      follow=createCritter({scene,ground:ground.surface,probes,gravity:doc.settings.gravity,start:[startX,startY],limits:{x:[left,right],y:bottom},platforms,jumpSpeed:4.5,
        onSplash:(v,x,z,strength)=>v.ripples.splash(x,z,strength),currentAt:x=>{const p=runtime.sample(x,follow.position.y);return p.flow??0;}});
      followX=startX;followY=startY;playInput=createCritterInput(follow,{jump:true});playPanel=critterControls(gui,follow);playPanel.close();frame();
    },
    stopTraversal,
    updateInput(){playInput?.update();},
    stepTraversal(dt){
      if(!follow)return;
      const {runtime,doc}=current;digClock-=dt;
      if(follow.drive.dig&&digClock<=0){
        const {x,y}=follow.position,r=doc.settings.digRadius,dx=follow.drive.x,dy=follow.drive.y;
        const atX=x+(dx||(!dy?1:0))*(r*.75),atY=y+dy*r*.75;
        const [left,right]=doc.bounds.x,[bottom,top]=doc.bounds.y;
        if(atX-r>left&&atX+r<right&&atY-r>bottom&&atY+r<top&&runtime.dig(atX,atY,r)){this.reshape();}
        digClock=FOLLOW.digInterval;
      }
      follow.step(dt);
    },
    pick(event){const r=renderer.domElement.getBoundingClientRect();ray.setFromCamera({x:2*(event.clientX-r.left)/r.width-1,y:1-2*(event.clientY-r.top)/r.height},camera);return ray.ray.intersectPlane(plane,hit)?[hit.x,hit.y]:null;},
    reshape(){current.ground.refresh();current.water?.reshape();follow?.setGround(current.ground.surface);},
    splash(x){const v=current.water?.views.find(v=>v.contains(x));if(v)v.ripples.splash(x,0,.7);},
    render(dt){if(!current)return;time+=dt;if(follow){follow.update();const t=1-Math.exp(-dt*FOLLOW.response);followX+=(follow.position.x+follow.drive.x*FOLLOW.lookAhead-followX)*t;followY+=(follow.position.y-followY)*t;frame();}stage.update(camera);current.composition?.update(dt,camera);for(const asset of current.assets)asset.update?.(dt);current.flood?.update(dt);for(const f of current.falls)f.update(dt);current.water?.update(dt,settings.rippleStrength);current.water?.render(time,{...settings,waveTime:time});renderer.render(scene,camera);},
    dispose(){resize.disconnect();stopTraversal();disposeCurrent(current);gui.destroy();stage.dispose();assets.dispose();renderer.dispose();renderer.domElement.remove();}
  };
}
