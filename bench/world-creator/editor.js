import {WORLD_LIMITS,validateWorldDocument,WORLD_SURFACES} from '../../src/worldkit/index.js';
import {moveWorldAsset} from './edit-commands.js';
import {SECTION_ICE} from '../../src/worldkit/ice-policy.js';
const $=id=>document.getElementById(id);
const copy=doc=>JSON.parse(JSON.stringify(doc));
const quantize=(v,step)=>Math.round(v/step)*step;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function createEditor({getDoc,commit,registry,report,onSelection=()=>{}}) {
  let selected='', serial=0,lastTool='',lastAsset='';
  const toolValues=new Map();
  const remember=(root,key)=>{if(key)toolValues.set(key,Object.fromEntries([...root.querySelectorAll('[data-key]')].map(e=>[e.dataset.key,e.value])));};
  const restore=(root,key)=>{const saved=toolValues.get(key)??{};for(const e of root.querySelectorAll('[data-key]'))if(saved[e.dataset.key]!==undefined&&(!e.options||[...e.options].some(o=>o.value===saved[e.dataset.key])))e.value=saved[e.dataset.key];};
  const field=(root,label,key,value,{choices,min,max,step=.1}={})=>{
    const row=document.createElement('label'),input=document.createElement(choices?'select':'input');row.append(document.createTextNode(label),input);
    input.dataset.key=key;
    if(choices){for(const [v,n] of choices){const option=document.createElement('option');option.value=v;option.textContent=n;input.append(option);}}
    else{input.type='number';if(min!==undefined)input.min=min;if(max!==undefined)input.max=max;input.step=step;}
    input.value=value;root.append(row);return input;
  };
  const value=(root,key)=>root.querySelector('[data-key="'+key+'"]')?.value;
  const number=(root,key)=>{const v=value(root,key);if(v===undefined||v.trim()==='')throw Error('Missing '+key);return Number(v);};
  const all=doc=>[...doc.water,...doc.links,...doc.boundaries,...doc.objects,...(doc.surfaceZones??[])];
  const nextId=doc=>{let id;do{id='item-'+(++serial);}while(all(doc).some(o=>o.id===id));return id;};
  const waterChoices=(doc,filter=()=>true)=>doc.water.filter(filter).map(w=>[w.id,w.id+' · '+w.kind]);
  const attempt=fn=>{try{return fn();}catch(e){report(e.message);return false;}};
  const update=fn=>attempt(()=>{const d=copy(getDoc());fn(d);validateWorldDocument(d);commit(d);return true;});
  function assetFields(item){return registry.list().find(a=>a.id===item.assetId)?.fields??[];}
  function readParams(root,item){const entry=registry.list().find(a=>a.id===item.assetId);return {...item.params,...Object.fromEntries((entry?.fields??[]).map(f=>[f.key,f.choices?value(root,f.key):number(root,f.key)]))};}
  function toolOptions(){
    const root=$('tool-options'),doc=getDoc(),tool=$('tool').value;remember(root,lastTool);root.replaceChildren();lastTool=tool;
    if(tool==='dig'||tool==='fill')field(root,'Radius · m','radius',doc.settings.digRadius,{min:.05,max:3,step:.05});
    if(tool==='rock'){
      const entries=registry.list().filter(a=>!a.id.startsWith('imported.')||(doc.models??[]).some(m=>m.id===a.id));
      const select=field(root,'Library','assetId',lastAsset||entries[0]?.id||'',{choices:entries.map(a=>[a.id,a.category+' · '+a.label])});
      const params=document.createElement('div');root.append(params);
      const sync=()=>{params.replaceChildren();const entry=entries.find(a=>a.id===select.value);if(entry)for(const f of entry.fields)field(params,f.label,f.key,entry.defaults[f.key],f);};
      restore(root,tool);select.onchange=()=>{lastAsset=select.value;sync();};sync();
      field(root,'Placement depth','layer','back',{choices:[['front','Foreground'],['play','Gameplay'],['back','Background']]});
    }
    if(tool==='surface'){field(root,'Material','material','mud',{choices:Object.entries(WORLD_SURFACES).map(([id,s])=>[id,s.label])});field(root,'Span · m','span',2,{min:doc.settings.cell,max:12,step:doc.settings.cell});}
    if(['basin','sea','reach'].includes(tool)){
      field(root,'Span · m','span',2,{min:doc.settings.cell*2,max:12,step:doc.settings.cell});
      if(tool==='reach'){field(root,'Destination','to',doc.water.find(w=>w.kind!=='reach')?.id??'',{choices:waterChoices(doc,w=>w.kind!=='reach')});field(root,'Direction','direction','1',{choices:[['1','Right'],['-1','Left']]});}
    }
    restore(root,tool);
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
    $('apply').disabled=$('delete').disabled=!item;$('duplicate').disabled=!item?.position;
    onSelection(item?.position?item.id:'');if(!item)return;
    const label=document.createElement('p');label.textContent=item.id+' · '+(item.kind??item.assetId);root.append(label);
    if(item.x){field(root,'Start x','x0',item.x[0],{step:doc.settings.cell});field(root,'End x','x1',item.x[1],{step:doc.settings.cell});if(item.level!==undefined)field(root,'Initial level','level',item.level);}
    if(item.kind==='surface')field(root,'Material','material',item.material,{choices:Object.entries(WORLD_SURFACES).map(([id,s])=>[id,s.label])});
    if(item.kind==='basin'){field(root,'Frozen pond','frozen',item.ice?.frozen?'yes':'no',{choices:[['no','No'],['yes','Yes']]});field(root,'Break energy · J','breakEnergy',item.ice?.breakEnergy??SECTION_ICE.breakEnergy,{min:SECTION_ICE.minEnergy,max:SECTION_ICE.maxEnergy,step:1});}
    if(item.kind==='sea')field(root,'Swell · m','swell',item.swell??.12,{min:0,max:1});
    if(item.rate!==undefined)field(root,'Flow · L/s','rate',item.rate*1000,{min:0,step:5});
    if(item.open!==undefined)field(root,'Opening','open',item.open,{min:0,max:1,step:.05});
    if(item.kind==='pipe'){field(root,'Height · m','height',item.height);field(root,'Bore · m²','bore',item.bore,{min:.0001,step:.005});}
    if(item.kind==='spill'){field(root,'Lip x','at',item.at);field(root,'Sill','sill',item.sill);}
    if(item.position){item.position.forEach((v,i)=>field(root,['X','Y','Z'][i],'p'+i,v));const entry=registry.list().find(a=>a.id===item.assetId);for(const f of assetFields(item))field(root,f.label,f.key,item.params[f.key]??entry.defaults[f.key],f);}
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
    if(o.x)o.x=[number(root,'x0'),number(root,'x1')];if(o.kind==='surface')o.material=value(root,'material');if(o.kind==='basin'){if(value(root,'frozen')==='yes')o.ice={frozen:true,breakEnergy:number(root,'breakEnergy')};else delete o.ice;}if(o.rate!==undefined)o.rate=number(root,'rate')/1000;
    if(o.position){o.position=[0,1,2].map(i=>number(root,'p'+i));o.params=readParams(root,o);}
  });
  $('duplicate').onclick=()=>update(doc=>{const source=doc.objects.find(o=>o.id===selected);if(!source)return;const asset=copy(source);asset.id=nextId(doc);asset.position[0]=clamp(asset.position[0]+doc.settings.cell*3,doc.bounds.x[0],doc.bounds.x[1]);doc.objects.push(asset);selected=asset.id;});
  $('delete').onclick=()=>update(doc=>{
    const removed=new Set([selected]);let changed=true;
    while(changed){changed=false;for(const w of doc.water)if(w.kind==='reach'&&removed.has(w.to)&&!removed.has(w.id)){removed.add(w.id);changed=true;}}
    doc.water=doc.water.filter(w=>!removed.has(w.id));doc.links=doc.links.filter(l=>!removed.has(l.id)&&!removed.has(l.from)&&!removed.has(l.to));doc.boundaries=doc.boundaries.filter(b=>!removed.has(b.id)&&!removed.has(b.target));doc.objects=doc.objects.filter(o=>!removed.has(o.id));if(doc.surfaceZones)doc.surfaceZones=doc.surfaceZones.filter(o=>!removed.has(o.id));selected='';
  });
  return {refresh,selectObject(id){selected=all(getDoc()).some(o=>o.id===id)?id:'';$('objects').value=selected;showProperties();},moveAsset(id,x,y){return update(doc=>{moveWorldAsset(doc,id,x,y);selected=id;});},selectAsset(id){$('tool').value='rock';toolOptions();const select=$('tool-options').querySelector('[data-key="assetId"]');select.value=id;select.dispatchEvent(new Event('change'));},stroke(points){update(doc=>{const tool=$('tool').value;if(tool!=='dig'&&tool!=='fill')return;const r=number($('tool-options'),'radius'),[left,right]=doc.bounds.x,[bottom,top]=doc.bounds.y;for(const [x,y] of points){if(x<left||x>right||y<bottom||y>top)continue;(doc.sculpt??=[]).push({kind:tool,disc:[x,y,r]});}});},tool:()=>$('tool').value,digRadius:()=>number($('tool-options'),'radius'),
    place(x,y){
      update(doc=>{
        const tool=$('tool').value,root=$('tool-options'),cell=doc.settings.cell,[left,right]=doc.bounds.x,[bottom,top]=doc.bounds.y;
        x=clamp(quantize(x,cell),left,right);y=clamp(quantize(y,cell),bottom+cell,top-cell);
        if(tool==='select'||tool==='navigate'||tool==='break-ice'||tool==='ripple')return;
        if(tool==='terrain'){const index=doc.terrain.findIndex(p=>Math.abs(p[0]-x)<cell/2);if(index>=0)doc.terrain[index]=[doc.terrain[index][0],y];else{doc.terrain.push([x,y]);doc.terrain.sort((a,b)=>a[0]-b[0]);}return;}
        if(tool==='dig'||tool==='fill'){(doc.sculpt??=[]).push({kind:tool,disc:[x,y,number(root,'radius')]});return;}
        const id=nextId(doc);selected=id;
        if(tool==='rock'){const asset={id,assetId:value(root,'assetId'),position:[x,y,value(root,'layer')==='front'?doc.settings.thickness/2+1:value(root,'layer')==='play'?0:-doc.settings.thickness/2-.6],params:{}};asset.params=readParams(root,asset);doc.objects.push(asset);return;}
        const width=number(root,'span'),a=clamp(quantize(x-width/2,cell),left,right),b=clamp(quantize(x+width/2,cell),left,right);
        if(tool==='surface'){(doc.surfaceZones??=[]).push({id,kind:'surface',x:[a,b],material:value(root,'material')});return;}
        const w={id,kind:tool,x:[a,b]};
        if(tool==='reach')Object.assign(w,{to:value(root,'to'),direction:number(root,'direction')});else w.level=y;
        doc.water.push(w);
      });
    }
  };
}
