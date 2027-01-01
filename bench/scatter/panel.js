import {families,describe} from './library.js';

const $=s=>document.querySelector(s);
function makeButton(field,value,title,pressed){
  const el=document.createElement('button');
  el.dataset[field]=value;el.textContent=title;
  if(pressed!==undefined)el.setAttribute('aria-pressed',String(pressed));
  return el;
}
export function createPanel(){
  document.body.insertAdjacentHTML('afterbegin',`
<header><b>Scatter Studio</b><div class="species" aria-label="Object families"></div>
<nav id="files"><button data-action="save">Save</button><button data-action="load">Load</button></nav>
<input hidden id="file" type="file"></header>
<section><aside>
<span class="tag"></span><h1></h1><i></i>
<div id="options"></div>
<div class="data"><strong></strong> triangles &nbsp;·&nbsp; <span id="draws"></span><div id="levels"></div></div>
</aside><main><output id="report" role="status"></output><output id="fps"></output></main></section>
<footer><span id="hint">Drag to orbit · Pinch to zoom</span>
<nav id="tools"><button data-action="frame">Frame</button><button data-action="spin">Turntable</button><button data-action="wire">Wireframe</button></nav>
<button class="pbr" data-action="pbr">Relief</button><button id="next" data-action="seed">Seed <span></span> &nbsp; ↻</button></footer>`);
  let values,target,filter='all';
  const ui={
    filter(choices){
      if(!Object.hasOwn(choices,filter))filter='all';
      values.filter=filter;
      if(Object.keys(choices).length>1)this.row('Collection','filter',choices);
      return filter==='all'?undefined:filter;
    },
    row(title,key,choices){
      const block=document.createElement('div'),label=document.createElement('label');
      block.className='control';label.textContent=title;
      target=document.createElement('nav');target.setAttribute('aria-label',title);
      block.append(label,target);$('#options').append(block);
      for(const [k,v] of Object.entries(choices))target.append(makeButton(key,k,v,String(values[key])===k));
    },
    action(key,title,pressed,disabled=false){
      const el=makeButton('action',key,title,pressed);
      el.disabled=disabled;target.append(el);
    },
    range(title,key,min,max,step){
      this.row(title,key,{});
      const slider=document.createElement('input'),out=document.createElement('output');
      Object.assign(slider,{type:'range',min,max,step,value:values[key]});
      slider.setAttribute('aria-label',title);slider.dataset.range=key;
      out.id=key;out.textContent=slider.value;
      target.className='slider';target.append(slider,out);
    }
  };
  function show(family,s,object,look,spin){
    const owner=families[family],entry=describe(family,s);
    values={...s,light:look.light};
    $('.species').replaceChildren(...Object.entries(families).map(([id,f])=>makeButton('family',id,f.title,id===family)));
    $('.tag').textContent='Three-kit   /   '+owner.title;
    $('h1').textContent=entry.title;$('i').textContent=entry.subtitle;
    $('#options').replaceChildren();
    if(family!=='baker')ui.row('Library','kind',Object.fromEntries(Object.entries(owner.items).map(([id,item])=>[id,item.tab??item.title??item.name])));
    owner.controls(s,ui,object);
    if(['plants','hedges','rocks'].includes(family)){
      ui.row('Asset','asset',{});
      ui.action('bake','Bake asset');
    }
    if(family==='baker'){
      const hint=document.createElement('small');
      hint.className='explain';
      hint.textContent='Save keeps the recipe. Export stores one finished mesh and its maps. Load accepts both.';
      $('#options').append(hint);
    }
    if(family==='terrain'){
      const hint=document.createElement('small');
      hint.className='explain';
      hint.textContent='Hybrid bakes the soil and keeps plants and rocks live.';
      $('#options').append(hint);
    }
    ui.row('Light','light',{day:'Daylight',sunset:'Sunset',rim:'Backlight',side:'Raking'});
    for(const [key,value] of Object.entries({wire:look.wire,pbr:look.pbr,spin}))$('[data-action='+key+']').setAttribute('aria-pressed',value);
    $('#next span').textContent=String(s.seed).padStart(3,'0');
    $('[data-action=save]').disabled=object.canSave===false;
  }
  function stats({count,triangles,draws,note,detail,highest},s){
    $('strong').textContent=triangles.toLocaleString('en-US');
    $('#draws').textContent=draws+' draw'+(draws===1?'':'s');
    $('#levels').textContent=count+' visible'+(note?' · '+note:'');
    $('.pbr').disabled=!detail;
    if(s.auto&&highest!==undefined&&$('#manual')){
      const slider=$('[data-range=manual]');
      slider.value=highest;$('#manual').textContent=Number(slider.value).toFixed(2);
    }
  }
  return {show,stats,setFilter(id){filter=id},stage:$('main'),file:$('#file'),
    report(message){$('#report').textContent=message},fps(value){$('#fps').textContent=value}};
}
