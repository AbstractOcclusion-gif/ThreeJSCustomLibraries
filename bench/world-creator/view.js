import * as THREE from 'three';
import {createBasicStage} from '../../src/stage/index.js';
import {proceduralSky} from '../../src/water/sky-binding.js';
import {createWorldLibrary,createWorldPresentation} from '../../src/worldkit/three/index.js';
import {textureUrl} from './composition.js';
import {WORLD_SURFACES} from '../../src/worldkit/index.js';
import {createSurfaceContactTracker} from '../../src/worldkit/contact-tracker.js';
import {createFrozenBasins} from './frozen-basins.js';
import {createWindStreaks,createWindDebris} from '../../src/particles/wind.js';
import {SECTION_RIPPLES} from '../../src/worldkit/three/ripple-profile.js';
import {createCritter,CRITTER_DEFAULTS} from '../water-section/critter.js';
import {createSectionProbes} from '../water-section/probes.js';
import {createCritterInput} from '../water-section/input.js';
import {critterControls} from '../water-section/controls.js';
import {createBenchPondSettings,waterMaterialControls,pondWindControls} from '../water/controls.js';
import {stageControls} from '../kit/controls.js';
import {createBenchPanel} from '../panel.js';
const BALL_VOLUME=4/3*Math.PI*CRITTER_DEFAULTS.radius**3;   // m3 of the Explore creature's ball
const LOOK=Object.freeze({fov:33,elevation:.12,frameHeight:8,margin:1.12,pixelRatio:1.25,rockColor:0x858573});
export function createWorldView(host,appearance) {
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,LOOK.pixelRatio));renderer.toneMapping=THREE.ACESFilmicToneMapping;
  host.append(renderer.domElement);
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(LOOK.fov,1,.1,500);
  const stage=createBasicStage({scene,ground:false}),sky=proceduralSky();
  const windStreaks=createWindStreaks({THREE,group:scene}),windDebris=createWindDebris({THREE,group:scene}),windCenter=new THREE.Vector3();
  const pondPreset=createBenchPondSettings();
  const settings={...pondPreset,bankFoam:.12,planarReflection:{...pondPreset.planarReflection,on:false}};
  let waterOptics='per-basin',rippleMode='enhanced';
  const gui=createBenchPanel('Appearance');appearance.append(gui.domElement);gui.domElement.classList.remove('autoPlace');
  stageControls(gui,stage,{wind:false,onChange:()=>sky.setEnvironment(stage.environment)}).apply();
  waterMaterialControls(gui.addFolder('Water'),settings);pondWindControls(gui.addFolder('Wind ripples'),settings.windWaves);gui.close();
  const assets=createWorldLibrary(stage),library=assets.registry;
  let current=null,frozen=null,pan=.5,zoom=1,follow=null,playInput=null,playPanel=null,followX=null,followY=null;
  const FOLLOW=Object.freeze({zoom:2.4,response:5,lookAhead:.65,digInterval:.12});
  let digClock=0,lastWidth=0,lastHeight=0;
  const ray=new THREE.Raycaster(),plane=new THREE.Plane(new THREE.Vector3(0,0,1),0),hit=new THREE.Vector3();
  const waterPlane=new THREE.Plane(new THREE.Vector3(0,1,0),0),waterHit=new THREE.Vector3();
  const selectionBox=new THREE.BoxHelper(new THREE.Group(),0xffde87);selectionBox.visible=false;selectionBox.material.depthTest=false;selectionBox.renderOrder=100;scene.add(selectionBox);
  let selected='',zoneMarkers=null;
  function clearZones(){if(!zoneMarkers)return;zoneMarkers.removeFromParent();for(const line of zoneMarkers.children){line.geometry.dispose();line.material.dispose();}zoneMarkers=null;}
  function refreshZones(){clearZones();if(!current)return;zoneMarkers=new THREE.Group();const {doc,runtime,z}=current;for(const zone of doc.surfaceZones??[]){const points=[],count=Math.max(2,Math.ceil((zone.x[1]-zone.x[0])/doc.settings.cell));for(let i=0;i<=count;i++){const x=zone.x[0]+(zone.x[1]-zone.x[0])*i/count;points.push(new THREE.Vector3(x,runtime.bed.bedAt(x)+.035,z[1]+.025));}const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:WORLD_SURFACES[zone.material].color,depthTest:false}));line.renderOrder=99;zoneMarkers.add(line);}scene.add(zoneMarkers);}
  function objectAt(id){const i=current?.doc.objects.findIndex(o=>o.id===id)??-1;return i>=0?current.assets[i]:null;}
  function selectAsset(id){const asset=objectAt(id);selected=asset?id:'';selectionBox.visible=!!asset&&!follow;if(asset)selectionBox.setFromObject(asset.group);renderer.domElement.dataset.selectedAsset=selected;}
  function rayFrom(event){const r=renderer.domElement.getBoundingClientRect();ray.setFromCamera({x:2*(event.clientX-r.left)/r.width-1,y:1-2*(event.clientY-r.top)/r.height},camera);}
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
  function disposeCurrent(c) {c?.dispose();}
  function stopTraversal(){current?.runtime.displace?.('explore',0,0);frozen?.detach();playInput?.dispose();playInput=null;playPanel?.destroy();playPanel=null;follow?.dispose();follow=null;followX=followY=null;digClock=0;selectAsset(selected);frame();}
  function replace(runtime,doc) {
    const c=createWorldPresentation({scene,renderer,camera,stage,sky,library,runtime,doc,textureUrl,waterOptics,rippleMode});
    let nextIce;try{nextIce=createFrozenBasins({scene,runtime,doc});}catch(e){c.dispose();throw e;}
    stopTraversal();selectionBox.visible=false;disposeCurrent(current);frozen?.dispose();frozen=nextIce;current=c;stage.setWind(runtime.environment.windSpeed,runtime.environment.windHeading,0);scene.fog=c.composition.fog;plane.constant=-c.z[1];selectAsset(selected);refreshZones();frame();
  }
  return {renderer,library,replace,prepareModels:assets.prepare,
    setWaterQuality(mode){if(!['per-basin','shared'].includes(mode))throw Error('Invalid water quality');waterOptics=mode;settings.godRays=mode==='per-basin'?pondPreset.godRays:0;settings.caustics=pondPreset.caustics;settings.godHalf=true;gui.controllersRecursive().forEach(c=>c.updateDisplay());},
    get waterQuality(){return waterOptics;},
    get rippleMode(){return rippleMode;},
    setRippleMode(mode){if(!['enhanced','legacy'].includes(mode))throw Error('Invalid ripple mode');rippleMode=mode;},
    get activeRipples(){return current?.water?.views.filter(v=>v.ripples.active).length??0;},
    setCamera(p,z){pan=p;zoom=z;frame();},
    startTraversal(){
      if(follow)return;
      if(current?.experimental)throw Error('Explore is not yet supported by the experimental fluid backend');
      const {runtime,doc,ground}=current,[left,right]=doc.bounds.x,[bottom,top]=doc.bounds.y;
      const startX=left+(right-left)*.13,startY=Math.min(top-.4,runtime.bed.bedAt(startX)+CRITTER_DEFAULTS.radius+.4);
      const z=[-doc.settings.thickness/2,doc.settings.thickness/2];
      const probes=createSectionProbes({views:{find:test=>current.water?.views.find(test)},z,rippleStrength:()=>settings.rippleStrength,sampleEnvironment:runtime.sample});
      const platforms=current.assets.flatMap(asset=>(asset.platforms??[]).map(box=>({center:box.center.map((v,i)=>v+asset.group.position.getComponent(i)),half:box.half})));
      const tracker=createSurfaceContactTracker(contact=>runtime.queueSurfaceContact(contact));
      try{follow=createCritter({scene,ground:ground.surface,probes,gravity:doc.settings.gravity,start:[startX,startY],limits:{x:[left,right],y:bottom},platforms,jumpSpeed:4.5,surfaceAt:doc.environment||(doc.surfaceZones?.length??0)>0?(x,z)=>runtime.surfaceAt(x,z):null,
        onTerrainContact:(contact,dt,reset)=>tracker.update(contact,dt,reset),iceSupport:frozen,
        airForce:doc.environment?({x,y,z,velocity,mass,area})=>runtime.queryEnvironment(x,y,z).medium==='air'?runtime.airDragForce({velocity,mass,area}):null:null,
        wake:rippleMode==='enhanced'?SECTION_RIPPLES.wake:CRITTER_DEFAULTS.wake,
        onSplash:(v,x,z,strength,radius)=>{if(rippleMode==='enhanced'){v.ripples.splash(x,z,strength,radius);if(strength>.35)v.foamLayer.deposit(x,z,radius,SECTION_RIPPLES.impactFoam*strength);}else v.ripples.splash(x,z,strength);},currentAt:x=>{const p=runtime.sample(x,follow.position.y);return p.flow??0;}});
      followX=startX;followY=startY;playInput=createCritterInput(follow,{jump:true});playPanel=critterControls(gui,follow);playPanel.close();selectionBox.visible=false;frame();}catch(error){stopTraversal();throw error;}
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
      frozen?.sync();follow.step(dt);current.runtime.displace('explore',follow.position.x,follow.submerged*BALL_VOLUME);
    },
    pick(event,z=current?.z[1]??0){rayFrom(event);plane.constant=-z;return ray.ray.intersectPlane(plane,hit)?[hit.x,hit.y]:null;},
    pickAsset(event){if(!current)return null;rayFrom(event);const roots=new Map(current.assets.map((a,i)=>[a.group,current.doc.objects[i]]));for(const h of ray.intersectObjects([...roots.keys()],true)){let object=h.object;while(object&&!roots.has(object))object=object.parent;const asset=roots.get(object);if(asset)return {id:asset.id,position:[...asset.position]};}return null;},
    selectAsset,
    previewAsset(id,position){const asset=objectAt(id);if(!asset)return;asset.group.position.set(...position);asset.group.updateMatrixWorld(true);if(id===selected)selectionBox.setFromObject(asset.group);},
    flushTerrainContacts(){if(current?.runtime.flushSurfaceContacts()>0){this.reshape();return true;}return false;},
    breakIce(x){return frozen?.breakAt(x,0)??false;},
    iceReading(){return frozen?.reading??'';},
    reshape(){current.reshape();frozen?.sync();follow?.setGround(current.ground.surface);refreshZones();},
    surfaceReading(){if(!follow)return null;if(follow.onIce)return 'Frozen pond · ice support';const s=follow.contactSurface;return s?s.label+' · friction '+s.friction.toFixed(2):null;},
    // Pick the visible top first, or the cut face (mapped just inside the slab).
    // Reaches use their local level at the hit X; no new renderer or scene.
    pickWater(event){if(current?.experimental){rayFrom(event);const h=ray.intersectObjects([current.experimental.shell,current.experimental.cut],false)[0];return h?{x:h.point.x,y:h.point.y,z:h.point.z,distance:h.distance}:null;}if(!current?.water)return null;rayFrom(event);const half=current.doc.settings.thickness/2,margin=Math.min(.05,half*.1);let best=null;
      for(const v of current.water.views){waterPlane.constant=-v.basin.level;if(!ray.ray.intersectPlane(waterPlane,waterHit))continue;const x=waterHit.x,z=waterHit.z;if(Math.abs(z)>half||!v.contains(x))continue;if(Math.abs(waterHit.y-v.surfaceAt(x))>current.doc.settings.cell*2)continue;if(frozen?.supportsAt(x,z))continue;const distance=ray.ray.origin.distanceTo(waterHit);if(!best||distance<best.distance)best={x,z,distance};}
      plane.constant=-half;if(ray.ray.intersectPlane(plane,hit)){const v=current.water.views.find(v=>v.contains(hit.x)&&hit.y>=v.basin.bedAt(hit.x)&&hit.y<=v.surfaceAt(hit.x));const z=half-margin;if(v&&!frozen?.supportsAt(hit.x,z)){const distance=ray.ray.origin.distanceTo(hit);if(!best||distance<best.distance)best={x:hit.x,z,distance};}}
      return best;},
    splash(x,z=0,strength=1,y){if(current?.experimental)return Number.isFinite(y)&&(current.runtime.experimentalFluid.pools?.tap(x,y,z,strength)||current.runtime.splash(x,y,strength));const v=current.water?.views.find(v=>v.contains(x));if(!v||frozen?.supportsAt(x,z))return false;if(rippleMode==='enhanced')v.ripples.splash(x,z,SECTION_RIPPLES.tapStrength*strength,SECTION_RIPPLES.splashRadius);else v.ripples.splash(x,z,.7*strength);return true;},
    render(dt){if(!current)return;if(follow){follow.update();const t=1-Math.exp(-dt*FOLLOW.response);followX+=(follow.position.x+follow.drive.x*FOLLOW.lookAhead-followX)*t;followY+=(follow.position.y-followY)*t;frame();}frozen?.sync();stage.update(camera);windCenter.set(follow?followX:current.doc.bounds.x[0]+pan*(current.doc.bounds.x[1]-current.doc.bounds.x[0]),follow?followY:(current.doc.bounds.y[0]+current.doc.bounds.y[1])/2,0);windStreaks.update(dt,stage.environment,windCenter);windDebris.update(dt,stage.environment,windCenter);current.update(dt,settings.rippleStrength);current.renderWater(settings);const temporal=current.runtime.experimentalFluid?.temporalRender;if(temporal)temporal(scene,camera,dt);else renderer.render(scene,camera);},
    dispose(){resize.disconnect();stopTraversal();disposeCurrent(current);frozen?.dispose();clearZones();windStreaks.dispose();windDebris.dispose();selectionBox.removeFromParent();selectionBox.geometry.dispose();selectionBox.material.dispose();gui.destroy();stage.dispose();assets.dispose();renderer.dispose();renderer.domElement.remove();}
  };
}
