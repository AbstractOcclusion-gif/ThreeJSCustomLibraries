import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {lights} from '../botany/studio.js';
import {stoneFloor} from '../rocks/study/main.js';

// One camera in metres, from seed filaments to rows of hedges.
export function studioStage(host,invalidate){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(33,1,.00025,300);
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true});
  renderer.setPixelRatio(Math.min(1.45,devicePixelRatio));
  renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  host.prepend(renderer.domElement);
  const orbit=new OrbitControls(camera,renderer.domElement);
  orbit.enablePan=false;orbit.autoRotateSpeed=1.35;
  orbit.addEventListener('change',invalidate);
  const key=new T.DirectionalLight(),fill=new T.DirectionalLight(),sky=new T.HemisphereLight(0xfffbe9,0x829277);
  fill.position.set(1,2,-3);key.castShadow=true;
  key.shadow.mapSize.set(1024,1024);key.shadow.bias=-.00036;
  const ground=stoneFloor(),stone=ground.material,shadow=new T.ShadowMaterial({opacity:.34,depthWrite:false});
  scene.add(key,key.target,fill,sky,ground);
  function illuminate(object,look){
    const [dir,color,power,rim,intensity,ambient,bg]=lights[look.light];
    host.style.setProperty('--glow',bg);
    key.color.set(color);key.intensity=power;fill.color.set(rim);fill.intensity=intensity;sky.intensity=ambient;
    const centre=object.bounds.getCenter(new T.Vector3()),radius=object.bounds.getSize(new T.Vector3()).length()*.54;
    key.target.position.copy(centre);key.position.set(...dir).normalize().multiplyScalar(2*radius).add(centre);
    Object.assign(key.shadow.camera,{left:-radius,right:radius,top:radius,bottom:-radius,near:radius*.5,far:radius*3.5});
    key.shadow.camera.updateProjectionMatrix();key.shadow.normalBias=.001*radius;
    ground.visible=!!object.ground&&!look.wire;
    ground.material=object.ground==='stone'?stone:shadow;
    ground.scale.setScalar(radius*(object.ground==='stone'?1.9:3));
    ground.position.set(centre.x,object.ground==='stone'?0:-.012,centre.z);
    renderer.shadowMap.needsUpdate=true;
  }
  let framedDistance;
  function frame(object,track=false){
    const {dir,centre,radius,width=radius,points,distance,fit=1}=object.frame();
    dir.normalize();
    const slope=Math.tan(T.MathUtils.degToRad(camera.fov*.5));
    let range=distance?distance*Math.max(1,fit/camera.aspect):Math.max(radius,width/camera.aspect)/slope;
    if(points){
      const x=new T.Vector3().crossVectors(camera.up,dir).normalize(),y=new T.Vector3().crossVectors(dir,x),v=new T.Vector3();
      range=0;
      for(let i=0;i<points.length;i+=3){
        v.fromArray(points,i).sub(centre);
        range=Math.max(range,v.dot(dir)+1.16*Math.max(Math.abs(v.dot(x))/camera.aspect,Math.abs(v.dot(y)))/slope);
      }
    }
    const size=object.bounds.getSize(new T.Vector3()).length();
    camera.near=Math.max(.00005,Math.min(.01,range*.001));
    orbit.maxPolarAngle=object.ground||object.aboveGround?Math.PI*.492:Math.PI;
    orbit.minDistance=range*.035;orbit.maxDistance=Math.max(2,range*6,size*3);
    camera.far=orbit.maxDistance+size*3;
    camera.updateProjectionMatrix();
    if(track&&framedDistance){
      // Move the focal point and preserve user orbit and relative pinch zoom.
      camera.position.sub(orbit.target).multiplyScalar(range/framedDistance).add(centre);
    }else camera.position.copy(centre).addScaledVector(dir,range);
    framedDistance=range;
    orbit.target.copy(centre);
    if(!track)orbit.update();
    else camera.lookAt(centre);
  }
  function resize(){
    const w=host.clientWidth,h=host.clientHeight;
    if(!w||!h)return;
    camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);
  }
  resize();
  return {scene,orbit,camera,renderer,frame,illuminate,resize,
    render(object,wire){
      object.root.traverseVisible(node=>{
        if(node.isMesh&&node.material.isShaderMaterial)node.visible=!wire;
        else if(node.isMesh)node.material.wireframe=wire;
      });
      object.beforeRender?.(renderer,camera,key);
      renderer.render(scene,camera);
    },
    dispose(){
      orbit.dispose();key.shadow.dispose();shadow.dispose();stone.dispose();ground.geometry.dispose();renderer.dispose();
    }
  };
}
