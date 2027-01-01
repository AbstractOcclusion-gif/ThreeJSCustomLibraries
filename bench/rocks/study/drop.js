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

export function drop(stone,layout,{count,clusters,seed},show,finish){
  const hull=collider(stone),list=piles(layout,count,clusters,seed,hull);
  const worker=workerForDrop();
  let cancelled=false,animation=0,skip=false;
  const start=performance.now();
  function stop(){
    cancelled=true;
    worker.terminate();
    cancelAnimationFrame(animation);
  }
  worker.onerror=()=>{if(!cancelled){stop();finish(null,'Drop failed')}};
  worker.onmessage=({data:{frames,rate,sleeping}})=>{
    if(cancelled)return;
    worker.terminate();
    const ms=Math.round(performance.now()-start);
    const last=frames.length-1;
    let first;
    function play(now){
      first??=now;
      const at=skip?last:Math.min(last,(now-first)*rate/1000);
      const i=Math.floor(at);
      applyPose(list,frames[i],frames[Math.min(last,i+1)],at-i);
      if(i<last){
        show(list);
        animation=requestAnimationFrame(play);
      }else if(sleeping===count){
        finish(list,sleeping+' asleep · '+ms+' ms bake');
      }else{
        finish(null,'Time limit · Try fewer rocks');
      }
    }
    animation=requestAnimationFrame(play);
  };
  worker.postMessage({hull,items:bodies(list)});
  return {stop,skip(){skip=true}};
}
