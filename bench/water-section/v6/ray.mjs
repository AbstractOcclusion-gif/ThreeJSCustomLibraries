import {dampGrid,wallAddress,sampleDamp} from './damp.mjs'
import {surfaceWaves} from './ripples.mjs'
import {prepareActor} from './free-view.mjs'
import {waterGPU} from './gpu.mjs'
import {paintBodies} from './body-view.mjs'
import {shadeWater,paintTracers} from './water-look.mjs'
// Orthographic cutaway. Cache the first solid hit per ray. Each water sample
// behind that hit is occluded, including at a newly excavated ceiling.
import {liquidField} from './volume.mjs'
import {contour} from './contour.mjs'
export function volumeView(canvas){
 const ctx=canvas.getContext('2d'),buffer=document.createElement('canvas'),b=buffer.getContext('2d')
 const waves=surfaceWaves(),pool={},surface=document.getElementById('waterGL')
 let gpu,failed=false,invalid=true
 function hide(){surface.hidden=true;invalid=true}
 surface.addEventListener?.('webglcontextlost',event=>{
  event.preventDefault();failed=true;hide();surface.dispatchEvent(new Event('change'))
 })
 surface.addEventListener?.('webglcontextrestored',()=>{
  gpu=null;failed=false;invalid=true;surface.dispatchEvent(new Event('change'))
 })
 let wasStill=false
 let damp,wall,cutX=0,cutY=0,lastSoil,version,key,previous,paths,base,frame,cx,cy,scale,saddles,rendered=-1,field,lastWire
 const pick=event=>{const box=canvas.getBoundingClientRect();return [6-cutX+(event.clientX-box.left-cx)/scale,4-cutY-(event.clientY-box.top-cy)/scale]}
 const screen=(x,y)=>[cx+scale*(x+cutX-6),cy+scale*(4-y-cutY)]
 function paint(e,opts,wire,cursor){
  const start=performance.now(),{f,soil}=e,W=canvas.clientWidth,H=canvas.clientHeight
  const look={air:true,streaks:true,wetness:true,foamStrength:1,clarity:1,...opts}
  const yaw=opts.yaw,pitch=opts.pitch,D=f.thickness,near=opts.slice*D
  cutX=yaw*near;cutY=pitch*near
  const eco=opts.preset==='eco',mobile=opts.preset==='mobile'
  const shift=eco||mobile?0:1
  const depth=eco?4:mobile?6:opts.quality
  const dpr=Math.min(devicePixelRatio,eco?1:mobile?1.25:2)
  if(opts.gpu&&!failed&&!gpu){
   try{gpu=waterGPU(surface)}catch(err){failed=true;console.warn(err)}
  }
  let accelerated=!!(opts.gpu&&gpu&&!failed)
  const id=[W,H,yaw,pitch,near,depth,dpr,accelerated].join('/')
  const rebuild=invalid||previous!==e.domain||key!==id||canvas.width!==Math.floor(W*dpr)||canvas.height!==Math.floor(H*dpr)
  const edited=version!==e.domain.terrainVersion
  // A sleep transition may be preceded by an interpolated view. Cache only
  // after sampling the first fully stationary authoritative snapshot.
  const still=e.rest?.stats.all===true
  if(rebuild||edited||rendered!==e.time&&!(wasStill&&still)||lastWire!==wire){
   field=liquidField(f,depth,pool)
   rendered=e.time;lastWire=wire
  }
  wasStill=still
  const {w,h,step,data,layers,threshold}=field,plane=w*h,steps=accelerated?layers*3:layers<<shift
  if(rebuild){
   previous=e.domain;key=id

   canvas.width=W*dpr;canvas.height=H*dpr;ctx.scale(dpr,dpr)
   scale=Math.min(W/(12.45+Math.abs(yaw)*D),H/(8.45+pitch*D))
   cx=W/2-yaw*D*.5*scale;cy=H/2+pitch*D*.5*scale
   const ratio=Math.min(1.5,(accelerated?(eco?320:mobile?480:720):eco?196:mobile?264:layers>12?610:400)/W,520/H)
   buffer.width=Math.round(W*ratio);buffer.height=Math.round(H*ratio)
   frame=b.createImageData(buffer.width,buffer.height)
   base=new Uint8ClampedArray(frame.data.length)
   damp=new Uint8ClampedArray(f.nx*f.ny)
   wall=new Int32Array(buffer.width*buffer.height).fill(-1)
   paths=new Uint8Array(buffer.width*buffer.height*2)
   lastSoil=soil.field.slice()
  }
  if(rebuild||edited){
   version=e.domain.terrainVersion
   let x1=-Infinity,x2=Infinity,y1=-Infinity,y2=Infinity
   if(!rebuild){
    // Compare nodes since the previous frame, covering all coalesced stamps.
    let lo=f.nx,hi=0,bot=f.ny,top=0
    for(let i=0;i<lastSoil.length;i++)if(lastSoil[i]!==soil.field[i]){
     const col=i%(f.nx+1),row=Math.floor(i/(f.nx+1))
     lo=Math.min(lo,col);hi=Math.max(hi,col);bot=Math.min(bot,row);top=Math.max(top,row)
    }
    lastSoil.set(soil.field)
    x1=(lo-1)*f.cell+Math.min(0,yaw*D);x2=(hi+1)*f.cell+Math.max(0,yaw*D)
    y1=(bot-1)*f.cell;y2=(top+1)*f.cell+pitch*D
   }
   saddles=contour(soil).flags.length
   for(let j=0,n=0;j<buffer.height;j++)for(let i=0;i<buffer.width;i++,n++){
    const X=6+(i*W/buffer.width-cx)/scale,Y=4-(j*H/buffer.height-cy)/scale
    if(X<x1||X>x2||Y<y1||Y>y2)continue
    wall[n]=-1
    let r=10,g=26,blue=38,from=steps,to=steps
    for(let z=Math.floor(near/D*steps);z<steps;z++){
     let d=(z+.5)*D/steps,x=X-yaw*d,y=Y-pitch*d
     if(x<=0||x>=12||y<=0||y>=8)continue
     if(from===steps)from=z
     // Test the half step too so thin roofs survive oblique views.
     const half=.5*D/steps
     const middle=accelerated&&z>from&&soil.isGround(x+yaw*half,y+pitch*half)
     if(middle||soil.isGround(x,y)){
      if(accelerated&&z>from){
       if(middle)d-=half
       let lo=d-half
       for(let pass=0;pass<4;pass++){
        const mid=(lo+d)*.5
        if(soil.isGround(X-yaw*mid,Y-pitch*mid))d=mid
        else lo=mid
       }
       x=X-yaw*d;y=Y-pitch*d
      }
      to=z;wall[n]=wallAddress(x/(f.nx*f.cell),(8-y)/(f.ny*f.cell))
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
  look.rings=waves.update(e,look.ripples)
  look.wall=wall;look.damp=damp
  dampGrid(f,e.fx.wet,damp,look.wetness)
  function softwareBackground(){
  out.set(base)
  if(look.wetness)for(let n=0;n<wall.length;n++){
   const k=wall[n]
   if(k<0)continue
   const wet=sampleDamp(damp,f.nx,f.ny,k),i=n*4
   out[i]*=1-.39*wet;out[i+1]*=1-.21*wet;out[i+2]+=wet*8
  }
  }
  const dz=D/steps,ds=dz*Math.hypot(1,yaw,pitch)
  if(accelerated){
   try{
    if(look.combine&&e.rig?.animal&&e.rig.useGPU&&prepareActor(ctx,e.rig,screen,scale,true)!==null)
     look.actor=document.getElementById('actorGL')
    gpu(e,field,look,wire,base,paths,buffer.width,buffer.height,
     [(6-cx/scale)/step,(4-cy/scale)/step],
     [W/buffer.width/scale/step,H/buffer.height/scale/step],steps,ds,rebuild||edited)
    if(look.actor)look.actor.hidden=true
    ctx.clearRect(0,0,W+1,H+1)
   }catch(err){
    if(look.actor){look.actor.hidden=false;e.rig.drawState.prepared=false}
    console.warn(err);failed=true;accelerated=false
   }
  }
  invalid=false
  surface.hidden=!accelerated
  if(!accelerated){
  softwareBackground()
  // Only march the projected bounding rectangle of supported liquid.
  let left=w,right=0,top=h,bottom=0
  for(const p of f.particles){
   left=Math.min(left,p.x*2);right=Math.max(right,p.x*2)
   top=Math.min(top,p.y*2);bottom=Math.max(bottom,p.y*2)
  }
  const i0=Math.max(0,Math.floor((cx+scale*((left-7)*step-6+Math.min(0,yaw*D)))*buffer.width/W))
  const i1=Math.min(buffer.width,Math.ceil((cx+scale*((right+7)*step-6+Math.max(0,yaw*D)))*buffer.width/W))
  const j0=Math.max(0,Math.floor((cy+scale*((top-7)*step-4-pitch*D))*buffer.height/H))
  const j1=Math.min(buffer.height,Math.ceil((cy+scale*((bottom+7)*step-4))*buffer.height/H))
  for(let j=j0;j<j1;j++)for(let i=i0,n=j*buffer.width+i;i<i1;i++,n++){
   const end=paths[2*n+1],first=paths[2*n]
   if(first>=end)continue
   const x0=(6+(i*W/buffer.width-cx)/scale)/step,y0=(4+(j*H/buffer.height-cy)/scale)/step
   let length=0,light=0,rim=0,grid=0,foam=0,fall=0,sediment=0,bend=0,jet=0
   for(let z=first;z<end;z++){
    const x=x0-yaw*(z+.5)*dz/step,y=y0+pitch*(z+.5)*dz/step
    if(x<0||y<0||x>=w-1||y>=h-1)continue
    const ix=x|0,iy=y|0,u=x-ix,v=y-iy,layer=z>>shift,k=ix+iy*w+layer*plane
    const a=data[k],b0=data[k+1],c=data[k+w],d=data[k+w+1]
    if(a+b0+c+d===0)continue
    const q=(a+(b0-a)*u)*(1-v)+(c+(d-c)*u)*v
    const alpha=Math.min(1,(q-threshold)*3+.5)
    if(alpha<=0)continue
    if(length===0){
     const gx=(b0-a)*(1-v)+(d-c)*v,gy=(c-a)*(1-u)+(d-b0)*u
     const gz=layer&&layer<layers-1?(data[k+plane]-data[k-plane])*step/(shift?2*dz:4*dz):0
     const norm=Math.hypot(gx,gy,gz,.06)
     light=Math.max(0,(.35*gx+.92*gy+.15*gz)/norm)*Math.max(0,Math.min(1,(norm-.08)*5))
     rim=Math.min(1,norm*2)*.55
     const cell=(iy>>1)*f.nx+(ix>>1)
     const foamField=e.fx.foam,fx=e.fx
     // Interpolate at cell centres to avoid a checkerboard of bright cells.
     const X=x*.5-.5,Y=y*.5-.5,I=Math.floor(X),J=Math.floor(Y),U=X-I,V=Y-J,K=J*f.nx+I
     const F=(foamField[K]*(1-U)+foamField[K+1]*U)*(1-V)+(foamField[K+f.nx]*(1-U)+foamField[K+f.nx+1]*U)*V
     foam=look.foamStrength*F*Math.min(1,norm*2.8+.32)
     const down=(fx.vy[K]*(1-U)+fx.vy[K+1]*U)*(1-V)+(fx.vy[K+f.nx]*(1-U)+fx.vy[K+f.nx+1]*U)*V
     fall=look.streaks?Math.min(1,Math.max(0,(down*f.cell-1.2)/2.8)):0
     light*=1-.7*fall
     sediment=fx.sediment[cell]
     const wave=Math.min(1,fx.ripple[cell])
     light=Math.min(1,light+wave*.4)
     bend=gx/norm+.4*wave
     if(wire&&(u<.12||v<.12))grid=34
    }
    if(look.streaks)jet+=alpha*Math.max(0,Math.min(1,(e.fx.vy[(iy>>1)*f.nx+(ix>>1)]*f.cell-1.6)/2.6))
    length+=alpha*ds
   }
   if(!length)continue
   // Fast sheets span several rays. Blend their shading over the
   // full occupied distance to suppress slice-to-slice brightness jumps.
   const flowing=Math.min(1,jet*ds/length)
   light=light*(1-flowing)+.19*flowing
   rim*=1-.8*flowing
   fall=flowing*.85+.15*fall
   shadeWater(out,base,paths,n,buffer.width,length,light,rim,foam,fall,sediment,grid,bend,look.clarity)
  }
  b.putImageData(frame,0,0);ctx.drawImage(buffer,0,0,W,H)
  }
  function project(x,y,z){
   if(z<near||f.blocked(x,y))return null
   const pos=screen(x*f.cell+yaw*z-cutX,8-y*f.cell+pitch*z-cutY)
   const ix=Math.floor(pos[0]*buffer.width/W),iy=Math.floor(pos[1]*buffer.height/H)
   if(ix<0||iy<0||ix>=buffer.width||iy>=buffer.height||paths[2*(iy*buffer.width+ix)+1]*dz<z)return null
   return pos
  }
  if(!accelerated)for(const ring of look.rings){
   const age=e.time-ring.start
   ctx.beginPath()
   let connected=false
   for(let j=0;j<=60;j++){
    const angle=j*Math.PI/30,x=ring.x+Math.cos(angle)*age*1.95,z=ring.z+Math.sin(angle)*age*1.95
    const pt=z>=near&&z<D&&x>ring.left&&x<ring.right&&project(x/f.cell,(8-ring.y)/f.cell,z)
    if(pt)ctx[connected?'lineTo':'moveTo'](...pt)
    connected=!!pt
   }
   ctx.lineWidth=1.6;ctx.strokeStyle='rgba(190,251,255,'+.46*ring.power*Math.exp(-age*2.6)+')';ctx.stroke()
  }
  paintTracers(ctx,e,look,project,scale)
  paintBodies(ctx,e.rig,screen,scale)
  for(const entry of [e.spring,e.drain,cursor]){
   if(!entry)continue
   const brush=entry===cursor
   ctx.beginPath();ctx.arc(...screen(...(brush?entry.xy:[entry.x,entry.y])),brush?entry.r*scale:5,0,Math.PI*2)
   ctx.strokeStyle=entry===e.spring?'#86fce6':'#ffb680';ctx.lineWidth=1.6;ctx.stroke()
   if(entry.rate){ctx.fillStyle=ctx.strokeStyle;ctx.fill()}
  }
  return {accelerated,combined:accelerated&&!!look.actor,width:buffer.width,height:buffer.height,saddles,volume:field.volume,ms:performance.now()-start}
 }
 function tap(e,ev,options){
  const [x,y]=pick(ev),z=(options.slice+1)*e.f.thickness*.5,d=z-options.slice*e.f.thickness
  return waves.emit(e,x-options.yaw*d,y-options.pitch*d,z,1.3)
 }
 return {paint,pick,hide,tap}
}
