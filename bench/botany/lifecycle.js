import {MathUtils} from 'three';

// Species describe an age in percent. Playback belongs to the active inspector,
// never to the saved recipe. The host supplies elapsed seconds and owns the loop.
export const speeds={0.5:'½×',1:'1×',2:'2×'};
export const validAge=age=>Number.isFinite(age)&&age>=0&&age<=100;
export function stageName(profile,age){
  return profile.stages.findLast(([start])=>age>=start)[1];
}
export function lifecycle(profile,recipe){
  let playing=false,progress;
  return {
    get playing(){return playing},
    get stage(){return stageName(profile,recipe.age)},
    toggle(){
      if(recipe.age===100)recipe.age=0;
      progress=recipe.age;playing=!playing;
    },
    pause(){playing=false},
    advance(dt){
      if(!playing)return;
      progress=MathUtils.clamp(progress+dt*recipe.speed*100/profile.seconds,0,100);
      recipe.age=Number(progress.toFixed(2));
      if(recipe.age===100)playing=false;
    }
  };
}

export function lifeControls(ui,clock){
  ui.range('Age','age',0,100,.1);
  ui.row('Speed','speed',speeds);
  ui.action('play',clock.playing?'Pause':'Play',clock.playing);
  ui.row('Camera','follow',{true:'Follow growth',false:'Fixed'});
}
