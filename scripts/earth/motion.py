"""Measure cloud shimmer while turning the frozen Atlantic camera.
Run once per mode with Python Playwright, e.g.
  python scripts/earth/motion.py dist/Earth-to-Space-E24.html detail
  python scripts/earth/motion.py dist/Earth-to-Space-E24.html hybrid
  python scripts/earth/motion.py dist/Earth-to-Space-E24.html detail core fine

Read floating point cloud history in the external test only. Use current
and previous camera axes to compare corresponding world rays. Discard
uncovered borders. The previous frame is interpolated bilinearly.
This diagnostic stalls the GPU and cannot measure FPS.
"""
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

p = sync_playwright().start()
b = p.chromium.launch(
    executable_path=os.getenv("CHROMIUM") or None,
    args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
)


def setup(url, w, h):
    t = b.new_page(viewport={"width": w, "height": h})
    t.on("pageerror", lambda e: print("Page error", e))
    t.goto(url, wait_until="domcontentloaded", timeout=120000)
    return t



views = {"edge": 5, "core": 18, "exit": 30}
mode = sys.argv[2] if len(sys.argv) > 2 else "detail"
view = sys.argv[3] if len(sys.argv) > 3 else "edge"
quality = sys.argv[4] if len(sys.argv) > 4 else "eco"
if len(sys.argv) < 2 or view not in views or mode not in ("near", "steady", "detail", "hybrid") or quality not in ("eco", "fine"):
    raise SystemExit("Supply an Earth HTML file, mode, view and fixed quality.")
t=setup(Path(sys.argv[1]).resolve().as_uri()+'?survey-test',400,225)
t.set_default_timeout(220000)
t.wait_for_function('window.surveyTest?.frame && document.getElementById("loading").hidden')
print(t.title())
ev=t.evaluate
ev("""quality=>{
 window.$=id=>document.getElementById(id);window.press=id=>$(id).click()
 document.querySelectorAll('#quality button')[quality==='eco'?0:2].click()
 const c=document.querySelector('canvas'),g=c.getContext('webgl2'),draw=g.drawElements
 window.plan=[];window.metrics=[]
 c.addEventListener('pointerdown',e=>{window.pID=e.pointerId;window.startX=e.clientX;window.startY=e.clientY})
 let prev=null,basis,last,retention
 window.startTrial=(dx)=>{plan=Array(6).fill(0).concat(dx);metrics=[];prev=null}
 function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]}
 g.drawElements=function(...args){
  draw.apply(this,args)
  if(!plan.length)return
  const p=g.getParameter(g.CURRENT_PROGRAM)
  const get=n=>g.getUniform(p,g.getUniformLocation(p,n))
  if(g.getUniformLocation(p,'marchCount')){
   basis=['forward','right','topDir','lens'].map(get)
   return
  }
  const hybrid=$('cloud22').value==='hybrid'
  if(g.getUniformLocation(p,'motion23'))retention=get('historyWeight')
  if(!g.getUniformLocation(p,hybrid?'localLayer':'motion23'))return
  let [,,w,h]=g.getParameter(g.VIEWPORT),buf=new Float32Array(w*h*4)
  g.readPixels(0,0,w,h,g.RGBA,g.FLOAT,buf)
  if(g.getError())throw Error('Read failed')
  if(hybrid){
    // Reconstruct foreground + distance before measuring. Earth stores
    // opacity in G and Flyby stores transmittance in A.
    w/=2
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=4*(x+y*w),f=4*(x+y*2*w),l=f+4*w,trans=buf[l+3]
      buf[i]=buf[l]+trans*buf[f]
      buf[i+1]=1-trans*(1-buf[f+1])
    }
  }
  if(prev){
    const [F,R,T,L]=basis,[f,r,u,l]=last
    let n=0,e=0,a=0,q=0,j=0,grad=0,sharp=0,move=0
    for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
     const ix=4*(x+y*w), d=F.map((v,k)=>v+R[k]*L[0]*((2*x+1)/w-1)+T[k]*L[1]*((2*y+1)/h-1))
     const z=dot(d,f),X=(1+dot(d,r)/z/l[0])*w*.5-.5,Y=(1+dot(d,u)/z/l[1])*h*.5-.5
     if(X<1||X>w-2||Y<1||Y>h-2)continue
     const I=X|0,J=Y|0,fx=X-I,fy=Y-J
     function lookup(k){
      let i=4*(I+J*w)+k
      return (1-fy)*((1-fx)*prev[i]+fx*prev[i+4])+fy*((1-fx)*prev[i+w*4]+fx*prev[i+w*4+4])
     }
     if(Math.max(buf[ix+1],lookup(1))<.035)continue
     let dl=Math.abs(buf[ix]-lookup(0)),da=Math.abs(buf[ix+1]-lookup(1))
     n++;e+=dl;a+=da;q+=dl>.04;j+=da>12/255
     grad+=Math.abs(buf[ix+1]-buf[ix-3])
     sharp+=Math.abs(buf[ix]-buf[ix-4])
     move+=Math.abs(X-x)
    }
    metrics.push([n,e/n*255,a/n*255,q/n*100,j/n*100,grad/n*255,sharp/n*255,move/n,retention])
  }
  last=basis;prev=buf
  const step=plan.shift()
  // Wait for the renderer to store this frame’s axes before moving.
  if(step)queueMicrotask(()=>c.dispatchEvent(new PointerEvent('pointermove',{pointerId:pID,clientX:startX+=step,clientY:startY,buttons:1})))
 }
 }""", quality)
ev("([mode,view])=>{$('cloud22').value=mode;press(view+'23')}", [mode,view])
t.wait_for_function("seconds=>surveyTest.frame.cloudPass?.clock===seconds", arg=views[view])
ev('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))')
t.mouse.move(191,115)
t.mouse.down()
state=ev("surveyTest.frame.cloudPass")
print(state)
assert state["pipeline"]=="fp16" and ev("$('freeze22').checked")
assert state["model"]=={"near":"E23","steady":"E23.1","detail":"E23.2","hybrid":"E24"}[mode]
# The first six frames warm the history. Input affects the following frame.
ev("steps=>startTrial(steps)", [1] * 8 + [-1] * 8 + [5] * 4 + [-5] * 4 + [20, -20, 26, -26] + [0] * 4)
t.wait_for_function('!plan.length')
v=ev('metrics')
t.mouse.up()
assert len(v)==37 and v[10][7]>.1 and ev('surveyTest.frame.links===0')
print('active, mean light and opacity errors (×255), % light >.04, % opacity >12/255,')
print('horizontal opacity and light gradients (×255), horizontal travel (px), history cap')
for name,part in [('hold',v[3:6]),('pan',v[6:22]),('turn',v[22:30]),('fast',v[30:34]),('stop',v[34:])]:
    print(name,[round(sum(c)/len(c),5) for c in zip(*part)])
b.close()
p.stop()
