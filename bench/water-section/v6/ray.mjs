// Orthographic cutaway. Cache the first solid hit per ray. Each water sample
// behind that hit is occluded, including at a newly excavated ceiling.
import {liquidField} from './volume.mjs'
import {contour} from './contour.mjs'
export function volumeView(canvas){
 const ctx=canvas.getContext('2d'),buffer=document.createElement('canvas'),b=buffer.getContext('2d')
 let key,previous,paths,base,frame,cx,cy,scale,saddles,rendered=-1,field,lastWire
 const pick=event=>{const box=canvas.getBoundingClientRect();return [6+(event.clientX-box.left-cx)/scale,4-(event.clientY-box.top-cy)/scale]}
 const screen=(x,y)=>[cx+scale*(x-6),cy+scale*(4-y)]
 function paint(e,opts,wire,cursor){
  const start=performance.now(),{f,soil}=e,W=canvas.clientWidth,H=canvas.clientHeight
  const yaw=opts.yaw,pitch=opts.pitch,D=f.thickness,near=opts.slice*D
  const id=[W,H,yaw,pitch,near,e.domain.terrainVersion,opts.quality].join('/')
  const rebuild=previous!==e||key!==id
  if(rebuild||rendered!==e.time||lastWire!==wire){
   field=liquidField(f,opts.quality)
   rendered=e.time;lastWire=wire
  }
  const {w,h,step,data,layers,threshold}=field,plane=w*h,steps=layers*2
  if(rebuild){
   previous=e;key=id
   const dpr=Math.min(devicePixelRatio,2)
   canvas.width=W*dpr;canvas.height=H*dpr;ctx.scale(dpr,dpr)
   scale=Math.min(W/(12.45+Math.abs(yaw)*D),H/(8.45+pitch*D))
   cx=W/2-yaw*D*.5*scale;cy=H/2+pitch*D*.5*scale
   const ratio=Math.min(1.5,(layers>12?610:400)/W,520/H)
   buffer.width=Math.round(W*ratio);buffer.height=Math.round(H*ratio)
   frame=b.createImageData(buffer.width,buffer.height)
   base=new Uint8ClampedArray(frame.data.length)
   paths=new Uint8Array(buffer.width*buffer.height*2)
   saddles=contour(soil).flags.length
   for(let j=0,n=0;j<buffer.height;j++)for(let i=0;i<buffer.width;i++,n++){
    const X=6+(i*W/buffer.width-cx)/scale,Y=4-(j*H/buffer.height-cy)/scale
    let r=10,g=26,blue=38,from=steps,to=steps
    for(let z=Math.floor(near/D*steps);z<steps;z++){
     const d=(z+.5)*D/steps,x=X-yaw*d,y=Y-pitch*d
     if(x<=0||x>=12||y<=0||y>=8)continue
     if(from===steps)from=z
     if(soil.isGround(x,y)){
      to=z
      const edge=soil.valueAt(x,y)<.043
      const strata=4*Math.sin(16*y+2*Math.sin(x*2))+2*Math.sin(33*y+x)
      const light=(z===from?0:26)*(1-d/D)+strata+7*y
      r=30+light*.64;g=43+light*.87;blue=53+light*.53
      if(edge&&z===from){r+=42;g+=44;blue+=31}
      break
     }
     r=12+y;g=27+3*y;blue=40+3*y
    }
    paths[2*n]=from;paths[2*n+1]=to
    base[4*n]=r;base[4*n+1]=g;base[4*n+2]=blue;base[4*n+3]=255
   }
  }
  const out=frame.data
  out.set(base)
  const dz=D/steps,ds=dz*Math.hypot(1,yaw,pitch)
  for(let j=0,n=0;j<buffer.height;j++)for(let i=0;i<buffer.width;i++,n++){
   const end=paths[2*n+1],first=paths[2*n]
   if(first>=end)continue
   const x0=(6+(i*W/buffer.width-cx)/scale)/step,y0=(4+(j*H/buffer.height-cy)/scale)/step
   let length=0,light=0,rim=0,grid=0
   for(let z=first;z<end;z++){
    const x=x0-yaw*(z+.5)*dz/step,y=y0+pitch*(z+.5)*dz/step
    if(x<0||y<0||x>=w-1||y>=h-1)continue
    const ix=x|0,iy=y|0,u=x-ix,v=y-iy,layer=z>>1,k=ix+iy*w+layer*plane
    const a=data[k],b0=data[k+1],c=data[k+w],d=data[k+w+1]
    const q=(a+(b0-a)*u)*(1-v)+(c+(d-c)*u)*v
    const alpha=Math.min(1,(q-threshold)*3+.5)
    if(alpha<=0)continue
    if(length===0){
     const gx=(b0-a)*(1-v)+(d-c)*v,gy=(c-a)*(1-u)+(d-b0)*u
     const gz=layer&&layer<layers-1?(data[k+plane]-data[k-plane])*step/(2*dz):0
     const norm=Math.hypot(gx,gy,gz,.06)
     light=Math.max(0,(.35*gx+.92*gy+.15*gz)/norm)*Math.max(0,Math.min(1,(norm-.08)*5))
     rim=Math.min(1,norm*2)*.55
     if(wire&&(u<.12||v<.12))grid=34
    }
    length+=alpha*ds
   }
   if(!length)continue
   const k=n*4,t=Math.exp(-1.5*length),glint=light**7*61+rim*40+grid
   out[k]=base[k]*t+5+light*25+glint
   out[k+1]=base[k+1]*t+108*(1-t)+light*92+glint
   out[k+2]=base[k+2]*t+167*(1-t)+light*54+glint
  }
  b.putImageData(frame,0,0);ctx.drawImage(buffer,0,0,W,H)
  for(const entry of [e.spring,e.drain,cursor]){
   if(!entry)continue
   const brush=entry===cursor
   ctx.beginPath();ctx.arc(...screen(...(brush?entry.xy:[entry.x,entry.y])),brush?entry.r*scale:5,0,Math.PI*2)
   ctx.strokeStyle=entry===e.spring?'#86fce6':'#ffb680';ctx.lineWidth=1.6;ctx.stroke()
   if(entry.rate){ctx.fillStyle=ctx.strokeStyle;ctx.fill()}
  }
  return {saddles,volume:field.volume,ms:performance.now()-start}
 }
 return {paint,pick}
}
