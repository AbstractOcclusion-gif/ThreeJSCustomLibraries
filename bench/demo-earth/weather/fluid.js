// A forced, rotating two-dimensional layer. East and north velocities are
// in grid cells per six hours. Vapour and condensate are relative amounts.
// We prescribe the pressure centres and background jets, then transport
// velocity and water with a semi-Lagrangian backtrace. No archived wind
// vectors receive a second Coriolis correction.
import {DataTexture,LinearFilter,RepeatWrapping} from 'three';

export const WIDTH=160, HEIGHT=80, STEPS=4;
// One grid cell per six-hour step, expressed in east/north metres per second.
export const CELL_SPEED=40030000/WIDTH/(86400/STEPS);
// RGBA8 endpoints. The second strip stores signed east/north velocity.
export const WIND_SCALE=32, WIND_ZERO=128;
const AREA=WIDTH*HEIGHT, TAU=2*Math.PI, YEAR=365*STEPS, BLOCK=5*STEPS;
const WIND_OFFSET=4*AREA; // bytes in the water/lift strip
const clamp=t=>Math.max(0,Math.min(1,t));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>clamp(t)**2*(3-2*clamp(t));
const mod=(x,n)=>x-n*Math.floor(x/n);
const lat=Float32Array.from({length:HEIGHT},(_,i)=>(i+.5)/HEIGHT*Math.PI-Math.PI/2);
const scale=lat.map(v=>Math.max(.26,Math.cos(v)));
const belt=lat.map(v=>smooth((Math.abs(v)-.22)/.4));
const polar=lat.map(v=>smooth((1.51-Math.abs(v))/.35));

// Tangential and cross-isobar flow in local east/north axes. On the east
// side of a northern low the tangential velocity is northward.
export function circulation(dx,dy,sinLatitude,pressure) {
  const turn=-pressure*Math.max(-1,Math.min(1,2*sinLatitude));
  const cross=.21*pressure;
  return [dx*cross-dy*turn,dy*cross+dx*turn];
}

// Four travelling waves in each storm track, with independent life cycles.
// All frequencies complete integer turns in a year.
export function centres(step) {
  const y=TAU*mod(step,YEAR)/YEAR, out=[];
  for(const sign of [1,-1]){
    const phase=sign>0 ? 0 : .49;
    const drift=(sign>0?7:9)*y+phase;
    for(let i=0;i<8;i++){
      const high=i%2, a=i*TAU/8, life=(22+i)*y+3*a+phase;
      const lon=drift+a+.07*Math.sin(life);
      const phi=sign*((high?.60:.79)+.14*Math.sin(2*a+5*y+phase))+.06*Math.sin(y-1.3);
      out.push({x:mod(lon/TAU+.5,1)*WIDTH-.5,y:(phi/Math.PI+.5)*HEIGHT-.5,
        radius:high?7.3:5.7, pressure:(high?.32:-.72)*(.76+.24*Math.cos(life)),
        sign,high,phase:life});
    }
  }
  return out;
}

