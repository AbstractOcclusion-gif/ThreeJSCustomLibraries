import {families,describe} from './library.js';
import {sources} from './catalogue.js';

const $=s=>document.querySelector(s);
function text(selector,value){
  const element=$(selector);
  if(element.textContent!==value)element.textContent=value;
}
function makeButton(field,value,title,pressed){
  const el=document.createElement('button');
  el.dataset[field]=value;el.textContent=title;
  if(pressed!==undefined)el.setAttribute('aria-pressed',String(pressed));
  return el;
}
export function createPanel(){
  document.body.insertAdjacentHTML('afterbegin',`
<header><button id="backToLibrary" data-action="library">← &nbsp; Library</button>
<nav id="files"><button data-action="save">Save recipe</button><button data-action="load">Open file</button></nav>
<input hidden id="file" type="file"></header>
<section><aside>
<span class="tag"></span><h1></h1><i></i>
<div id="options"></div>
<div class="data"><strong></strong> triangles &nbsp;·&nbsp; <span id="draws"></span><div id="levels"></div></div>
</aside><main><output id="report" role="status"></output><output id="fps"></output></main></section>
<footer><span id="hint">Drag to orbit · Pinch to zoom</span>
<nav id="tools"><button data-action="frame">Recenter</button><button data-action="spin">Rotate</button><button data-action="wire">Wireframe</button></nav>
<button class="pbr" data-action="pbr">Relief</button><button id="next" data-action="seed">New variation · <span></span></button></footer>`);
  let values,target;
  const ui={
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
      if(key==='age'){
        const block=target.parentElement;
        const phase=document.createElement('span');
        phase.id='phase';block.querySelector('label').append(phase);
        block.classList.add('age');
      }
    }
  };
  function show(family,s,object,look,spin){
    const owner=families[family],entry=describe(family,s);
    values={...s,light:look.light};
    $('.tag').textContent=family==='baker'?'Export · .3kit':owner.title;
    $('h1').textContent=entry.title;$('i').textContent=entry.subtitle;
    $('#options').replaceChildren();
    owner.controls(s,ui,object);
    if(Object.hasOwn(sources,family)){
      ui.row('Export','asset',{});
      ui.action('bake',object.life?'Bake this age (.3kit)':'Prepare .3kit export');
    }
    if(family==='baker'){
      const hint=document.createElement('small');
      hint.className='explain';
      hint.textContent='Save recipe keeps the settings. Export .3kit stores the finished mesh and maps.';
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
  function reset(){
    $('aside').scrollTop=0;
    $('.data').style.visibility='hidden';
    $('#report').textContent='';
  }
  function stats({count,triangles,draws,note,detail,highest,life},s){
    if(life){
      const age=s.age.toFixed(1),slider=$('[data-range=age]');
      if(slider.valueAsNumber!==Number(age))slider.value=age;
      const stage=life.stage;
      text('#age',age+'%');text('#phase',stage);
      slider.setAttribute('aria-valuetext',age+'% · '+stage);
      const play=$('[data-action=play]'),label=life.playing?'Pause':s.age===100?'Replay':'Play';
      if(play.textContent!==label){
        play.textContent=label;play.setAttribute('aria-pressed',String(life.playing));
      }
    }
    $('.data').style.visibility='';
    text('strong',triangles.toLocaleString('en-US'));
    text('#draws',draws+' draw'+(draws===1?'':'s'));
    text('#levels',count+' visible'+(note?' · '+note:''));
    $('.pbr').disabled=!detail;
    if(s.auto&&highest!==undefined&&$('#manual')){
      const slider=$('[data-range=manual]');
      slider.value=highest;$('#manual').textContent=Number(slider.value).toFixed(2);
    }
  }
  return {show,stats,reset,stage:$('main'),file:$('#file'),
    report(message){$('#report').textContent=message},fps(value){$('#fps').textContent=value}};
}
