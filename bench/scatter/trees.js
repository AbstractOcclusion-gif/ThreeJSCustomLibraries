import * as T from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {blueCedar,greenSpruce} from './cedar.js';

import {commonOak} from './oak.js';

const views={tree:'Whole tree',under:'Underneath',above:'Above',branch:'Bough'};
export const trees={
  title:'Trees',items:{
    blueCedar:{title:'Blue Atlas cedar',latin:"Cedrus atlantica ‘Glauca’",grow:blueCedar},
    oak:{title:'Common oak',latin:'Quercus robur',grow:commonOak},
    greenSpruce:{title:'Green spruce',latin:'Picea abies',grow:greenSpruce},
  },
  defaults:{kind:'blueCedar',seed:41,view:'tree'},
  controls(s,ui){
    ui.row('View','view',views);
    ui.row('Asset','asset',{});
    ui.action('glb','Export GLB');
  },
  change(s,key){if(key==='view')return 'frame'},
  validate(s){return Object.hasOwn(views,s.view)},
  create(s){
    const root=trees.items[s.kind].grow(s.seed),{geometry,material}=root,bounds=geometry.boundingBox;
    const centre=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3());
    return {
      root,bounds,
      get ground(){return s.view==='tree'||s.view==='above'?'shadow':false},
      frame(){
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
      update(){return {triangles:geometry.index.count/3,count:1,draws:1,note:'Seed '+s.seed,shadow:true}},
      async exportGLB(){
        const model=root.clone();
        model.material=material.clone();model.material.wireframe=false;
        try{return await new GLTFExporter().parseAsync(model,{binary:true})}
        finally{model.material.dispose()}
      },
      dispose(){geometry.dispose();material.map.dispose();material.dispose()}
    };
  }
};
