"""Reproduce the short E21.1 opacity check in Chromium with Playwright.
Usage: python scripts/earth/opacity.py dist/Earth-to-Space-E24.html hybrid
Use a fresh launch with hybrid, detail, steady, near, old, new, history or base (original standalone).
Readback is deliberately confined to this external diagnostic.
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


u = Path(sys.argv[1]).resolve().as_uri() + "?survey-test"
t = setup(u, 432, 243)
t.set_default_timeout(220000)
t.wait_for_function(
    'window.surveyTest?.frame && document.getElementById("loading").hidden'
)
print(t.title())
t.evaluate(
    """()=>{window.press=id=>document.getElementById(id).click();surveyTest.step=.033; document.querySelector("#quality button").click();press('cessnaPreview')}"""
)
t.wait_for_function(
    'surveyTest.frame.depthWeather && surveyTest.frame.plane && document.body.classList.contains("flying")'
)
print(t.evaluate("surveyTest.frame.plane"))
t.evaluate("""()=>{
let gl=document.querySelector("canvas").getContext("webgl2"), orig=gl.drawElements,prev=null, samples=0
window.startSample=(dt)=>{surveyTest.step=dt;prev=null;samples=0;window.res=[]}
gl.drawElements=function(...args){
 orig.apply(this,args)
 if(samples>=13)return
 const prog=gl.getParameter(gl.CURRENT_PROGRAM)
 const near=['near','steady','detail','hybrid'].includes(document.getElementById('cloud22')?.value)
 const hybrid=document.getElementById('cloud22')?.value==='hybrid' && surveyTest.frame.km<14.724
 if(hybrid){
   if(!gl.getUniformLocation(prog,'localLayer'))return
 }else if(near){
   if(!gl.getUniformLocation(prog,'motion23'))return
 }else{
   if(!gl.getUniformLocation(prog,"marchCount")&&!gl.getUniformLocation(prog,"resolveDepth22"))return
   if(gl.getUniformLocation(prog,"marchCount")&&document.getElementById("depthHistory22")?.checked)return
 }
 let [x,y,w,h]=gl.getParameter(gl.VIEWPORT)
 const fp=near&&gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.FRAMEBUFFER_ATTACHMENT_COMPONENT_TYPE)===gl.FLOAT
 let buf=fp?new Float32Array(w*h*4):new Uint8Array(w*h*4)
 gl.readPixels(x,y,w,h,gl.RGBA,fp?gl.FLOAT:gl.UNSIGNED_BYTE,buf)
 if(hybrid){
   w/=2
   for(let j=0;j<h;j++)for(let k=0;k<w;k++){
     const i=4*(k+j*w*2)
     buf[4*(k+j*w)+1]=1-buf[i+4*w+3]*(1-buf[i+1])
   }
   buf=buf.subarray(0,w*h*4)
 }
 if(fp)buf=Uint8ClampedArray.from(buf,x=>x*255)
 if(gl.getError()!==gl.NO_ERROR){window.readError=true;return}
 if(samples===0)window.dim=[w,h]
 if(samples>=7){
   let count=0,hot=0,thin=0,grad=0
   for(let i=1;i<buf.length;i+=4){
    if(buf[i]>=4||prev[i]>=4){count++;if(Math.abs(buf[i]-prev[i])>12)hot++;if(buf[i]<64)thin++;if(i>4)grad+=Math.abs(buf[i]-buf[i-4])}
   }
   window.res.push([100*hot/count,count,100*thin/count,grad/count])
 }
 samples++;prev=buf
}
startSample(1e-8)
}""")
for leg in ("thore", "jet"):
    if leg == "jet":
        t.evaluate("press('offline18');press('full19')")
        t.wait_for_function("surveyTest.flight?.jet")
        t.evaluate("press('cruise21')")
        t.wait_for_function("surveyTest.frame.km>15 && surveyTest.frame.depthWeather")
    for mode in sys.argv[2:] or ["new"]:
        if mode != "base":
            t.evaluate(
                """mode=>{document.querySelector('#cloud22').value=['near','steady','detail','hybrid'].includes(mode)?mode:mode=='old'?'legacy':'unified';let h=document.getElementById("depthHistory22");h.checked=mode=='history';}""",
                mode,
            )
        # A null time step would hand timing back to the normal frame loop.
        for dt in [1e-8, 0.033]:
            t.evaluate("dt=>startSample(dt)", dt)
            t.wait_for_function("res.length>=6 || window.readError")
            assert t.evaluate(
                "!window.readError && (dim[0]===255 && dim[1]===144 || dim[0]===182 && dim[1]===103 || dim[0]===147 && dim[1]===83) && surveyTest.frame.links===0 && res.every(r=>r[1]>0)"
            )
            print(
                leg,
                mode,
                dt,
                t.evaluate(
                    """()=>[dim,res[0].map((_,i)=>res.reduce((a,x)=>a+x[i],0)/6),surveyTest.frame.km,surveyTest.frame.cloudHistory,surveyTest.frame.plane.block]"""
                ),
            )
b.close()
