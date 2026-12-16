import {experiment} from './experiment.mjs'
import {readings} from './measure.mjs'
for(const scene of process.argv.slice(2)){
 const e=experiment(scene)
 if(scene!=='tank')e.breach()
 const t=performance.now()
 for(let i=1;i<=(scene==='vessels'?2400:360);i++){
 e.step({drag:scene==='vessels'?.45:0})
 if([1,120,360,1200,2400].includes(i)) console.log(scene,i,Object.values(readings(e.f)).map(x=>x.toFixed(5)).join(' '),e.f.iterUsed,e.f.maxDivergence.toFixed(4),((performance.now()-t)/i).toFixed(2))
 }
}
