import * as T from 'three';
import {catalogue,generate,growthModel} from './catalogue.js';
import {plantMaterial} from './surface.js';
import {breeze,currentWind} from './breeze.js';
import {prepare} from './studio.js';
import {gust} from './seed-flight.js';
import {lifeControls,lifecycle,speeds,validAge} from './lifecycle.js';
import {livingMesh} from './growth.js';

export const plants={
  title:'Plants',items:catalogue,
  defaults:{seed:41,kind:'dandelion',view:'bloom',quality:'macro'},
  controls(s,ui,object){
    const info=catalogue[s.kind];
    if(s.quality!=='old'){
      const views=info.life?{life:'Life cycle'}:{};
      views.whole=s.kind==='leafLitter'?'Whole group':info.life?'Plant':'Whole plant';
      views.bloom=info.part;
      if(s.kind==='dandelion')views.clock='Seed head';
      ui.row('View','view',views);
      if(object.life)lifeControls(ui,object.life);
      if(s.view==='clock')ui.action('blow',object.spent?'Restore':'Blow seeds');
    }
    if(object.life)ui.row('Detail','quality',{field:'Field',macro:'Close-up'});
    else if(info.site?.motion==='current'){
      ui.row('Detail','quality',{field:'Field',macro:'Fine'});
      ui.action('wind','Current',s.wind);
    }else ui.row('Detail','quality',{old:'Original',field:'Field',macro:'Close-up'});
  },
  change(s,key){
    if(key==='kind')s.view=['clover','fern','leafLitter'].includes(s.kind)?'whole':'bloom';
    if(catalogue[s.kind].site?.motion==='current'&&key==='kind'){
      s.view='whole';s.wind=true;
      if(s.quality==='old')s.quality='field';
    }
    if(s.quality==='old')s.view='whole';
    if(s.view!=='life'&&s.age!==undefined){
      delete s.age;delete s.speed;delete s.follow;
    }
    if(s.view==='life'){
      s.age??=0;s.speed??=1;s.follow??=true;
      if(key==='speed')return 'update';
      if(key==='follow')return 'frame';
    }
    if(s.kind!=='dandelion'&&s.view==='clock')s.view='bloom';
  },
  validate(s){
    if(s.view==='life')return !!catalogue[s.kind].life&&validAge(s.age)&&
      typeof s.speed==='number'&&Object.hasOwn(speeds,s.speed)&&typeof s.follow==='boolean'&&
      ['field','macro'].includes(s.quality);
    if(s.age!==undefined)return false;
    if(catalogue[s.kind].site?.motion==='current'&&(s.quality==='old'||typeof s.wind!=='boolean'))return false;
    return ['whole','bloom','clock'].includes(s.view)&&['old','field','macro'].includes(s.quality)&&
      (s.view!=='clock'||s.kind==='dandelion')&&(s.quality!=='old'||s.view==='whole');
  },
  create(s){
    const life=s.view==='life'?lifecycle(catalogue[s.kind].life,s):null;
    const living=life?livingMesh(growthModel(s.kind,s.seed,s.quality),s):null;
    const model=life?null:generate(s.kind,s.seed,s.quality,s.view==='clock');
    const material=plantMaterial(),geometry=living?.geometry??prepare(model);
    const current=catalogue[s.kind].site?.motion==='current';
    const wind={value:new T.Vector3()};
    let elapsed=0;
    const root=current?new T.InstancedMesh(geometry,material.mat,1):new T.Mesh(geometry,material.mat);
    if(current){
      root.customDepthMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide});
      breeze(material.mat,wind);breeze(root.customDepthMaterial,wind);
    }
    root.castShadow=root.receiveShadow=true;
    const bounds=geometry.boundingBox,info=catalogue[s.kind];
    let flight;
    return {
      root,bounds,life,spent:false,
      frame(){
        const dir=new T.Vector3(...info.angle);
        if(living)return living.frame(dir);
        const close=s.view!=='whole'&&model.focus;
        if(close&&s.kind==='fern')dir.set(.1,.18,1);
        if(!close&&s.kind==='dandelion')dir.y=.48;
        return {dir,centre:close?new T.Vector3(...model.focus):bounds.getCenter(new T.Vector3()),
          radius:close?model.radius*1.17:null,points:close?null:model.position};
      },
      action(key){
        if(life&&key==='play')life.toggle();
        if(current&&key==='wind')s.wind=!s.wind;
        if(key!=='blow'||!model?.fruits)return;
        if(this.spent)return 'rebuild';
        this.spent=true;flight=gust(geometry,model);
      },
      animate(dt){
        if(life){life.advance(dt);return true}
        if(current){elapsed+=dt;currentWind(wind,elapsed,s.wind)}
        if(!flight)return false;
        if(!flight(dt))flight=null;
        return true;
      },
      get active(){return !!life?.playing||!!flight||current&&s.wind},
      update({pbr}){
        if(current)currentWind(wind,elapsed,s.wind);
        material.configure(info.profile,pbr&&s.quality!=='old');
        if(living){
          const changed=living.update();
          return {count:1,triangles:geometry.drawRange.count/3,draws:1,detail:true,
            shadow:changed,track:changed&&s.follow,life};
        }
        return {count:1,triangles:model.position.length/9,draws:1,detail:s.quality!=='old'};
      },
      dispose(){life?.pause();flight=null;root.customDepthMaterial?.dispose();root.dispose?.();geometry.dispose();material.mat.dispose()}
    };
  }
};
