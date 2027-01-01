import * as T from 'three';
import {HEDGE_DEFAULTS} from '../../src/boundaries/index.js';

const {widthM,heightM}=HEDGE_DEFAULTS;
const FIELD_PX=54,FINE_PX=285,MAX_FIELD=10;
const HOLD_SIZE=.88,HOLD_RANK=1.12;
const COLUMNS=9,ROWS=5;
// Keep a conservative frustum for drawing. Use the tighter crown envelope
// for priority only, so an uncovered leaf tip can never cull its whole shrub.
export function crownEnvelope(item){
  const half=new T.Vector3(widthM*.5,heightM*item.height*.48,widthM*.5);
  return new T.Box3(item.center.clone().sub(half),item.center.clone().add(half));
}

export function visibilityBudget(fineLimit){
  const visible=[],projected=new T.Vector3(),clip=new T.Matrix4(),frustum=new T.Frustum();
  const ray=new T.Ray(),hit=new T.Vector3();
  // Estimate which crowns cover the screen. A probe votes only for its
  // nearest positive intersection. No mesh raycasts or GPU readbacks.
  function sample(camera){
    ray.origin.setFromMatrixPosition(camera.matrixWorld);
    for(let j=0;j<ROWS;j++)for(let i=0;i<COLUMNS;i++){
      const x=(2*i+1)/COLUMNS-1,y=(2*j+1)/ROWS-1;
      ray.direction.set(x,y,.5).unproject(camera).sub(ray.origin).normalize();
      let nearest=null,depth=Infinity;
      for(const s of visible){
        if(!s.front||!ray.intersectBox(s.envelope,hit))continue;
        const d=hit.distanceToSquared(ray.origin);
        if(d<depth){nearest=s;depth=d}
      }
      if(nearest)nearest.coverage+=1/(1+5*(x*x+y*y));
    }
  }
  return function select(items,camera,viewport,quality){
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const focal=viewport*camera.projectionMatrix.elements[5]*.5;
    visible.length=0;
    for(const s of items){
      s.next=null;
      if(!frustum.intersectsSphere(s.sphere))continue;
      projected.copy(s.center).applyMatrix4(camera.matrixWorldInverse);
      const depth=-projected.z;
      s.front=depth>camera.near;
      // A near-plane straddler can still contribute fragments. Never
      // promote a rear centre by dividing its size by a tiny depth.
      s.pixels=s.front?heightM*s.height*focal/Math.max(depth,widthM*.5):0;
      const distance=projected.length();
      s.base=s.front?Math.min(viewport,heightM*s.height*focal/distance)*(depth/distance)**4:0;
      s.coverage=0;
      visible.push(s);
    }
    const auto=quality==='auto';
    if(quality!=='far'&&visible.length>1&&(!auto||visible.some(s=>s.pixels>FIELD_PX*HOLD_SIZE)))sample(camera);
    for(const s of visible){
      const size=s.base*(1+s.coverage);
      s.score=size*(s.level==='fine'?HOLD_RANK:1);
      s.fieldScore=size*(s.level==='field'||s.level==='fine'?HOLD_RANK:1);
      s.next='far';
    }
    if(quality==='far'||auto&&!visible.some(s=>s.pixels>=FIELD_PX*HOLD_SIZE))return visible;
    // Rank eligible subjects separately. A large but off-axis shrub
    // should not consume a slot merely because another one is too small.
    let used=0;
    if(auto||quality==='fine'){
      visible.sort((a,b)=>b.score-a.score);
      for(const s of visible){
        if(!s.front&&items.length!==1)continue;
        if(auto&&s.pixels<FINE_PX*(s.level==='fine'?HOLD_SIZE:1))continue;
        s.next='fine';
        if(++used===fineLimit)break;
      }
    }
    visible.sort((a,b)=>b.fieldScore-a.fieldScore);
    for(const s of visible){
      if(used>=MAX_FIELD)break;
      if(s.next==='fine'||(!s.front&&items.length!==1))continue;
      if(auto&&s.pixels<FIELD_PX*(s.level==='field'||s.level==='fine'?HOLD_SIZE:1))continue;
      s.next='field';used++;
    }
    return visible;
  };
}
