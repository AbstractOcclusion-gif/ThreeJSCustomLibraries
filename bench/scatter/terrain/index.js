import * as T from 'three';
import {createEnvironment,setEnvironmentWind} from '../../../src/core/environment.js';
import {makeLand,profiles,HALF} from './land.js';
import {groundSurface} from './bake.js';
import {createPatch} from './scatter.js';

export const modes={plain:'Plain',live:'Live',baked:'Baked',hybrid:'Hybrid'};
export const scopes={all:'Scene',ground:'Soil',plants:'Plants',rocks:'Rocks'};
const detail={auto:'Auto',far:'Far',field:'Field',fine:'Fine'};
const views={tile:'Tile',path:'Path',low:'Low'};
const MiB=1024**2;
const breeze={speed:4.8,heading:26};
const switches={view:views,quality:detail,mode:modes,scope:scopes};
export function meshLevel(distance,current){
  // Hysteresis keeps a stationary orbit from rebuilding at a boundary.
  if(distance<(current==='fine'?2.9:2.55))return 'fine';
  if(distance>(current==='far'?7:8))return 'far';
  return 'field';
}
export const terrain={
  title:'Terrain',items:profiles,
  defaults:{kind:'glade',seed:41,view:'tile',quality:'auto',mode:'hybrid',scope:'all',wind:true},
  controls(s,ui){
    ui.row('View','view',views);ui.action('wind','Breeze',s.wind);
    ui.row('Mesh','quality',detail);
    ui.row('Isolate','scope',scopes);
    ui.row('Surface','mode',modes);
    ui.action('compare','Compare');
  },
  change(s,key){
    if(key==='view')return 'frame';
    if(['quality','mode','scope','wind'].includes(key))return 'update';
  },
  validate:s=>typeof s.wind==='boolean'&&Object.entries(switches).every(([key,map])=>{
    const value=s[key];
    return typeof value==='string'&&Object.hasOwn(map,value);
  }),
  create:s=>createTile(s)
};

// The diorama supplies sites and bookmarks. The regular terrain samples
// retain their automatic mesh levels, default placements and wind.
export function createTile(s,layout){
  const soil=layout?.soil??s.kind;
  const root=new T.Group(),env=createEnvironment(),wind={value:new T.Vector3()};
  const surface=groundSurface(soil,s.seed);
  let elapsed=0,level,land,ground,patches=[],scope;
  function clear(){
    root.clear();land?.dispose();for(const p of patches)p.dispose();patches=[];
  }
  function rebuild(next){
    clear();level=next;
    land=makeLand(soil,s.seed,level);
    ground=new T.Mesh(land.field.geometry,surface.select(null,'plain',false));
    ground.receiveShadow=true;
    const patch=(isStone,group)=>createPatch(s,land.field,level,isStone,wind,group);
    patches=layout?layout.scatter(land.field,patch):[patch(false),patch(true)];
    root.add(ground,land.wall,...patches.map(p=>p.mesh));
  }
  function move(dt){
    elapsed+=dt;
    if(layout)layout.move(wind,elapsed,s.wind);
    else wind.value.set(env.wind.x,env.wind.z,elapsed);
  }
  // The initial camera frame needs the positions of attached specimens.
  if(layout)rebuild(s.quality);
  return {
    get elapsed(){return elapsed},
    root,aboveGround:true,bounds:new T.Box3(new T.Vector3(-HALF,-.24,-HALF),new T.Vector3(HALF,.65,HALF)),
    frame(){
      if(layout)return layout.frame();
      if(s.view==='path')return {centre:new T.Vector3(.13,.045,.27),dir:new T.Vector3(.21,.89,1),radius:.46};
      if(s.view==='low')return {centre:new T.Vector3(.05,.085,.02),dir:new T.Vector3(-.14,.28,1),radius:.35};
      return {centre:new T.Vector3(0,.04,0),dir:new T.Vector3(.54,.91,1),radius:1.12,width:1.76};
    },
    action(key){if(key==='wind')s.wind=!s.wind},
    get active(){return s.wind&&['all','plants'].includes(s.scope)},
    animate(dt){move(dt);return false},
    update({camera,renderer,pbr,distance=camera.position.length(),override}){
      const mode=override??s.mode;
      const next=s.quality==='auto'?meshLevel(distance,level):s.quality;
      const shadow=next!==level||scope!==s.scope;
      if(level!==next)rebuild(next);
      scope=s.scope;
      if(!layout)setEnvironmentWind(env,s.wind?breeze.speed:0,breeze.heading);
      move(0);
      const all=scope==='all';
      ground.visible=land.wall.visible=all||scope==='ground';
      const scatterMode=mode==='hybrid'?'live':mode;
      if(ground.visible)ground.material=surface.select(renderer,mode==='hybrid'?'baked':mode,pbr);
      let activeBytes=ground.visible&&['hybrid','baked'].includes(mode)?surface.bytes:0;
      for(const patch of patches){
        patch.mesh.visible=all||scope===patch.scope;
        if(!patch.mesh.visible)continue;
        patch.select(renderer,scatterMode,pbr,(s.wet??0)/100);
        if(scatterMode==='baked')activeBytes+=patch.bytes;
      }
      let draws=0,triangles=0,count=0,vertices=0;
      for(const mesh of root.children)if(mesh.visible){
        const n=mesh.isInstancedMesh?mesh.count:1,g=mesh.geometry;
        draws++;count+=n;vertices+=n*g.attributes.position.count;
        triangles+=n*(g.index?.count??g.attributes.position.count)/3;
      }
      const bytes=surface.bytes+patches.reduce((sum,p)=>sum+p.bytes,0);
      const note=level+' · '+(bytes/MiB).toFixed(2)+' MiB cached';
      return {count,draws,triangles,vertices,bytes,activeBytes,level,shadow,detail:!pbr||mode!=='plain',note};
    },
    dispose(){clear();surface.dispose()}
  };
}