function fields() {
  const layer=()=>new Float32Array(AREA);
  return {u:layer(),v:layer(),vapour:layer(),cloud:layer()};
}
function forcing(w,step) {
  const y=TAU*mod(step,YEAR)/YEAR;
  for(let j=0;j<HEIGHT;j++){
    const dx=mix(-.57,1.02,belt[j])*polar[j];
    const start=j*WIDTH;
    w.u.fill(dx,start,start+WIDTH);
    w.v.fill(0,start,start+WIDTH);
    w.lift.fill(0,start,start+WIDTH);
  }
  for(const c of centres(step)){
    const extent=c.radius*1.95;
    for(let j=Math.max(0,Math.ceil(c.y-extent));j<=Math.min(HEIGHT-1,c.y+extent);j++){
      const dy=j-c.y, sin=Math.sin(lat[j]), stretch=scale[j];
      for(let x=Math.ceil(c.x-extent/stretch);x<=c.x+extent/stretch;x++){
        const dx=(x-c.x)*stretch;
        const r2=(dx*dx+dy*dy)/(c.radius*c.radius);
        if(r2>=3.8)continue;
        const k=j*WIDTH+mod(x,WIDTH);
        const strength=c.pressure*Math.exp(-.86*r2)*smooth((3.8-r2)*.7);
        const [u,v]=circulation(dx,dy,sin,strength);
        w.u[k]+=polar[j]*u;
        w.v[k]+=polar[j]*v;
        // A frontal band feeds moist air on one side of the low.
        const band=(dx*.7+c.sign*dy*.54)/c.radius+.4*Math.sin(c.phase);
        w.lift[k]-=strength*(.38+1.6*Math.exp(-band*band*9));
      }
    }
  }
  // The convergence belt migrates with the seasons.
  for(let x=0;x<WIDTH;x++){
    const a=TAU*(x+.5)/WIDTH;
    const equator=HEIGHT*.5+4*Math.sin(y-1.3)+1.4*Math.cos(4*a+7*y);
    for(let j=27;j<53;j++){
      const k=j*WIDTH+x, dy=(j-equator)*.31;
      w.lift[k]+=.44*Math.exp(-dy*dy)*(.65+.35*Math.sin(9*a+34*y));
    }
  }
}
function sample(f,a,b,du,dv) {
  const c=a%WIDTH===WIDTH-1?a-WIDTH+1:a+1;
  return mix(mix(f[a],f[c],du),mix(f[b],f[c+WIDTH],du),dv);
}

function parcel() {
  let prev=fields(), next=fields();
  return {
    reset(w,seed) {
      prev.u.set(w.u);prev.v.set(w.v);
      prev.vapour.set(seed);prev.cloud.set(seed);
    },
    step(w,seed) {
      for(let j=0,k=0;j<HEIGHT;j++)for(let i=0;i<WIDTH;i++,k++){
        const x=mod(i-prev.u[k]/scale[j],WIDTH);
        const y=Math.min(HEIGHT-1,Math.max(0,j-prev.v[k]));
        const row=Math.min(HEIGHT-2,Math.floor(y));
        const a=row*WIDTH+Math.floor(x),b=a+WIDTH,fx=x-Math.floor(x),fy=y-row;
        const u=sample(prev.u,a,b,fx,fy),v=sample(prev.v,a,b,fx,fy);
        next.u[k]=mix(u,w.u[k],.52);
        next.v[k]=mix(v,w.v[k],.52);
        const prevCloud=sample(prev.cloud,a,b,fx,fy);
        let q=sample(prev.vapour,a,b,fx,fy);
        const div=.5*((prev.u[j*WIDTH+(i+1)%WIDTH]-prev.u[j*WIDTH+(i+WIDTH-1)%WIDTH])/scale[j]+
          prev.v[j<HEIGHT-1?k+WIDTH:k]-prev.v[j>0?k-WIDTH:k]);
        const rise=w.lift[k]-.48*div;
        q=mix(q,.24+.85*seed[k],.12);
        const saturation=.6-.42*rise;
        const change=Math.min(q,Math.max(-prevCloud,(q-saturation)*.67));
        next.vapour[k]=clamp(q-change);
        next.cloud[k]=clamp((prevCloud+change)*.82+.025*seed[k]);
      }
      [prev,next]=[next,prev];
    },
    get value(){return prev;},
  };
}

