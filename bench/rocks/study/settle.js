import {Body,Plane,Vec3,World,SAPBroadphase,ConvexPolyhedron} from 'cannon-es';
import {createFixedStep} from '../../../src/core/fixed-step.js';

const RATE=30, TIME_LIMIT=14, GRAVITY=9.82;
const QUIET_TIME=.35,MAX_TRAVEL=.004,MAX_SPEED=.14;
const CONTACT={friction:.71,restitution:.035};
const DAMPING={linearDamping:.28,angularDamping:.52,sleepSpeedLimit:.24,sleepTimeLimit:.4};

export function settle({hull,items}){
  const world=new World({gravity:new Vec3(0,-GRAVITY,0),allowSleep:true});
  world.broadphase=new SAPBroadphase(world);
  Object.assign(world.defaultContactMaterial,CONTACT);
  const floor=new Body({shape:new Plane()});
  floor.quaternion.setFromEuler(-Math.PI/2,0,0);
  world.addBody(floor);
  const rocks=items.map(({x,y,z,size:[sx,sy,sz],turn})=>{
    const vertices=hull.vertices.map(([u,v,w])=>new Vec3(u*sx,v*sy,w*sz));
    const shape=new ConvexPolyhedron({vertices,faces:hull.faces});
    const body=new Body({shape,mass:Math.cbrt(sx*sy*sz)**2,position:new Vec3(x,y,z),...DAMPING});
    body.quaternion.set(...turn);
    world.addBody(body);
    return body;
  });
  const clock=createFixedStep(),frames=[];
  let sleeping=0;
  // Measure displacement at the rim as well as the centre. Cannon's
  // angular threshold alone can keep a tiny pebble awake indefinitely.
  const rests=rocks.map(b=>({at:b.position.clone(),q:b.quaternion.clone(),time:0}));
  function step(dt){
    world.step(dt);
    for(let i=0;i<rocks.length;i++){
      const b=rocks[i],r=rests[i];
      if(b.sleepState===Body.SLEEPING){r.time=0;continue}
      const q=b.quaternion,a=r.q,dot=q.x*a.x+q.y*a.y+q.z*a.z+q.w*a.w;
      const rimTravelSquared=4*b.boundingRadius**2*(1-dot*dot);
      if(b.position.distanceSquared(r.at)+rimTravelSquared>MAX_TRAVEL**2){
        r.at.copy(b.position);r.q.copy(q);r.time=0;
      }else if((r.time+=dt)>=QUIET_TIME&&b.velocity.length()<MAX_SPEED&&b.angularVelocity.length()*b.boundingRadius<MAX_SPEED){
        b.sleep();
      }
    }
  }
  for(let i=0;i<=TIME_LIMIT*RATE;i++){
    if(i>0)clock.advance(1/RATE,step);
    const frame=new Float32Array(7*rocks.length);
    sleeping=0;
    for(const [index,b] of rocks.entries()){
      const p=b.position,q=b.quaternion;
      frame.set([p.x,p.y,p.z,q.x,q.y,q.z,q.w],index*7);
      if(b.sleepState===Body.SLEEPING)sleeping++;
    }
    frames.push(frame);
    if(sleeping===rocks.length)break;
  }
  return {frames,rate:RATE,sleeping,steps:world.stepnumber};
}
