import * as T from 'three';
import {build,tissue,TAU,leaf,stem,move,tint} from './shape.js';
import {growthBuffer,template} from './growth.js';
import {seedFlight,flightSeconds,sheltered} from './seed-flight.js';

const {smoothstep:rise,lerp}=T.MathUtils;
const degrees=Math.PI/180;
// Artistic time-lapse of one shoot. Ages are percentages, lengths are metres.
const season={
  seed:[0,'Seed'],sprout:[5,'Germination'],leaf:[14,'First leaves'],rosette:[24,'Rosette'],
  stalk:[33,'Stem growth'],bud:[43,'Bud'],open:[49,'Opening'],bloom:[57,'Bloom'],
  close:[63,'Closing'],ripen:[69,'Ripening'],clock:[76,'Seed head'],
  release:[80,'Dispersal'],wilt:[89,'Wilting'],dead:[98,'Dead']
};
const age=Object.fromEntries(Object.entries(season).map(([key,[at]])=>[key,at]));
export const dandelionLife={seconds:30,stages:Object.values(season),create:grow};
const dryLeaf=[.32,.14,.037],straw=[.45,.27,.078],husk=[.16,.061,.014];
const budHeight=.013,seedBase=.0034;
const bractStride=2*3*3,bractTip=4*3; // two triangles, fifth vertex is free
const flightTail=1.1; // seconds before sheltered seeds catch the second gust
const framing={seed:.011,seedling:.016,rosette:.145,head:.033};

// Only the initial seed is inspected at this scale. Fit a ridged coat over
// its two original pyramids and a second tier of fine silk at the same beak.
function seedDetail(fruit,root){
  const {grid,tri,model,set}=build();
  const axis=fruit.axis,u=new T.Vector3().crossVectors(axis,new T.Vector3(1,0,0)).normalize();
  const w=new T.Vector3().crossVectors(axis,u);
  const local=(origin,h,r,a)=>origin.clone().addScaledVector(axis,h)
    .addScaledVector(u,r*Math.cos(a)).addScaledVector(w,r*Math.sin(a)).toArray();
  const ribs=9;
  grid(12,ribs*3,tissue.husk,(t,s)=>{
    const a=s*Math.PI+t*.31;
    const r=.00046*Math.sin(t*Math.PI)**.72*(1+.14*Math.cos(a*ribs));
    return local(root,.0043*t,r,a);
  },(t,s)=>tint(husk,.8+.75*t+.44*Math.cos(s*Math.PI*ribs)));
  set(tissue.silk);
  const fibres=72,silk=[.88,.84,.68];
  for(let i=0;i<fibres;i++){
    const a=TAU*i/fibres,loft=.002+.00065*Math.sin(i*17),fan=.0041+.0005*Math.cos(i*13);
    const anchor=(t,side)=>local(fruit.origin,loft*t*(.68+.32*t),fan*t,a+side);
    tri(anchor(.025,-.13),anchor(.025,.13),anchor(1,0),silk);
    tri(anchor(.44,-.007),anchor(.44,.007),anchor(1,.018),silk);
  }
  return template(model(0));
}

function discolour(color,i,target,amount){
  const shade=.48+Math.min(.94,color[i+1]*3);
  for(let j=0;j<3;j++)color[i+j]=lerp(color[i+j],target[j]*shade,amount);
}

// A pair of rounded seed leaves precedes the serrated rosette.
function seedLeaves(angle){
  const {grid,tube,model}=build();
  const base=[0,.006,0];
  tube(t=>[0,base[1]*t,0],()=>.00045,()=>stem,3,5);
  for(const a of [angle,angle+Math.PI]){
    grid(10,4,tissue.blade,(t,u)=>move(base,a,t*.012,.004*t+.0015*Math.sin(Math.PI*t)+.00045*u*u*t,
      u*.0032*Math.sqrt(Math.sin(t*Math.PI))*t**.55),t=>tint(leaf,.85+t*.85));
  }
  return template(model(0));
}

