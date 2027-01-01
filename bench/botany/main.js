import * as T from 'three';
import {catalogue,generate} from './catalogue.js';
import {plantMaterial} from './surface.js';
import {breeze,currentWind} from './breeze.js';
import {prepare} from './studio.js';

export const plants={
  title:'Plants',items:catalogue,
  defaults:{seed:41,kind:'dandelion',view:'bloom',quality:'macro'},
  controls(s,ui,object){
    const info=catalogue[s.kind];
    if(s.quality!=='old'){
      const views={whole:s.kind==='leafLitter'?'Whole group':'Whole plant',bloom:info.part};
      if(s.kind==='dandelion')views.clock='Seed head';
      ui.row('View','view',views);
      if(s.view==='clock')ui.action('blow',object.spent?'Restore':'Blow seeds');
    }
    if(info.site?.motion==='current'){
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
    if(s.kind!=='dandelion'&&s.view==='clock')s.view='bloom';
  },
  validate(s){
    if(catalogue[s.kind].site?.motion==='current'&&(s.quality==='old'||typeof s.wind!=='boolean'))return false;
    return ['whole','bloom','clock'].includes(s.view)&&['old','field','macro'].includes(s.quality)&&
      (s.view!=='clock'||s.kind==='dandelion')&&(s.quality!=='old'||s.view==='whole');
  },
  create(s){
    const model=generate(s.kind,s.seed,s.quality,s.view==='clock');
    const material=plantMaterial(),geometry=prepare(model);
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
      root,bounds,spent:false,
      frame(){
        const close=s.view!=='whole'&&model.focus;
        const dir=new T.Vector3(...info.angle);
        if(close&&s.kind==='fern')dir.set(.1,.18,1);
        if(!close&&s.kind==='dandelion')dir.y=.48;
        return {dir,centre:close?new T.Vector3(...model.focus):bounds.getCenter(new T.Vector3()),
          radius:close?model.radius*1.17:null,points:close?null:model.position};
      },
      action(key){
        if(current&&key==='wind')s.wind=!s.wind;
        if(key!=='blow'||!model.fruits)return;
        if(this.spent)return 'rebuild';
        this.spent=true;flight=gust(geometry,model);
      },
      animate(dt){
        if(current){elapsed+=dt;currentWind(wind,elapsed,s.wind)}
        if(!flight)return false;
        if(!flight(dt))flight=null;
        return true;
      },
      get active(){return !!flight||current&&s.wind},
      update({pbr}){
        if(current)currentWind(wind,elapsed,s.wind);
        material.configure(info.profile,pbr&&s.quality!=='old');
        return {count:1,triangles:model.position.length/9,draws:1,detail:s.quality!=='old'};
      },
      dispose(){flight=null;root.customDepthMaterial?.dispose();root.dispose?.();geometry.dispose();material.mat.dispose()}
    };
  }
};

function gust(geometry,{position:source,fruits:particles}){
  const attr=geometry.attributes.position;
  const centre=new T.Vector3(),p=new T.Vector3(),rot=new T.Quaternion(),to=new T.Quaternion(),direction=new T.Vector3();
  let time=0;
  return dt=>{
    time+=dt;
    for(const f of particles){
      const t=time-f.delay;
      if(t<=0||f.axis.x<-.33)continue;
      // The seeds turn until the fruit hangs beneath the plume. Horizontal drag eases them into the breeze.
      const distance=f.speed*.062*(t-.135*(1-Math.exp(-t/.135)));
      centre.copy(f.origin);
      centre.x+=distance;centre.z+=distance*f.side+.002*Math.sin(t*5+f.spin)*Math.min(t*4,1);
      centre.y+=.028*f.up*(1-Math.exp(-t*2))-.008*t+.002*(Math.sin(t*4+f.spin)-Math.sin(f.spin));
      direction.set(.22+.18*Math.cos(4*t+f.spin),1,.26*Math.sin(3*t+f.spin)).normalize();
      to.setFromUnitVectors(f.axis,direction);
      rot.identity().slerp(to,1-Math.exp(-t*5));
      for(let k=f.start;k<f.end;k++){
        p.fromArray(source,k*3).sub(f.origin).applyQuaternion(rot).add(centre);
        attr.setXYZ(k,p.x,p.y,p.z);
      }
    }
    attr.needsUpdate=true;geometry.computeVertexNormals();
    return time<5.5;
  };
}
