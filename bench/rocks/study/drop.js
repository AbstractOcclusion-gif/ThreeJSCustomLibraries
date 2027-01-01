import {Quaternion} from 'three';
import {bodies,collider,piles} from './piles.js';

// The dev page gets a module worker. The single-file build embeds the
// identical entry point as a blob so file:// works without a web server.
function workerForDrop(){
  if(typeof __ROCK_WORKER__==='undefined'){
    return new Worker(new URL('./fall-worker.js',import.meta.url),{type:'module'});
  }
  const url=URL.createObjectURL(new Blob([__ROCK_WORKER__],{type:'text/javascript'}));
  try{return new Worker(url)}finally{URL.revokeObjectURL(url)}
}

const target=new Quaternion();
export function applyPose(list,frame,next=frame,t=0){
  for(let i=0;i<list.length;i++){
    const s=list[i],j=i*7;
    s.x=frame[j]+(next[j]-frame[j])*t;
    s.y=frame[j+1]+(next[j+1]-frame[j+1])*t;
    s.z=frame[j+2]+(next[j+2]-frame[j+2])*t;
    s.quaternion.fromArray(frame,j+3).slerp(target.fromArray(next,j+3),t).normalize();
  }
}

// A worker computes the poses once. The shared viewer advances playback.
export function drop(stone,layout,{count,clusters,seed},ready,finish){
  const hull=collider(stone),list=piles(layout,count,clusters,seed,hull);
  const worker=workerForDrop();
  let cancelled=false,recording,skip=false,elapsed=0,ms;
  const start=performance.now();
  function stop(){
    cancelled=true;recording=null;worker.terminate();
  }
  worker.onerror=()=>{if(!cancelled){stop();finish(null,'Drop failed')}};
  worker.onmessage=({data})=>{
    if(cancelled)return;
    worker.terminate();
    ms=Math.round(performance.now()-start);
    recording=data;ready();
  };
  worker.postMessage({hull,items:bodies(list)});
  return {stop,skip(){skip=true},get playing(){return !!recording},step(dt){
    if(!recording)return;
    const {frames,rate,sleeping}=recording,last=frames.length-1;
    elapsed+=dt;
    const at=skip?last:Math.min(last,elapsed*rate),i=Math.floor(at);
    applyPose(list,frames[i],frames[Math.min(last,i+1)],at-i);
    if(i===last){
      recording=null;
      if(sleeping===count)finish(list,sleeping+' asleep · '+ms+' ms bake');
      else finish(null,'Time limit · Try fewer rocks');
    }
    return list;
  }};
}
