import {DataTexture, LinearFilter, RedFormat, Vector2, Vector3} from 'three';
import {direction,RADIUS} from '../navigation.js';

// A geographically fixed cache of mapped structures. Use a normalized
// substitution for some of the atlas light instead of adding duplicate energy.
const SIDE=32, STEP_M=320, UPDATE_SECONDS=.65;
export function townField(){
  const data=new Uint8Array(SIDE*SIDE), count=new Float32Array(data.length);
  const texture=new DataTexture(data,SIDE,SIDE,RedFormat);
  texture.minFilter=texture.magFilter=LinearFilter;
  texture.needsUpdate=true;
  const centre=new Vector2(), delta=new Vector3();
  let age=Infinity, populated=false, lastStream;
  return {texture,centre,dispose:()=>texture.dispose(),
    pause(){lastStream=null;},
    update(s,frame,dt){
      const stream=s.plane?.stream;
      if(!stream?.pages){lastStream=null;return false;}
      age+=dt;
      if(stream===lastStream&&age<UPDATE_SECONDS&&centre.distanceTo(frame.centre)<STEP_M)return populated;
      const x=Math.round(frame.centre.x/STEP_M),y=Math.round(frame.centre.y/STEP_M);
      const ox=x-Math.round(centre.x/STEP_M),oy=y-Math.round(centre.y/STEP_M);
      centre.set(x*STEP_M,y*STEP_M);
      age=0;
      count.fill(0);
      for(const page of stream.pages.values()){
        const lamps=page.map?.lights;
        if(!lamps?.length)continue;
        delta.subVectors(direction(page.lat,page.lon),s.up).multiplyScalar(RADIUS*1000);
        const a=SIDE/2+(delta.dot(frame.east)+frame.centre.x-centre.x)/STEP_M;
        const b=SIDE/2+(delta.dot(frame.south)+frame.centre.y-centre.y)/STEP_M;
        const stride=Math.ceil(lamps.length/1024);
        for(let i=0;i<lamps.length;i+=stride*2){
          const u=Math.floor(a+(lamps[i]-.5)*page.span/STEP_M),v=Math.floor(b+(lamps[i+1]-.5)*page.span/STEP_M);
          if(u>=0&&u<SIDE&&v>=0&&v<SIDE)count[u+v*SIDE]+=stride;
        }
      }
      populated=false;
      // Traverse toward the old origin to read the old neighbourhood in place.
      for(let index=0;index<data.length;index++){
        const i=oy*SIDE+ox>=0?index:data.length-1-index;
        const u=i%SIDE,v=Math.floor(i/SIDE);
        const old=stream===lastStream&&u+ox>=0&&u+ox<SIDE&&v+oy>=0&&v+oy<SIDE?data[i+ox+oy*SIDE]:0;
        let sum=0;
        for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
          if(u+k>=0&&u+k<SIDE&&v+j>=0&&v+j<SIDE)sum+=count[i+k+j*SIDE]*(2-Math.abs(j))*(2-Math.abs(k));
        }
        data[i]=Math.floor(old*.63+94*(1-Math.exp(-sum/240)));
        if(data[i])populated=true;
      }
      lastStream=stream;
      texture.needsUpdate=true;
      return populated;
    }};
}

// Night imagery is stored in display RGB. Reject the blue sea before the
// nonlinear conversion. A wider footprint at altitude suppresses street detail.
export const glowGLSL=`
uniform float cityGlow;
vec3 upwardGlow(vec3 point,float km,float opacity,float above,float localDensity){
 vec3 n=normalize(point);
 vec2 uv=vec2(atan(n.y,n.x)/6.28318530718+.5,.5-asin(clamp(n.z,-1.,1.))/3.14159265359);
 vec3 light=textureLod(nightMap,uv,.12+.57*above+.42*smoothstep(.5,4.,km)).rgb;
 float source=max(0.,dot(light.rg,vec2(.65,.35))-.105);
 float flux=mix(source*source,localDensity,.36*localDensity);
 float through=mix(.34+.66*opacity,.08+.92*(1.-opacity),above);
 float lift=1./(1.+.38*max(.0,km));
 return vec3(1.,.49,.18)*(.39*cityGlow*flux*through*lift);
}
`;
export const nearbyGlowGLSL=`
uniform sampler2D nightMap,townLights;
uniform vec3 upGlow,rightGlow,topGlow,forwardGlow,eastGlow,southGlow;
uniform float heightGlow,nightGlow;
uniform vec2 townDelta;
uniform bool mappedGlow;
${glowGLSL}
vec3 bankGlow(vec3 ray,float distanceKm,float opacity){
 if(opacity<.003)return vec3(0.);
 vec3 offset=ray*distanceKm;
 vec3 hitPoint=upGlow*(6371.+heightGlow)+offset;
 float km=max(.025,length(hitPoint)-6371.);
 float above=smoothstep(-.4,.85,heightGlow-km);
 float localDensity=0.;
 if(mappedGlow && distanceKm<8.){
   vec2 uv=(townDelta+1000.*vec2(dot(offset,eastGlow),dot(offset,southGlow)))/${SIDE*STEP_M}.;
   if(max(abs(uv.x),abs(uv.y))<.5)
      localDensity=textureLod(townLights,.5+uv,0.).r*(1.-smoothstep(.34,.48,max(abs(uv.x),abs(uv.y))));
 }
 float embedded=mix(.38,1.,smoothstep(.06,.68,distanceKm));
 return embedded*nightGlow*opacity*upwardGlow(hitPoint,km,opacity,above,localDensity);
}
`;
