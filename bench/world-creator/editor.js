import {WORLD_LIMITS,validateWorldDocument} from '../../src/worldkit/index.js';
const $=id=>document.getElementById(id);
const copy=doc=>JSON.parse(JSON.stringify(doc));
const quantize=(v,step)=>Math.round(v/step)*step;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function createEditor({getDoc,commit,registry,report}) {
  let selected='', serial=0;
  const field=(root,label,key,value,{choices,min,max,step=.1}={})=>{
    const row=document.createElement('label'),input=document.createElement(choices?'select':'input');row.append(document.createTextNode(label),input);
    input.dataset.key=key;
    if(choices){for(const [v,n] of choices){const option=document.createElement('option');option.value=v;option.textContent=n;input.append(option);}}
    else{input.type='number';if(min!==undefined)input.min=min;if(max!==undefined)input.max=max;input.step=step;}
    input.value=value;root.append(row);return input;
  };
  const value=(root,key)=>root.querySelector('[data-key="'+key+'"]')?.value;
  const number=(root,key)=>{const v=value(root,key);if(v===undefined||v.trim()==='')throw Error('Missing '+key);return Number(v);};
  const all=doc=>[...doc.water,...doc.links,...doc.boundaries,...doc.objects];
  const nextId=doc=>{let id;do{id='item-'+(++serial);}while(all(doc).some(o=>o.id===id));return id;};
  const waterChoices=(doc,filter=()=>true)=>doc.water.filter(filter).map(w=>[w.id,w.id+' · '+w.kind]);
  const attempt=fn=>{try{fn();}catch(e){report(e.message);}};
  const update=fn=>attempt(()=>{const d=copy(getDoc());fn(d);validateWorldDocument(d);commit(d);});
  function toolOptions(){
    const root=$('tool-options'),doc=getDoc(),tool=$('tool').value;root.replaceChildren();
    if(tool==='dig')field(root,'Radius · m','radius',doc.settings.digRadius,{min:.05,max:3,step:.05});
    if(tool==='rock'){
      field(root,'Library','assetId','nature.rock',{choices:registry.list().map(a=>[a.id,a.label])});
      field(root,'Environment','environment','woodland',{choices:['alpine','desert','coast','woodland'].map(v=>[v,v])});
      field(root,'Mode','mode','boulder',{choices:['stone','boulder','scatter','cliff'].map(v=>[v,v])});
      field(root,'Size multiplier','size',.7,{min:.25,max:3,step:.05});
      field(root,'Seed','seed',doc.seed,{min:0,max:65535,step:1});
    }
    if(['basin','sea','reach'].includes(tool)){
      field(root,'Span · m','span',2,{min:doc.settings.cell*2,max:12,step:doc.settings.cell});
      if(tool==='reach'){field(root,'Destination','to',doc.water.find(w=>w.kind!=='reach')?.id??'',{choices:waterChoices(doc,w=>w.kind!=='reach')});field(root,'Direction','direction','1',{choices:[['1','Right'],['-1','Left']]});}
    }
  }
  function connectionOptions(){
    const root=$('connection-options'),doc=getDoc(),kind=$('connection').value;root.replaceChildren();
    if(kind==='source'||kind==='sink'){
      const choices=waterChoices(doc,w=>w.kind!=='sea');field(root,'Target','target',choices[0]?.[0]??'',{choices});field(root,'Flow · L/s','rate',50,{min:0,max:100000,step:5});
    }else{
      const choices=waterChoices(doc,w=>w.kind!=='reach');field(root,'From','from',choices[0]?.[0]??'',{choices});field(root,'To','to',choices[1]?.[0]??'',{choices});
      if(kind==='pipe'){field(root,'Height · m','height',0,{step:.1});field(root,'Bore · m²','bore',.05,{min:.0001,step:.005});}
      else{field(root,'Lip x · m','at',0,{step:.1});field(root,'Sill · m','sill',1,{step:.1});field(root,'Direction','direction','1',{choices:[['1','Right'],['-1','Left']]});}
    }
    field(root,'Opening','open',1,{min:0,max:1,step:.05});
  }
  function showProperties(){
    const doc=getDoc(),root=$('properties'),item=all(doc).find(o=>o.id===selected);root.replaceChildren();
    $('apply').disabled=$('delete').disabled=!item;
    if(!item)return;
    const label=document.createElement('p');label.textContent=item.id+' · '+(item.kind??item.assetId);root.append(label);
    if(item.x){field(root,'Start x','x0',item.x[0],{step:doc.settings.cell});field(root,'End x','x1',item.x[1],{step:doc.settings.cell});if(item.level!==undefined)field(root,'Initial level','level',item.level);}
    if(item.kind==='sea')field(root,'Swell · m','swell',item.swell??.12,{min:0,max:1});
    if(item.rate!==undefined)field(root,'Flow · L/s','rate',item.rate*1000,{min:0,step:5});
    if(item.open!==undefined)field(root,'Opening','open',item.open,{min:0,max:1,step:.05});
    if(item.kind==='pipe'){field(root,'Height · m','height',item.height);field(root,'Bore · m²','bore',item.bore,{min:.0001,step:.005});}
    if(item.kind==='spill'){field(root,'Lip x','at',item.at);field(root,'Sill','sill',item.sill);}
    if(item.position){item.position.forEach((v,i)=>field(root,['X','Y','Z'][i],'p'+i,v));if(item.assetId==='nature.rock'){field(root,'Size multiplier','size',item.params.size??1,{min:.25,max:3,step:.05});field(root,'Seed','seed',item.params.seed??1,{min:0,max:65535,step:1});}}
  }
  function refresh(){
    const doc=getDoc(),list=$('objects');list.replaceChildren();
    for(const o of all(doc)){const option=document.createElement('option');option.value=o.id;option.textContent=(o.kind??o.assetId)+' · '+o.id;list.append(option);}
    if(!all(doc).some(o=>o.id===selected))selected='';
    list.value=selected;showProperties();toolOptions();connectionOptions();
  }
  $('tool').onchange=toolOptions;$('connection').onchange=connectionOptions;
  $('objects').onchange=()=>{selected=$('objects').value;showProperties();};
  $('add-connection').onclick=()=>update(doc=>{
    const root=$('connection-options'),kind=$('connection').value,id=nextId(doc),open=number(root,'open');
    if(kind==='source'||kind==='sink')doc.boundaries.push({id,kind,open,target:value(root,'target'),rate:number(root,'rate')/1000});
    else{const link={id,kind,open,from:value(root,'from'),to:value(root,'to')};if(kind==='pipe')Object.assign(link,{height:number(root,'height'),bore:number(root,'bore')});else Object.assign(link,{at:number(root,'at'),sill:number(root,'sill'),direction:number(root,'direction')});doc.links.push(link);}selected=id;
  });
  $('apply').onclick=()=>update(doc=>{const o=all(doc).find(o=>o.id===selected),root=$('properties');if(!o)return;
    for(const key of ['level','swell','open','height','bore','at','sill'])if(value(root,key)!==undefined)o[key]=number(root,key);
    if(o.x)o.x=[number(root,'x0'),number(root,'x1')];if(o.rate!==undefined)o.rate=number(root,'rate')/1000;
    if(o.position){o.position=[0,1,2].map(i=>number(root,'p'+i));if(value(root,'size')!==undefined)o.params.size=number(root,'size');if(value(root,'seed')!==undefined)o.params.seed=number(root,'seed');}
  });
  $('delete').onclick=()=>update(doc=>{
    const removed=new Set([selected]);let changed=true;
    while(changed){changed=false;for(const w of doc.water)if(w.kind==='reach'&&removed.has(w.to)&&!removed.has(w.id)){removed.add(w.id);changed=true;}}
    doc.water=doc.water.filter(w=>!removed.has(w.id));doc.links=doc.links.filter(l=>!removed.has(l.id)&&!removed.has(l.from)&&!removed.has(l.to));doc.boundaries=doc.boundaries.filter(b=>!removed.has(b.id)&&!removed.has(b.target));doc.objects=doc.objects.filter(o=>!removed.has(o.id));selected='';
  });
  return {refresh,tool:()=>$('tool').value,digRadius:()=>number($('tool-options'),'radius'),
    place(x,y){
      update(doc=>{
        const tool=$('tool').value,root=$('tool-options'),cell=doc.settings.cell,[left,right]=doc.bounds.x,[bottom,top]=doc.bounds.y;
        x=clamp(quantize(x,cell),left,right);y=clamp(quantize(y,cell),bottom+cell,top-cell);
        if(tool==='terrain'){const index=doc.terrain.findIndex(p=>Math.abs(p[0]-x)<cell/2);if(index>=0)doc.terrain[index]=[doc.terrain[index][0],y];else{doc.terrain.push([x,y]);doc.terrain.sort((a,b)=>a[0]-b[0]);}return;}
        if(tool==='dig'){doc.digs.push([x,y,number(root,'radius')]);return;}
        const id=nextId(doc);selected=id;
        if(tool==='rock'){doc.objects.push({id,assetId:value(root,'assetId'),position:[x,y,-.6],params:{environment:value(root,'environment'),mode:value(root,'mode'),size:number(root,'size'),seed:number(root,'seed')}});return;}
        const width=number(root,'span'),a=clamp(quantize(x-width/2,cell),left,right),b=clamp(quantize(x+width/2,cell),left,right);
        const w={id,kind:tool,x:[a,b]};
        if(tool==='reach')Object.assign(w,{to:value(root,'to'),direction:number(root,'direction')});else w.level=y;
        doc.water.push(w);
      });
    }
  };
}