// Overlapping five-day integrations bound seek cost. A replacement starts
// two days before its handoff and carries zero weight on its first step.
export function createFluid(climate, wind=null) {
  const a=parcel(), b=parcel(), seed=new Float32Array(AREA);
  const w={u:new Float32Array(AREA),v:new Float32Array(AREA),lift:new Float32Array(AREA)};
  // Two strips share the existing orbital sampler. Each holds both
  // endpoints of the six-hour interval, RG at t and BA at t+1.
  const map=new Uint8Array(2*WIND_OFFSET);
  const texture=new DataTexture(map,WIDTH,2*HEIGHT);
  texture.wrapS=RepeatWrapping;
  texture.minFilter=texture.magFilter=LinearFilter;
  let tick=-1, front=a, back=b, alpha=0;
  const overlap=2*STEPS;
  function drive(t) {
    forcing(w,t);
    climate(seed,mod(t,YEAR)/STEPS);
  }
  function advance(t) {
    drive(t);
    const age=mod(t,BLOCK);
    if(age===BLOCK-overlap)back.reset(w,seed);
    front.step(w,seed);
    if(age>=BLOCK-overlap || age===0)back.step(w,seed);
    if(age===0)[front,back]=[back,front];
  }
  function write(t,offset) {
    const age=mod(t,BLOCK);
    const f=smooth((age-(BLOCK-overlap))/overlap);
    for(let k=0;k<AREA;k++){
      const c=mix(front.value.cloud[k],back.value.cloud[k],f);
      const q=mix(front.value.vapour[k],back.value.vapour[k],f);
      const u=mix(front.value.u[k],back.value.u[k],f);
      const v=mix(front.value.v[k],back.value.v[k],f);
      const i=4*k+offset, at=i+WIND_OFFSET;
      if(wind){wind[i]=u;wind[i+1]=v;}
      map[at]=Math.max(0,Math.min(255,Math.round(WIND_ZERO+WIND_SCALE*u)));
      map[at+1]=Math.max(0,Math.min(255,Math.round(WIND_ZERO+WIND_SCALE*v)));
      const lift=w.lift[k];
      map[i]=Math.round(255*clamp(1.48*c+.28*q+.18*lift-.11));
      map[i+1]=Math.round(255*clamp(.5+.5*lift+.32*(q-.52)));
    }
  }
  function seek(t) {
    const start=t-mod(t,BLOCK)-overlap;
    drive(start);front.reset(w,seed);
    for(let k=start;k<=t;k++){
      if(k!==start)drive(k);
      front.step(w,seed);
      if(mod(k,BLOCK)===BLOCK-overlap && k!==start)back.reset(w,seed);
      if(k!==start && k>=start+BLOCK)back.step(w,seed);
    }
  }
  return {
    texture,
    update(day) {
      const t=mod(day*STEPS,YEAR),step=Math.floor(t);
      alpha=t-step;
      if(step===tick)return alpha;
      const distance=mod(step-tick,YEAR);
      if(tick!==-1 && distance===1){
        for(let i=0;i<map.length;i+=4){
          map[i]=map[i+2];map[i+1]=map[i+3];
          if(wind && i<wind.length){wind[i]=wind[i+2];wind[i+1]=wind[i+3];}
        }
      } else {
        // The integrator already holds tick+1, the second packed frame.
        if(tick!==-1 && distance<=BLOCK){
          for(let i=2;i<=distance;i++)advance(tick+i);
        } else seek(step);
        write(step,0);
      }
      advance(step+1);
      write(step+1,2);
      tick=step;
      texture.needsUpdate=true;
      return alpha;
    },
    sample(n) {
      const x=mod((.5+Math.atan2(n.y,n.x+1e-8)/TAU)*WIDTH-.5,WIDTH);
      const y=Math.max(0,Math.min(HEIGHT-1,(.5+Math.asin(Math.max(-1,Math.min(1,n.z)))/Math.PI)*HEIGHT-.5));
      const i=Math.floor(x), j=Math.min(HEIGHT-2,Math.floor(y));
      function point(c,r,ch) {
        const k=4*(r*WIDTH+c)+ch;
        return mix(map[k],map[k+2],alpha)/255;
      }
      function row(r,ch){return mix(point(i,r,ch),point((i+1)%WIDTH,r,ch),x-i);}
      const value=ch=>mix(row(j,ch),row(j+1,ch),y-j);
      const velocity=ch=>(value(WIND_OFFSET+ch)*255-WIND_ZERO)/WIND_SCALE;
      return [value(0),value(1),velocity(0),velocity(1)];
    },
    dispose(){texture.dispose();},
  };
}
