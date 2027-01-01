import {createGpuTimer,summarize} from '../destruction/browser-performance.js';
import {downloadJson} from '../../src/core/presets.js';
import {modes} from './terrain/index.js';

const WARM_MS=850,SAMPLE_MS=4000,DRAIN_MS=1400,MIN_WARM_FRAMES=4,MIN_FRAMES=10;

const rounded=n=>n==null?'—':n.toFixed(1);
export function createComparison(stage,panel,invalidate){
  let timer,report,run,order;
  const {renderer,orbit}=stage;
  const box=document.createElement('div');
  box.id='comparison';box.hidden=true;
  const table=document.createElement('pre'),save=document.createElement('button'),close=document.createElement('button');
  save.textContent='Save results';close.textContent='Close';
  box.append(table,save,close);panel.stage.append(box);
  function reset(){
    if(!run)return;
    timer.reset();run=null;orbit.enabled=true;invalidate();
  }
  function hide(){reset();box.hidden=true;report=null}
  close.onclick=hide;
  save.onclick=()=>downloadJson('Scatter-'+report.recipe.scope+'-timings.json',report);
  function next(index,now){
    timer.reset();
    run={index,mode:order[index],start:now,warm:0,frames:[],cpu:[],gpu:[]};
    panel.report(modes[run.mode]+' · '+(index+1)+' / '+order.length+' · warming up');
    invalidate();
  }
  function finish(now){
    const {mode,frames,cpu,gpu,stats,index,info}=run;
    const frame=summarize(frames);
    report.results.push({mode,fps:1000/frame.mean,frameMs:frame,submitMs:summarize(cpu),
      gpuMs:timer.disjoint?null:summarize(gpu),gpuStatus:!timer.supported?'unsupported':timer.disjoint?'disjoint':gpu.length?'measured':'no samples',
      ...stats,...info});
    if(index+1<order.length){next(index+1,now);return}
    reset();panel.report('');
    const rows=report.results.map(r=>[modes[r.mode].padEnd(7),rounded(r.fps).padStart(6),
      rounded(r.frameMs.p95).padStart(7),rounded(r.submitMs.p50).padStart(7),rounded(r.gpuMs?.p50).padStart(7)].join(' '));
    table.textContent=[report.recipe.scope+' · '+report.width+' × '+report.height+' px',
      'Surface    FPS     p95     CPU     GPU',...rows,'ms · CPU/GPU median · — unavailable'].join('\n');
    box.hidden=false;
  }
  return {
    get active(){return !!run},
    get mode(){return run?.mode},
    start(recipe,look){
      hide();
      order=Object.keys(modes).filter(mode=>recipe.scope==='all'||mode!=='hybrid');
      timer??=createGpuTimer(renderer.getContext());
      orbit.enabled=false;
      report={recipe:structuredClone(recipe),look:{...look},distance:orbit.getDistance(),
        camera:stage.camera.position.toArray(),target:orbit.target.toArray(),
        width:renderer.domElement.width,height:renderer.domElement.height,results:[]};
      next(0,performance.now());
    },
    cancel(){if(run)panel.report('Comparison stopped');hide()},
    begin(now){
      if(!run)return;
      run.cpuStart=performance.now();
      run.gpu.push(...timer.poll());
      if(run.drain){
        if(!timer.pending||now-run.drain>DRAIN_MS)finish(now);
        return;
      }
      if(!run.sample){
        if(++run.warm<MIN_WARM_FRAMES||now-run.start<WARM_MS)return;
        run.sample=run.previous=now;
        panel.report(modes[run.mode]+' · '+(run.index+1)+' / '+order.length+' · measuring');
      }else{
        run.frames.push(now-run.previous);run.previous=now;
        if(now-run.sample>=SAMPLE_MS&&run.frames.length>=MIN_FRAMES){run.drain=now;return}
      }
      if(run.frames.length%4===0)timer.begin();
    },
    end(counters){
      if(!run)return;
      if(counters)run.stats=counters;
      if(!run.sample||run.drain)return;
      timer.end();run.cpu.push(performance.now()-run.cpuStart);
      const {triangles,calls}=renderer.info.render;
      run.info={submittedTriangles:triangles,submittedDraws:calls};
    },
    dispose(){timer?.dispose();box.remove()}
  };
}
