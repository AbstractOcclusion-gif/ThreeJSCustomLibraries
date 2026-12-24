import {WIDTH,HEIGHT,STEPS,centres} from '../weather/fluid.js';
import {MathUtils} from 'three';
import {ORBIT,RADIUS,cameraFrame} from '../navigation.js';
import {positionView} from './atlantic.js';
import {DAYS,wrapDay,yearShot} from '../weather/year.js';

const $ = id => document.getElementById(id);
const label = new Intl.DateTimeFormat('en-GB',{month:'short',day:'2-digit',timeZone:'UTC'});
const wrap = angle => MathUtils.euclideanModulo(angle+180,360)-180;
const cameras = {
  orbit: {km:ORBIT+1500, tilt:0},
  north: {km:4800, tilt:0, sign:1},
  south: {km:4800, tilt:0, sign:-1},
  high: {km:15, tilt:65},
  ground: {km:.025, tilt:103},
};

// x and y are normalised canvas positions, measured from the top left.
// Intersect the actual perspective ray rather than treating Earth as a map.
export function globePoint(state,x,y,aspect) {
  const {forward,right,top,half}=cameraFrame(state,aspect);
  const ray=forward.addScaledVector(right,(2*x-1)*half*aspect)
    .addScaledVector(top,(1-2*y)*half).normalize();
  const eye=state.up.clone().multiplyScalar(RADIUS+state.km);
  const b=eye.dot(ray);
  const disc=b*b-state.km*(2*RADIUS+state.km);
  if (b>=0 || disc<0) return null;
  const hit=eye.addScaledVector(ray,-b-Math.sqrt(disc)).normalize();
  return {lat:MathUtils.clamp(Math.asin(hit.z)*180/Math.PI,-89.5,89.5),
    lon:Math.atan2(hit.y,hit.x)*180/Math.PI};
}

export function yearCamera() {
  const y={day:0, elapsed:0, view:'tour', pin:null, heading:0, tilt:0};
  // Track one persistent low per hemisphere, including while it weakens.
  // Never pick the nearest centre again on a subsequent frame.
  function follow(sign) {
    const low=centres(y.day*STEPS).find(c=>c.sign===sign && !c.high);
    y.pin={lat:(low.y+.5)*180/HEIGHT-90,lon:(low.x+.5)*360/WIDTH-180};
  }
  function select(view) {
    if (view==='tour') y.pin=null;
    else if (cameras[view]?.sign) follow(cameras[view].sign);
    else if (!y.pin) {
      const {lat,lon}=yearShot(y.day);
      y.pin={lat,lon:wrap(lon)};
    }
    y.view=view;
    y.tilt=(cameras[view] ?? cameras.orbit).tilt;
    if (y.tilt===0) y.heading=0;
  }
  function drag(dx,dy,span) {
    if (y.view==='tour'||cameras[y.view]?.sign) select('orbit');
    if (y.view==='orbit') {
      // The disc spans about three quarters of the shorter viewport side.
      y.pin.lon=wrap(y.pin.lon-dx*155/span);
      y.pin.lat=MathUtils.clamp(y.pin.lat+dy*155/span,-89.5,89.5);
    } else {
      y.heading=wrap(y.heading-dx*100/span);
      y.tilt=MathUtils.clamp(y.tilt+dy*75/span,0,179);
    }
  }
  function place(state) {
    const camera=cameras[y.view] ?? cameras.orbit;
    if (camera.sign) follow(camera.sign);
    const shot=yearShot(y.day,y.pin,y.solarOffset);
    positionView(state,[shot.lat,shot.lon,camera.km,y.tilt,y.heading]);
    return shot;
  }
  return Object.assign(y,{select,drag,place});
}

export function yearTour(state, start, exit) {
  const bar=$('yearBar'), scrub=$('yearScrub'), pause=$('yearPause'), speed=$('yearSpeed');
  const buttons=[...$('yearViews').children];
  let touch=null;
  function playing(on) {
    state.year.playing=on;
    pause.textContent=on?'Pause':'Play';
  }
  function mark() {
    for (const b of buttons) b.setAttribute('aria-pressed',String(b.dataset.view===state.year.view));
    document.body.classList.toggle('yearPinned',state.year.view==='orbit'||!!cameras[state.year.view]?.sign);
    state.restartClouds=true;
  }
  for(const b of buttons) b.onclick=() => {
    state.year.select(b.dataset.view);
    mark();
  };
  speed.onchange=()=>{
    const y=state.year;
    if (!y) return;
    if (Number(speed.value)>=60*DAYS) y.solarOffset ??= .5-(y.day%1);
    else y.solarOffset=null;
    state.restartClouds=true;
  };
  $('yearStart').onclick=() => {
    start();
    state.year=yearCamera();
    speed.onchange();
    document.body.classList.add('annual');
    bar.hidden=false;
    mark();
    playing(true);
  };
  pause.onclick=() => playing(!state.year.playing);
  scrub.oninput=() => {
    playing(false);
    state.year.day=state.year.elapsed=scrub.valueAsNumber;
    state.restartClouds=true;
  };
  $('yearExit').onclick=exit;
  return {
    down(e) {
      touch=touch ? null : {id:e.pointerId,x:e.clientX,y:e.clientY};
    },
    up(e,canvas) {
      const t=touch;
      touch=null;
      if (e.type!=='pointerup'||t?.id!==e.pointerId||state.year.tilt!==0||
          !['tour','orbit','north','south'].includes(state.year.view)) return;
      const r=canvas.getBoundingClientRect();
      const p=globePoint(state,(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height,r.width/r.height);
      if (!p) return;
      state.year.select('orbit');
      state.year.pin=p;
      mark();
    },
    drag(dx,dy,event) {
      if (touch && event) {
        dx=event.clientX-touch.x;
        dy=event.clientY-touch.y;
        if (Math.hypot(dx,dy)<5) return;
        touch=null;
      }
      const y=state.year, previous=y.view;
      y.drag(dx,dy,Math.min(innerWidth,innerHeight));
      if (previous!==y.view) mark();
    },
    stop() {
      touch=null;
      document.body.classList.remove('annual','yearPinned');
      bar.hidden=true;
      state.year=null;
    },
    advance(dt) {
      const y=state.year;
      if (y.playing) {
        // Keep local advection continuous when the calendar rolls over.
        y.elapsed+=dt*DAYS/Number(speed.value);
        y.day=wrapDay(y.elapsed);
      }
      const shot=y.place(state);
      if (!scrub.matches(':active')) scrub.value=y.day;
      const local=new Date(shot.utc+shot.lon*240000);
      const time=y.solarOffset==null?'':' · '+local.toISOString().slice(11,16);
      const date=label.format(y.solarOffset==null?shot.utc:local)+time;
      if (y.date!==date) {
        y.date=date;
        $('yearDate').textContent=date;
      }
      return shot.utc;
    },
  };
}