function grow(make){
  const parts={},flower=make(false,parts),clock=make(true);
  const {leaves,rays,head,pollen,theta,tilt}=parts;
  const {fruits}=clock,bloom=template(flower),silk=template(clock),sprout=seedLeaves(theta);
  const tip=new T.Vector3(...parts.tip),top=new T.Vector3(),v=new T.Vector3();
  const core=new T.Vector3(...clock.focus),axis=new T.Vector3(1,0,0);
  const lean=new T.Quaternion(),seedTurn=new T.Quaternion(),carry=seedFlight();
  const seed=fruits[0],root=seed.origin.clone().addScaledVector(seed.axis,-seed.origin.distanceTo(core)+seedBase);
  const coat=seedDetail(seed,root);
  const bractVertices=rays[0].start-head;
  const seedlingVertices=(coat.position.length+sprout.position.length)/3+head+seed.end-seed.start;
  const capacity=Math.max(bloom.position.length/3,silk.position.length/3+bractVertices,seedlingVertices);
  const pose=growthBuffer(capacity),{position:p,color:c,surface:uv}=pose;
  const bounds=new T.Box3().setFromArray(bloom.position);
  bounds.expandByPoint(new T.Vector3(0,core.y+clock.radius,0));
  const focalPoint=new T.Vector3();
  let focusRadius;

  function germinate(t){
    const shed=rise(t,age.sprout,age.leaf);
    const scale=1-rise(t,age.leaf,age.rosette);
    if(scale>0){
      const offset=pose.append(silk,seed.start,seed.end);
      pose.append(coat,0,coat.position.length/3);
      v.set(-.42-.56*shed,.92-.82*shed,.12).normalize();
      seedTurn.setFromUnitVectors(seed.axis,v);
      for(let i=offset,end=pose.count*3;i<end;i+=3){
        v.fromArray(p,i).sub(root).applyQuaternion(seedTurn).multiplyScalar(scale);
        v.y+=.0005*scale;
        v.toArray(p,i);
      }
    }
    const size=rise(t,age.sprout,age.leaf)*(1-rise(t,age.rosette,age.stalk));
    if(size<=0)return;
    const start=pose.append(sprout,0,sprout.position.length/3);
    const unfurl=rise(t,age.sprout,age.leaf+2);
    for(let i=start,end=pose.count*3;i<end;i+=3){
      const lift=Math.hypot(p[i],p[i+2])*(1-unfurl);
      p[i]*=size*unfurl;p[i+1]=(p[i+1]+lift)*size;p[i+2]*=size*unfurl;
    }
  }

  function rosette(t){
    for(let j=0;j<leaves.length;j++){
      const blade=leaves[j],delay=j/leaves.length;
      const birth=age.leaf-3+delay*19;
      const size=rise(t,birth,birth+19);
      if(!size)continue;
      const fold=1-rise(t,birth+3,birth+20);
      const wilt=rise(t,age.release+delay*9,age.dead);
      const start=pose.append(bloom,blade.start,leaves[j+1]?.start??head);
      if(!fold&&size===1&&t<=age.release)continue;
      const x=Math.cos(blade.angle),z=Math.sin(blade.angle);
      for(let i=start,end=pose.count*3;i<end;i+=3){
        const along=p[i]*x+p[i+2]*z,side=p[i+2]*x-p[i]*z;
        const u=Math.max(0,along/blade.length);
        const angle=fold*(1.12-.45*u);
        const reach=along*Math.cos(angle)*(1-.18*wilt*u);
        const across=side*(1-fold*.75)*(1-wilt*.5);
        const lift=p[i+1]+along*Math.sin(angle)+fold*Math.abs(side);
        const curl=.002+.012*u**4+.003*Math.sin(13*u+j)*u+Math.abs(side)*.26;
        p[i]=size*(x*reach-z*across);
        p[i+1]=size*lerp(lift,curl,wilt);
        p[i+2]=size*(z*reach+x*across);
        const dry=rise(t,age.release+(1-u)*5+delay*8,age.dead);
        if(dry){
          discolour(c,i,dryLeaf,dry);
          if(dry>.55)uv[i+2]=tissue.dry;
        }
      }
    }
  }

  function scape(t){
    const growth=rise(t,age.stalk-3,age.open);
    const fall=rise(t,age.wilt,age.dead);
    const bend=fall*157*degrees,dry=rise(t,age.release,age.dead);
    // Bend successive rings along an arc. Use exactly the same tip for the head.
    function bendPoint(x,y,z){
      const a=bend*y/tip.y;
      const arc=bend?tip.y*(1-Math.cos(a))/bend:0;
      const h=bend?tip.y*Math.sin(a)/bend:y;
      return v.set(x*growth+arc,h*growth,z*growth);
    }
    top.copy(bendPoint(tip.x,tip.y,tip.z));
    lean.setFromAxisAngle(axis,(1-growth)*.65).premultiply(seedTurn.setFromAxisAngle(v.set(0,0,1),-bend));
    if(!growth)return;
    const start=pose.append(bloom,0,leaves[0].start);
    for(let i=start,end=pose.count*3;i<end;i+=3){
      bendPoint(p[i],p[i+1],p[i+2]).toArray(p,i);
      if(dry)discolour(c,i,straw,dry);
    }
    const bud=rise(t,age.stalk-3,age.bud);
    const open=rise(t,age.open-2,age.bloom)*(1-rise(t,age.close,age.ripen));
    const spread=rise(t,age.ripen,age.clock);
    const closed=1-open-spread;
    const bracts=pose.append(bloom,head,rays[0].start);
    for(let i=bracts,end=pose.count*3;i<end;i+=3){
      v.fromArray(p,i).sub(tip);
      // Each second bract triangle ends at the free tip of a wrapping green scale.
      if((i-bracts)%bractStride===bractTip&&closed){
        v.applyAxisAngle(axis,-tilt);
        v.x*=1-closed*.7;v.z*=1-closed*.7;
        v.y=lerp(v.y,budHeight,closed);
        v.applyAxisAngle(axis,tilt);
      }
      v.multiplyScalar(bud).applyQuaternion(lean).add(top).toArray(p,i);
      if(dry)discolour(c,i,husk,dry);
    }
    if(t>age.open-2&&t<age.ripen)florets(t);
    if(t>age.ripen)seedHead(t,spread,dry);
  }

  // Precompute folded positions in the tilted flower plane once per seed.
  const folded=bloom.position.slice(),lift=new Float32Array(folded.length/3);
  for(let i=rays[0].start*3;i<folded.length;i+=3){
    v.fromArray(folded,i).sub(tip).applyAxisAngle(axis,-tilt);
    const r=Math.hypot(v.x,v.z);
    lift[i/3]=r*.45;
    v.set(v.x*.16,Math.min(.010,r*.48+v.y*.55),v.z*.16).applyAxisAngle(axis,tilt).add(tip).toArray(folded,i);
  }
  function florets(t){
    const fade=rise(t,age.close,age.ripen);
    for(let j=0;j<=rays.length;j++){
      const ray=rays[j],lag=ray?1-ray.spread:1;
      const open=rise(t,age.open-2+lag*3,age.bloom)*(1-fade);
      if(!open)continue;
      const first=ray?.start??pollen,end=rays[j+1]?.start??(ray?pollen:bloom.position.length/3);
      const start=pose.append(bloom,first,end);
      if(open===1)continue;
      const arc=Math.sin(open*Math.PI),up=arc*Math.cos(tilt),out=arc*Math.sin(tilt);
      const emerge=rise(open,0,.15);
      for(let i=start,k=first*3;k<end*3;i+=3,k+=3){
        const h=lift[k/3];
        p[i]=lerp(tip.x,lerp(folded[k],p[i],open),emerge);
        p[i+1]=lerp(tip.y,lerp(folded[k+1],p[i+1],open)+up*h,emerge);
        p[i+2]=lerp(tip.z,lerp(folded[k+2],p[i+2],open)+out*h,emerge);
        if(fade)discolour(c,i,husk,fade);
      }
    }
  }

  function seedHead(t,spread,dry){
    const size=rise(t,age.ripen,age.ripen+1);
    const start=pose.append(silk,head,seed.start);
    for(let i=start,end=pose.count*3;i<end;i+=3){
      v.fromArray(p,i).sub(tip).multiplyScalar(size).applyQuaternion(lean).add(top).toArray(p,i);
      if(dry)discolour(c,i,husk,dry);
    }
    if(!spread)return;
    const elapsed=(t-age.release)*flightSeconds/(age.wilt-age.release);
    if(elapsed<=0){
      const offset=pose.append(silk,seed.start,silk.position.length/3);
      if(spread===1)return;
      // The upper tufts clear the bud first. Expand from the receptacle with
      // the plumes tucked in laterally until the bracts open.
      for(const fruit of fruits){
        const unfurl=rise(spread,.14*(1-fruit.axis.y),1);
        const width=unfurl*unfurl;
        const start=offset+(fruit.start-seed.start)*3,end=offset+(fruit.end-seed.start)*3;
        for(let i=start;i<end;i+=3){
          p[i]=lerp(core.x,p[i],width);
          p[i+1]=lerp(core.y,p[i+1],unfurl);
          p[i+2]=lerp(core.z,p[i+2],width);
        }
      }
      return;
    }
    for(const fruit of fruits){
      const time=elapsed-fruit.delay-(sheltered(fruit)?flightTail:0);
      if(time>=flightSeconds)continue;
      const offset=pose.append(silk,fruit.start,fruit.end);
      if(time>0)carry(fruit,time,silk.position,p,offset,1-rise(time,flightSeconds-1,flightSeconds));
    }
  }

  function sample(t){
    pose.reset();
    germinate(t);rosette(t);scape(t);
    // Follow the emerging shoot, then the capitulum. Pull back as the seeds leave.
    const wide=rise(t,age.leaf-2,age.stalk);
    const focus=rise(t,age.bud,age.bloom)*(1-rise(t,age.release,age.wilt));
    const first=lerp(framing.seed,framing.seedling,rise(t,age.sprout,age.leaf-2));
    const radius=lerp(first,framing.rosette,wide);
    focalPoint.set(-.003*(1-wide),lerp(.007,.025,wide)+top.y*.38,0);
    v.copy(top);v.y+=.005;
    focalPoint.lerp(v,focus);
    focalPoint.x+=.035*rise(t,age.wilt,age.dead);
    focusRadius=lerp(radius,framing.head,focus);
  }
  // Mature organs hold still between stages. Keep the last uploaded pose.
  function poseAge(t){
    if(t<=age.sprout)return 0;
    if(t>=age.bloom&&t<=age.close)return age.bloom;
    if(t>=age.clock&&t<=age.release)return age.clock;
    return Math.min(t,age.dead);
  }
  return {pose,bounds,sample,poseAge,focalPoint,get focusRadius(){return focusRadius}};
}
