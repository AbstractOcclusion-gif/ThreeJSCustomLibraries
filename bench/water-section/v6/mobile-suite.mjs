// Use consecutive presented lab frames as the clock. Browser compositing and
// GPU execution are asynchronous, so CPU submission time is reported separately.
const mobileScenes=[
 ['tank','Still pool'],['dam','Dam break'],['cave','Excavation'],
 ['falls','Cascade'],['creature','Caterpillar']
]
const roundedMobile=n=>Math.round(n*100)/100
export function mobileSummary(rows){
 const sorted=rows.map(r=>r.ms).sort((a,b)=>a-b)
 const total=key=>rows.reduce((s,r)=>s+r[key],0)
 const pct=q=>roundedMobile(sorted[Math.ceil(q*rows.length)-1])
 const seconds=total('ms')/1000,n=rows.length
 const scales=rows.map(r=>r.scale)
 const last=rows.at(-1)
 return {seconds:roundedMobile(seconds),frames:n,fps:roundedMobile(n/seconds),
  p50:pct(.5),p95:pct(.95),p99:pct(.99),worstMs:pct(1),over50ms:sorted.filter(t=>t>50).length,
  updatesPerSecond:roundedMobile(rows.filter(r=>r.advance>0).length/seconds),
  ticksPerSecond:roundedMobile(total('advance')*last.hz/seconds),
  achieved:roundedMobile(total('advance')/seconds),target:last.target,
  physicsMsPerFrame:roundedMobile(total('physics')/n),submitMsPerFrame:roundedMobile(total('submit')/n),
  minScale:Math.min(...scales),maxScale:Math.max(...scales),meanScale:roundedMobile(total('scale')/n),
  maxErrorM3:Math.max(...rows.map(r=>Math.abs(r.error))),particles:last.particles,
  asleepPercent:roundedMobile(100*rows.filter(r=>r.asleep).length/n),
  arrivalS:last.arrival,grid:last.grid,hz:last.hz,renderer:last.renderer,worker:last.worker}
}
export function mobileSuite(ui,begin,trigger,finish,animals){
 const plan=animals?mobileScenes:mobileScenes.slice(0,-1)
 let rows=[],index=0,passes=0,elapsed=0,warming=false,active=false,report,previous
 const status=ui('suiteStatus'),panel=ui('suiteResults')
 function update(){
  const out=['Scene               FPS   p95 ms   Speed']
  for(const r of report.results.slice(-plan.length)){
   out.push((r.pass+' '+r.name).padEnd(19)+r.fps.toFixed(1).padStart(5)+r.p95.toFixed(1).padStart(9)+r.achieved.toFixed(2).padStart(7)+'×')
  }
  if(report.results.length===5*plan.length){
   const ratio=report.results.slice(-plan.length).map((r,i)=>r.fps/report.results[i].fps)
   out.push('Last vs first pass · mean FPS change '+Math.round((ratio.reduce((a,b)=>a+b)/ratio.length-1)*100)+'%')
  }
  panel.textContent=out.join('\n')
  ui('exportRun').disabled=!report.results.length
 }
 function stop(reason='Stopped'){
  if(!active)return
  active=false;report.status=reason;status.textContent=reason
  ui('stopRun').hidden=true
  update();finish()
 }
 function next(){
  if(index===passes*plan.length){stop('Complete · target 0.70×');return}
  rows=[];elapsed=0;warming=true;previous=-1
  begin(plan[index%plan.length][0])
 }
 function start(n,settings){
  if(active)stop()
  report={version:'6.6h',started:new Date().toISOString(),settings,results:[],status:'Running'}
  passes=n;index=0;active=true
  ui('stopRun').hidden=false
  update();next()
 }
 function record(row){
  if(!active)return
  const [scene,name]=plan[index%plan.length]
  elapsed+=row.ms
  const remaining=Math.ceil(((warming?2000:10000)-elapsed)/1000)
  if(remaining!==previous){
   previous=remaining
   status.textContent=(index+1)+'/'+(passes*plan.length)+' · '+name+' · '+(warming?'warm-up':Math.max(0,remaining)+' s')
  }
  if(warming){
   if(elapsed>=2000){warming=false;elapsed=0;trigger(scene)}
   return
  }
  rows.push(row)
  if(elapsed<10000)return
  report.results.push({scene,name,pass:1+Math.floor(index/plan.length),...mobileSummary(rows)})
  index++;update();next()
 }
 function download(){
  const link=document.createElement('a')
  link.download='WaterKit-6.6h-'+report.started.replace(/[:.]/g,'-')+'.json'
  link.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}))
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000)
 }
 return {start,record,stop,download,get active(){return active},get report(){return report}}
}
