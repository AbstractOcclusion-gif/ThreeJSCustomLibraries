import {DataTexture, LinearFilter, MathUtils, Vector2, Vector3, Vector4} from 'three';
import {RADIUS} from '../navigation.js';
import {RULES} from './regime.js';

const SIDE = 40, CELL_M = 225, SPAN_M = SIDE * CELL_M, ROWS = 2;
const {clamp, smoothstep} = MathUtils;
// Cache local relief independently of changing atmospheric conditions. Height
// is a pair of linearly filtered bytes (1/8 m). R is shelter, B is exposure.
export function shelter(h, a, b, c, d) {
  const rim = (a+b+c+d)*.25-h;
  const grade = Math.hypot(a-b,c-d)/(CELL_M*4);
  return (.39+.61*smoothstep(rim,-16,48))*(1-smoothstep(0.08,.38,grade));
}
export function bankClimate(spread, wet, wind, sun) {
  const moisture=Number.isFinite(spread) ? 1-smoothstep(spread,...RULES.mistSpread) : wet;
  return (.26+.74*moisture)*(1-.81*smoothstep(wind,3,14))*(1-.91*smoothstep(sun,.15,.54));
}
export function basinField(ground,frame) {
  const bytes=new Uint8Array(SIDE*SIDE*4), old=new Uint8Array(bytes.length), heights=new Float32Array(SIDE*SIDE);
  const texture=new DataTexture(bytes,SIDE,SIDE);
  texture.minFilter=texture.magFilter=LinearFilter;
  texture.needsUpdate=true;
  const centre=new Vector2(), pending=new Vector2(), up=new Vector3(), east=new Vector3(), south=new Vector3();
  const tap=new Vector3(), uniforms={
    zoneMap:{value:texture},zoneSteps:{value:0},zoneSigma:{value:0},
    mistGrid:{value:new Vector4()}, mistClimate:{value:new Vector4()},
    volumeMist:{value:0},
  };
  let row=0,ready=false,age=0,fade=0,lo=0,hi=0;
  function publish(sun) {
    const sx=Math.round(3*sun.x),sy=Math.round(3*sun.z);
    const at=(x,y)=>heights[clamp(y,0,SIDE-1)*SIDE+clamp(x,0,SIDE-1)];
    const ox=Math.round((pending.x-centre.x)/CELL_M),oy=Math.round((pending.y-centre.y)/CELL_M);
    // Blend in overlapping cells even when a finer survey arrives.
    if(ready)old.set(bytes);
    lo=9000;hi=0;
    for(let y=0;y<SIDE;y++)for(let x=0;x<SIDE;x++){
      const i=4*(y*SIDE+x), j=4*((y+oy)*SIDE+x+ox);
      const blend=ready && x+ox>=0 && x+ox<SIDE && y+oy>=0 && y+oy<SIDE;
      const h=at(x,y), previous=blend?(old[j+1]*256+old[j+3])/8:h;
      const level=MathUtils.lerp(previous,h,.42);
      lo=Math.min(lo,level);hi=Math.max(hi,level);
      const code=Math.round(level*8);
      const pool=shelter(h,at(x-2,y),at(x+2,y),at(x,y-2),at(x,y+2));
      bytes[i]=Math.round(blend?MathUtils.lerp(old[j],255*pool,.42):255*pool);
      bytes[i+1]=code>>8;
      bytes[i+2]=Math.round(255*clamp((at(x+sx,y+sy)-h)/(3*CELL_M),0,1));
      bytes[i+3]=code&255;
    }
    centre.copy(pending);
    texture.needsUpdate=true;
    ready=true;
  }
  return {uniforms,dispose:()=>texture.dispose(),
    update(s,jump,dt,enabled,sun,climate,profile,manual,level) {
      if(jump || centre.distanceTo(frame.centre)>SPAN_M*.45 && ready) {
        row=0;ready=false;fade=0;
      }
      uniforms.zoneSteps.value=uniforms.zoneSigma.value=uniforms.volumeMist.value=0;
      if(!enabled || profile.x<=0 || s.km>6 || !manual && climate<.035)return;
      age+=dt;
      if(!row && (!ready || age>1.5 || centre.distanceTo(frame.centre)>CELL_M)){
        pending.copy(frame.centre).divideScalar(CELL_M).round().multiplyScalar(CELL_M);
        up.copy(s.up).addScaledVector(frame.east,(pending.x-frame.centre.x)/(RADIUS*1000))
          .addScaledVector(frame.south,(pending.y-frame.centre.y)/(RADIUS*1000));
        east.copy(frame.east);south.copy(frame.south);
        age=0;
      }
      if(row || age===0){
        const end=Math.min(SIDE,row+ROWS);
        for(;row<end;row++)for(let x=0;x<SIDE;x++){
          const scale=CELL_M/(RADIUS*1000);
          tap.copy(up).addScaledVector(east,(x+.5-SIDE/2)*scale)
            .addScaledVector(south,(row+.5-SIDE/2)*scale).normalize();
          heights[row*SIDE+x]=clamp(ground(tap)||0,0,8191);
        }
        if(row===SIDE){publish(sun);row=0;}
      }
      if(!ready)return;
      fade=Math.min(1,fade+dt*1.6);
      const share=fade*(1-smoothstep(s.km,4.5,6));
      uniforms.volumeMist.value=share;
      uniforms.mistGrid.value.set(centre.x,centre.y,lo,hi);
      uniforms.mistClimate.value.set(SPAN_M,manual?1:climate,manual?0:1,profile.y);
      uniforms.zoneSteps.value=level>1?16:level?12:9;
      uniforms.zoneSigma.value=profile.x*share*(manual?1.04:3.15);
    }};
}
