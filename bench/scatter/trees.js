import * as T from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {blueCedar,greenSpruce} from './cedar.js';
import {silverBirch} from './birch.js';
import {commonOak} from './oak.js';
import {barkTypes} from './bark.js';

const views={tree:'Whole tree',under:'Underneath',above:'Above',branch:'Bough',trunk:'Trunk',fork:'Fork'};
export const trees={
  title:'Trees',items:{
    blueCedar:{title:'Blue Atlas cedar',latin:"Cedrus atlantica ‘Glauca’",bark:'plated',grow:blueCedar},
    oak:{title:'Common oak',latin:'Quercus robur',bark:'furrowed',grow:commonOak},
    birch:{title:'Silver birch',latin:'Betula pendula · Bouleau',bark:'paper',grow:silverBirch},
    greenSpruce:{title:'Green spruce',latin:'Picea abies',bark:'scaly',grow:greenSpruce},
  },
  defaults:{kind:'blueCedar',seed:41,view:'tree',bark:'auto',strength:100},
  controls(s,ui){
    ui.row('View','view',views);
    const options={auto:'Species'};
    for(const [id,item] of Object.entries(barkTypes))options[id]=item.title;
    ui.row('Bark','bark',options);
    ui.range('Normals','strength',0,160,5);
    ui.row('Asset','asset',{});
    ui.action('glb','Export GLB');
  },
  change(s,key){if(key==='view')return 'frame';if(key==='strength')return 'update'},
  validate(s){return Object.hasOwn(views,s.view)&&
    (s.bark===undefined||s.bark==='auto'||(typeof s.bark==='string'&&Object.hasOwn(barkTypes,s.bark)))&&
    (s.strength===undefined||(Number.isFinite(s.strength)&&s.strength>=0&&s.strength<=160))},
  create(s){
    s.bark??=trees.defaults.bark;s.strength??=trees.defaults.strength;
    const item=trees.items[s.kind],type=s.bark==='auto'?item.bark:s.bark;
    const root=item.grow(s.seed,type),{geometry,material}=root,bounds=geometry.boundingBox;
    const centre=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3());
    return {
      root,bounds,
      get ground(){return s.view==='tree'||s.view==='above'?'shadow':false},
      frame(){
        const {target,radius,joint}=root.wood;
        if(s.view==='fork'&&joint){
          const dir=joint.normal.clone(),side=new T.Vector3(dir.z,0,-dir.x);
          dir.addScaledVector(side,dir.z>0?1.45:-1.45);
          dir.y=-.14;
          return {centre:joint.centre.clone().addScaledVector(joint.axis,joint.radius*.6),dir,distance:joint.radius*10};
        }
        if(s.view==='trunk'||s.view==='fork'){
          return {centre:target,dir:new T.Vector3(.44,.02,1),distance:radius*3.85};
        }
        if(s.kind==='birch'){
          if(s.view==='under')return {centre:new T.Vector3(.12,4.7,0),dir:new T.Vector3(.4,-1,.46),distance:4.15};
          if(s.view==='branch')return {centre:new T.Vector3(.15,5,2.2),dir:new T.Vector3(.25,.06,1),distance:3.26};
        }
        if(s.kind==='oak'){
          if(s.view==='under')return {centre:new T.Vector3(.16,3.55,0),dir:new T.Vector3(.47,-1,.54),distance:3.37};
          if(s.view==='branch')return {centre:new T.Vector3(.5,4,3.1),dir:new T.Vector3(.24,.12,1),distance:3.05};
        }
        if(s.kind==='greenSpruce'){
          if(s.view==='under')return {centre:new T.Vector3(0,3.8,0),dir:new T.Vector3(.18,-1,.16),distance:3.55};
          if(s.view==='branch')return {centre:new T.Vector3(0,2.4,2.8),dir:new T.Vector3(.2,.07,1),distance:3.6};
        }
        if(s.view==='under')return {centre:new T.Vector3(1.7,4.5,1.3),dir:new T.Vector3(-.25,-1,-.28),distance:4.65};
        if(s.view==='branch')return {centre:new T.Vector3(0,4,6),dir:new T.Vector3(.2,.07,1),distance:7};
        const dir=new T.Vector3(...(s.view==='above'?[.08,1,.1]:[.40,.08,1]));
        return {centre,dir,radius:size.y*.56,points:geometry.attributes.position.array};
      },
      update({pbr=true}={}){
        material.normalScale.setScalar(pbr?s.strength/100:0);
        return {triangles:geometry.index.count/3,count:1,draws:1,note:barkTypes[type].title+' bark',detail:true};
      },
      async exportGLB(){
        const model=root.clone();
        model.material=material.clone();model.material.wireframe=false;
        try{return await new GLTFExporter().parseAsync(model,{binary:true})}
        finally{model.material.dispose()}
      },
      dispose(){geometry.dispose();material.map.dispose();material.normalMap.dispose();material.dispose()}
    };
  }
};
