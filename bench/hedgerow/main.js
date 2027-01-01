import * as T from 'three';
import {createEnvironment,setEnvironmentWind} from '../../src/core/environment.js';
import {species} from './shoot.js';
import {createStand,roots,runs} from './stand.js';

const views={bush:'Bush',sprig:'Sprig',hedge:'Hedge',corner:'Corner',garden:'×100'};
const qualities={auto:'Auto',far:'Far',field:'Field',fine:'Fine'};
const single=view=>view==='bush'||view==='sprig';
export const hedges={
  title:'Shrubs',items:species,
  defaults:{kind:'rose',seed:41,form:'wild',view:'bush',quality:'auto',wind:false,plan:runs('bush')},
  controls(s,ui){
    ui.row('View','view',views);
    ui.row('Form','form',{wild:'Wild',clip:'Clipped'});
    ui.action('wind','Breeze',s.wind);
    ui.row('Detail','quality',qualities);
  },
  change(s,key,previous){
    if(key==='kind')s.form=s.kind==='box'?'clip':'wild';
    if(key==='view'){
      s.quality=s.view==='sprig'?'fine':'auto';
      if(single(s.view)&&single(previous))return 'frame';
      s.plan=runs(s.view);
    }
    if(key==='quality'||key==='wind')return 'update';
  },
  validate(s){
    return Object.hasOwn(views,s.view)&&Object.hasOwn(qualities,s.quality)&&['clip','wild'].includes(s.form)&&
      typeof s.wind==='boolean'&&roots(s.plan,s.form==='clip').length<=100&&single(s.view)===(s.plan.runs.length===0);
  },
  create(s){
    const stand=createStand({...s,clipped:s.form==='clip'}),env=createEnvironment();
    let time=0;
    return {
      root:stand.group,bounds:stand.bounds,ground:'shadow',
      frame(){
        const sprig=s.view==='sprig',garden=s.view==='garden',corner=s.view==='corner';
        const size=stand.bounds.getSize(new T.Vector3());
        const centre=sprig?stand.sprig():stand.bounds.getCenter(new T.Vector3());
        const dir=new T.Vector3(...(sprig?[.04,.42,1]:garden?[.62,1.25,1]:corner?[.89,.59,1]:s.view==='hedge'?[.57,.29,1]:[.22,.19,1]));
        const radius=sprig?.16:s.view==='bush'?.95:garden?size.z*.62:corner?size.z*.6:Math.max(size.x*.29,size.z*.47);
        return {centre,dir,radius,width:single(s.view)?radius:corner?size.length()*.58:size.x*.54};
      },
      action(key){if(key==='wind')s.wind=!s.wind},
      get active(){return s.wind},
      animate(dt){time+=dt;stand.setWind(env.wind,time);return false},
      update({camera,height,pbr}){
        setEnvironmentWind(env,s.wind?4:0,18);
        stand.setWind(env.wind,time);stand.setDetail(pbr);
        const shadow=stand.update(camera,height,s.quality);
        const {fine,field,far}=stand.stats;
        return {...stand.stats,shadow,detail:fine>0,note:fine+' fine · '+field+' field · '+far+' far'};
      },
      dispose:stand.dispose
    };
  }
};
