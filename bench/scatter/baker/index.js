import * as T from 'three';
import {createEnvironment,setEnvironmentWind} from '../../../src/core/environment.js';
import {seededRandom} from '../../../src/core/hash.js';
import {catalogue,generate} from '../../botany/catalogue.js';
import {prepare} from '../../botany/studio.js';
import {species} from '../../hedgerow/shoot.js';
import {crown} from '../../hedgerow/crown.js';
import {createStone,finishes} from '../../rocks/study/shape.js';
import {bakeObject} from './bake.js';

import {sources,findTypes,collections} from '../catalogue.js';
const marine=s=>s.source==='plants'&&catalogue[s.kind].site?.motion==='current';
const labels={plants:'Plants',hedges:'Shrubs',rocks:'Rocks'};
const quality={field:'Field',fine:'Fine'};
const inspectionBudget=160000,maxSide=10;
const defaults={source:'plants',kind:'dandelion',seed:41,quality:'fine',view:'single',wind:true,wet:0,clip:false,clock:false};
const allowed=(map,value)=>typeof value==='string'&&Object.hasOwn(map,value);
export function fromSource(source,s){
  const near=['macro','fine'].includes(s.quality)||s.view==='sprig'||s.view==='stone';
  return {...defaults,source,kind:s.kind,seed:s.seed,wet:s.wet??0,wind:s.wind??true,quality:near?'fine':'field',
    clip:s.form==='clip',clock:s.view==='clock'};
}
export function generateTemplate(s){
  const fine=s.quality==='fine';
  if(s.source==='rocks'){
    const stone=createStone(s.seed,s.kind);
    return {geometry:stone.level(fine?5:3),rock:s.kind,dispose:stone.dispose};
  }
  const shrub=s.source==='hedges';
  const geometry=shrub?crown(s.kind,s.seed,s.clip,s.quality):
    prepare(generate(s.kind,s.seed,fine?'macro':'field',s.clock));
  return {geometry,profile:shrub?species[s.kind].optics:catalogue[s.kind].profile,dispose:()=>geometry.dispose()};
}
export function bakeTemplate(renderer,s){
  const template=generateTemplate(s);
  try{return bakeObject(renderer,template.geometry,{...template,close:s.quality==='fine'})}
  finally{template.dispose()}
}

export const baker={
  title:'Baker',defaults,items:{...catalogue,...species,...finishes},
  controls(s,ui,object){
    ui.row('Source','source',labels);
    const filters={all:'All'};
    for(const [id,c] of Object.entries(collections)){
      if(findTypes({source:s.source,collection:id}).length)filters[id]=c.title;
    }
    const collection=ui.filter(filters);
    const items=findTypes({source:s.source,collection});
    ui.row('Library','kind',Object.fromEntries(items.map(({kind,title})=>[kind,sources[s.source][kind].tab??title])));
    ui.row('Mesh','quality',quality);
    if(s.kind==='dandelion')ui.action('clock','Seed head',s.clock);
    if(s.source==='hedges')ui.action('clip','Clipped',s.clip);
    const views={single:'Single'};
    if(object.capacity>1)views.group='Batch ×'+object.capacity;
    ui.row('Preview','view',views);
    if(s.source!=='rocks')ui.action('wind',marine(s)?'Current':'Breeze',s.wind);
    if(s.source==='rocks')ui.range('Wetness','wet',0,100,1);
    ui.row('Library file','file',{});
    ui.action('exportAsset','Export asset',undefined,!object.asset);
  },
  change(s,key){
    if(key==='source')s.kind=Object.keys(sources[s.source])[0];
    if(key==='source'||key==='kind'){s.clock=false;s.clip=s.kind==='box'}
    if(key==='view'||key==='wind'||key==='wet')return key==='view'?'frame':'update';
  },
  validate(s){
    return allowed(sources,s.source)&&allowed(sources[s.source],s.kind)&&allowed(quality,s.quality)&&
      ['single','group'].includes(s.view)&&Number.isFinite(s.wet)&&s.wet>=0&&s.wet<=100&&
      [s.wind,s.clip,s.clock].every(v=>typeof v==='boolean')&&(!s.clock||s.kind==='dandelion')&&(!s.clip||s.source==='hedges');
  },
  create(s,refresh,renderer,loaded){
    // Headless recipe tests may inspect the source without a WebGL context.
    const asset=loaded??(renderer?bakeTemplate(renderer,s):null);
    const template=asset?null:generateTemplate(s);
    const geometry=(asset??template).geometry;
    geometry.computeBoundingBox();
    const box=geometry.boundingBox,span=box.getSize(new T.Vector3());
    const triangles=(geometry.index?.count??geometry.attributes.position.count)/3;
    const side=Math.max(1,Math.min(maxSide,Math.floor(Math.sqrt(inspectionBudget/triangles))));
    if(side===1)s.view='single';
    const mesh=asset?asset.createBatch(side*side):new T.InstancedMesh(geometry,new T.MeshStandardMaterial(),1);
    const env=createEnvironment(),matrix=new T.Matrix4(),point=new T.Vector3(),bounds=new T.Box3();
    const spacing=Math.max(span.x,span.z)*1.25,rock=s.source==='rocks';
    let time=0;
    function place(){
      const random=seededRandom(s.seed);
      const n=s.view==='group'&&asset?side:1;
      mesh.count=n*n;
      for(let i=0;i<mesh.count;i++){
        const x=i%n-(n-1)*.5,z=Math.floor(i/n)-(n-1)*.5;
        const scale=n===1?1:.75+.3*random();
        matrix.makeRotationY(n===1?0:random()*Math.PI*2).scale(point.setScalar(scale));
        matrix.setPosition(x*spacing,-box.min.y*scale,z*spacing);
        mesh.setMatrixAt(i,matrix);
      }
      mesh.instanceMatrix.needsUpdate=true;
      mesh.computeBoundingBox();mesh.computeBoundingSphere();bounds.copy(mesh.boundingBox);
    }
    function wind(dt){
      time+=dt;
      if(marine(s)&&s.wind)asset?.setCurrent(time);
      else asset?.setWind(env.wind,time);
    }
    place();
    return {root:mesh,bounds,asset,capacity:side*side,ground:'shadow',
      frame(){
        place();
        const dir=mesh.count===1&&s.source==='plants'?new T.Vector3(...catalogue[s.kind].angle):new T.Vector3(.36,mesh.count>1?.9:.46,1);
        const r=bounds.getBoundingSphere(new T.Sphere()).radius;
        return {centre:bounds.getCenter(point.clone()),dir,radius:r*1.04};
      },
      action(key){
        if(key==='wind')s.wind=!s.wind;
        if(key==='clock'||key==='clip'){s[key]=!s[key];return 'rebuild'}
      },
      get active(){return !rock&&s.wind},
      animate(dt){wind(dt);return false},
      update({pbr}){
        setEnvironmentWind(env,s.wind?4.8:0,26);wind(0);asset?.configure(pbr,s.wet/100);
        const size=asset?.target?.width??asset?.images?.[0].image.width;
        const note=asset?(loaded?'Loaded':'Baked')+' · '+size+'² × 2 · '+(asset.bytes/1048576).toFixed(2)+' MiB':'Source';
        return {triangles:mesh.count*triangles,count:mesh.count,draws:1,detail:true,shadow:true,note};
      },
      dispose(){
        if(asset)asset.dispose();
        else{mesh.dispose();mesh.material.dispose();template.dispose()}
      }
    };
  }
};
