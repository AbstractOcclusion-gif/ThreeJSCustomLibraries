import {waveMap} from './surface-wave.mjs'
import {lightGrid} from './optics.mjs'
import {resolveWater,presentWater} from './resolve.mjs'
// Orthographic volume integration. The XY solver owns mass and velocity.
// R8 hardware trilinear filtering works without float filtering extensions.
export const waterVertex=`#version 300 es
void main(){
 vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
 gl_Position=vec4(p*2.-1.,0.,1.);
}`
export const waterFragment=`#version 300 es
precision highp float;
precision highp sampler3D;
precision highp sampler2D;
uniform sampler3D density;
uniform sampler2D rock,limits,flow,motion;
uniform vec4 raster,optics;
uniform vec4 rings[4],bounds[4];
uniform vec3 waveParams;
uniform sampler2D damp,swell;
uniform vec3 tuning;
// Velocity is encoded as two byte steps per cell/s. Suppress the
// quantisation floor and restore full wave height in moving water.
float waveEnergy(vec2 packedSpeed){
 float speed=length(packedSpeed*255.-128.)*.5*waveParams.y;
 return smoothstep(.045,.65,speed);
}
vec3 waterWave(vec3 p){
 return (texture(swell,p.xz).rgb*255.-128.)/vec3(3000.,360.,360.);
}
vec3 terrain(vec2 uv){
 vec3 base=texture(rock,uv).rgb;
 vec2 addr=texture(limits,uv).ba;
 if(addr.x==1.)return base;
 float wet=texelFetch(damp,ivec2(round(addr*255.)),0).r;
 return base*vec3(1.-.46*wet,1.-.23*wet,1.)+vec3(0.,0.,.031*wet);
}
uniform vec4 mapping,ray,style;
uniform vec3 phase;
out vec4 color;
float rho(vec3 p){return texture(density,p).r*2.;}
void main(){
 vec2 res=vec2(textureSize(rock,0));
 vec2 uv=(gl_FragCoord.xy+raster.zw)/raster.xy;
 vec2 st=vec2(uv.x,1.-uv.y);
 vec3 bg=terrain(st);
 color=vec4(bg,0.);
 ivec2 span=ivec2(round(texture(limits,st).rg*255.));
 if(span.x>=span.y)return;
 vec3 dim=vec3(textureSize(density,0));
 vec2 origin=mapping.xy+(st*res-.5)*mapping.zw;
 vec2 slope=ray.xy;
 float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+phase.x);
 float offset=.5+phase.y*(noise-.5);
 float sum=0.,previousQ=0.,previousT=0.;
 bool refined=false;
 vec3 d=1./dim;
 vec3 hit=vec3(0.);
 vec4 fx=vec4(0.);
 for(int i=0;i<48;i++){
  int z=span.x+i;
  if(z>=span.y)break;
  float t=(float(z)+((i==0||z==span.y-1)?.5:offset))/ray.z;
  vec2 xy=origin+slope*t;
  vec3 p=vec3((xy+.5)/dim.xy,t);
  float q=rho(p);
  // Only move the optical air/water boundary. Skip bulk liquid and dry
  // samples. Positive vertical density slope means liquid lies below.
  if(tuning.y>0.&&q>.035&&q<1.){
   vec3 dy=vec3(0.,d.y,0.);
   float rise=max(0.,rho(p+dy)-rho(p-dy));
   if(rise>0.){
    vec2 uv=(p.xy*dim.xy-.5)/(dim.xy-1.);
    float energy=waveEnergy(texture(motion,uv).rg);
    q+=waterWave(p).x*tuning.y*energy*rise/(2.*waveParams.y);
   }
  }
  float a=smoothstep(style.x-.19,style.x+.19,q);
  if(a>0.&&sum==0.)hit=p;
  if(tuning.x>.5&&!refined&&q>=style.x){
   // Locate the continuous isosurface, even between two depth samples.
   float at=i==0?t:mix(previousT,t,clamp((style.x-previousQ)/max(.0001,q-previousQ),0.,1.));
   hit=vec3((origin+slope*at+.5)/dim.xy,at);
   refined=true;
  }
  previousQ=q;previousT=t;sum+=a;
 }
 if(sum==0.)return;
 vec2 world=(hit.xy*dim.xy-.5)/(dim.xy-1.);
 fx=texture(flow,world);
 vec4 light=texture(motion,world);
 vec3 g=vec3(rho(hit+vec3(d.x,0,0))-rho(hit-vec3(d.x,0,0)),
             rho(hit+vec3(0,d.y,0))-rho(hit-vec3(0,d.y,0)),
             rho(hit+vec3(0,0,d.z))-rho(hit-vec3(0,0,d.z)));
 if(tuning.x>.5&&g.y>.05){
  // Average opposing diagonal pairs in the surface plane. Preserve
  // steep jet edges and the underside of overhangs.
  vec3 a=vec3(d.xy*1.25,0.),b=vec3(a.x,-a.y,0.);
  float ne=rho(hit+a),sw=rho(hit-a),se=rho(hit+b),nw=rho(hit-b);
  g.xy=mix(g.xy,.5*vec2(ne+se-sw-nw,ne+nw-se-sw),.58*(1.-fx.g));
 }
 vec3 N=normalize(vec3(-g.xy,.29-g.z*.28));
 float top=smoothstep(.22,.86,-N.y);
 float energy=waveEnergy(light.rg);
 float agitation=clamp(energy+fx.a+.45*fx.r,0.,1.);
 // Suppress particle-scale highlights on quiet, upward-facing patches.
 N.x*=1.-.78*tuning.x*top*(1.-agitation);
 N=normalize(N);
 vec3 waves=vec3(0.);
 if(tuning.y>0.&&top>0.){
  waves=waterWave(hit)*tuning.y*top*agitation*(.86+.44*energy);
  N=normalize(N+vec3(-waves.y,0.,waves.z));
 }
 vec3 V=normalize(vec3(-slope*phase.z,1.));
 float edge=smoothstep(.04,.65,length(g.xy));
 float crest=0.;
 if(waveParams.x>.5&&-N.y>.18){
  vec3 hitWorld=vec3((hit.xy*dim.xy-.5)*waveParams.y,hit.z*waveParams.z);
  for(int i=0;i<4;i++){
   if(float(i)>=waveParams.x)break;
   vec4 ring=rings[i];
   if(hitWorld.x<bounds[i].x||hitWorld.x>bounds[i].y||abs(hitWorld.y-bounds[i].z)>.42)continue;
   vec2 radial=hitWorld.xz-ring.xy;
   float radius=length(radial),q=radius-ring.z;
   if(abs(q+.09)>.34)continue;
   float pulse=ring.w*cos(24.*q)*exp(-25.*(q+.065)*(q+.065));
   crest+=pulse*smoothstep(.18,.75,-N.y);
   N.xz+=.32*pulse*radial/max(.03,radius);
  }
  N=normalize(N);
 }
 float sky=max(0.,dot(N,normalize(vec3(-.34,-.88,.34))));
 float fresnel=.02+.98*pow(1.-clamp(dot(N,V),0.,1.),5.);
 float optical=sum*ray.w/style.y;
 float below=max(0.,world.y-light.a);
 if(optics.x>.5)optical*=.47+.42*smoothstep(.0,.45,below);
 float cover=smoothstep(0.,mix(.16,.225,tuning.x),optical);
 vec3 trans=exp(-vec3(2.15,1.32,.68)*optical);
 vec2 refr=clamp(st+N.xy*2.5/res,vec2(0.),vec2(1.));
 if(all(equal(texture(limits,refr).rg,texture(limits,st).rg)))bg=terrain(refr);
 // Transmit the actual cached terrain and add distance-dependent absorption.
 vec3 c=mix(vec3(.018,.51,.73),bg,trans);
 if(optics.z>.5&&light.b>.001){
  float lane=12.*world.x-2.48*world.y+.23*waves.y+.12*waves.z;
  float wave=.7*sin(lane*2.7+optics.w*.77)+.3*sin(lane*5.2-optics.w*.53);
  float caustic=.5+.5*cos(lane*10.4+wave*2.5+optics.w*.43);
  float shafts=(.14+.86*smoothstep(-.21,.97,wave))*(.55+.45*caustic);
  c+=vec3(.26,.46,.39)*light.b*shafts*(.49+.51*exp(-below*4.))*(1.-edge*.62)*(1.-.75*tuning.x*top);
 }
 if(optics.y>.5){
  float surface=edge*smoothstep(.22,.91,-N.y);
  vec2 mirror=clamp(st+vec2(N.x*.063,-.17-.09*N.z),vec2(0.),vec2(1.));
  mirror=clamp(mirror+waves.yz*vec2(.15,.08),vec2(0.),vec2(1.));
  vec3 reflected=texture(rock,mirror).rgb;
  vec3 horizon=mix(reflected,vec3(.62,.91,1.),.67*light.b);
  c=mix(c,horizon,surface*(.24+.52*fresnel));
  if(tuning.y>0.){
   vec3 halfVector=normalize(vec3(-.08,-.92,-.16)+V*.45);
   float glint=pow(max(0.,dot(N,halfVector)),56.);
   c+=surface*light.b*vec3(.64,.84,.91)*glint*.38;
  }
  c+=surface*vec3(.8,.96,1.)*pow(sky,24.)*.25*light.b;
 }
 c+=vec3(.16,.27,.25)*edge*sky+vec3(.17,0.,-.09)*fx.b;
 c=mix(c,vec3(.79,.98,1.),edge*(.44*fresnel+.26*pow(sky,12.)));
 c=mix(c,vec3(.86,.99,1.),min(.95,fx.r*style.z*(.32+.68*edge)+fx.g*.3+fx.a*.1));
 if(style.w>.5&&min(fract(hit.x*dim.x),fract(hit.y*dim.y))<.12)c+=.13;
 c+=vec3(.24,.29,.27)*crest*edge;
 c=mix(color.rgb,c,cover);
 color=vec4(c,cover);
}`
export function waterGPU(surface){
 const gl=surface.getContext('webgl2',{alpha:true,antialias:false,depth:false,stencil:false})
 if(!gl)throw Error('WebGL2 unavailable')
 const T=gl.TEXTURE_2D,V=gl.TEXTURE_3D,F=gl.FRAMEBUFFER
 function program(src,units){
  const p=gl.createProgram()
  for(const [type,code] of [[gl.VERTEX_SHADER,waterVertex],[gl.FRAGMENT_SHADER,src]]){
   const shader=gl.createShader(type)
   gl.shaderSource(shader,code);gl.compileShader(shader)
   gl.attachShader(p,shader);gl.deleteShader(shader)
  }
  gl.linkProgram(p)
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
  gl.useProgram(p)
  const locations=new Map()
  const at=name=>{
   if(!locations.has(name))locations.set(name,gl.getUniformLocation(p,name))
   return locations.get(name)
  }
  for(const [name,n] of Object.entries(units))gl.uniform1i(at(name),n)
  return {p,at}
 }
 const march=program(waterFragment,{density:0,rock:1,limits:2,flow:3,motion:4,damp:8,swell:9})
 const resolve=program(resolveWater,{rock:1,limits:2,motion:4,current:5,history:6,damp:8})
 const present=program(presentWater,{motion:4,resolved:6,actor:7})
 gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.disable(gl.DITHER)
 function bind(unit,tex){
  gl.activeTexture(gl.TEXTURE0+unit)
  gl.bindTexture(unit===0?V:T,tex)
 }
 function texture(unit){
  const tex=gl.createTexture(),t=unit===0?V:T
  bind(unit,tex)
  for(const a of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(t,a,unit===2?gl.NEAREST:gl.LINEAR)
  for(const a of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,...(unit===0?[gl.TEXTURE_WRAP_R]:[])])gl.texParameteri(t,a,gl.CLAMP_TO_EDGE)
  return tex
 }
 for(const i of [0,1,2,3,4,8,9,7])texture(i)
 // An inactive sampler still needs a complete fallback image.
 gl.texImage2D(T,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
 function target(unit){
  const tex=texture(unit),fb=gl.createFramebuffer()
  gl.bindFramebuffer(F,fb)
  gl.framebufferTexture2D(F,gl.COLOR_ATTACHMENT0,T,tex,0)
  return {fb,tex,resize(w,h){
   bind(unit,tex);gl.texImage2D(T,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
   gl.bindFramebuffer(F,fb)
   if(gl.checkFramebufferStatus(F)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete water target')
  }}
 }
 const waves=waveMap()
 gl.activeTexture(gl.TEXTURE0+9)
 gl.texImage2D(T,0,gl.RGBA8,waves.w,waves.h,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
 const current=target(5),history=[target(6),target(6)],work={}
 let previousSurface,previousField
 let wet,address,packed,fxPixels,count=0,stamp,lastTime,lastSize,index=0,actorSize
 function pass(program,fb,w,h){
  gl.bindFramebuffer(F,fb);gl.viewport(0,0,w,h);gl.useProgram(program.p)
 }
 function draw(){gl.drawArrays(gl.TRIANGLES,0,3)}
 return function render(e,field,look,wire,out,paths,B,H,origin,delta,steps,ds,reset){
  if(gl.isContextLost())throw Error('Context lost')
  const {w,h,layers,data,threshold,step}=field,{f,fx}=e
  const factor=look.renderScale??1,rw=Math.max(1,Math.round(B*factor)),rh=Math.max(1,Math.round(H*factor))
  const actor=look.actor
  const W=actor?Math.max(B,Math.min(960,actor.width)):B,Y=Math.round(H*W/B)
  if(surface.width!==W||surface.height!==Y){surface.width=W;surface.height=Y}
  const key=[B,H,w,h,layers,look.temporal,wire,look.clarity,look.foamStrength,look.streaks,look.wetness,
   look.clearWater,look.shafts,look.reflections].join()
  const resize=stamp!==key,dt=e.time-lastTime
  if(resize){
   wet=new Uint8ClampedArray(f.nx*f.ny);address=new Uint8Array(B*H*4)
   packed=new Uint8Array(data.length);fxPixels=new Uint8ClampedArray(f.nx*f.ny*4)
   for(const t of history)t.resize(B,H)
   stamp=key
  }
  if(reset||resize||!look.temporal||!(dt>0&&dt<.1)||lastSize!==rw+':'+rh)count=0
  if(lastSize!==rw+':'+rh){
   current.resize(rw,rh);lastSize=rw+':'+rh
  }
  const strength=look.waveStrength??0,surfaceKey=[look.surfaceSmooth,strength].join()
  if(surfaceKey!==previousSurface){count=0;previousSurface=surfaceKey}
  if(strength&&waves.update(e.time)){
   gl.activeTexture(gl.TEXTURE0+9)
   gl.texSubImage2D(T,0,0,0,waves.w,waves.h,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(waves.pixels.buffer))
  }
  lastTime=e.time
  const fresh=resize||reset||field!==previousField
  previousField=field
  if(fresh)for(let i=0;i<data.length;i++)packed[i]=Math.min(255,data[i]*127.5+.5)
  for(let i=0;i<f.nx*f.ny;i++){
   wet[i]=look.wetness?fx.wet[i]*255:0
   fxPixels[4*i]=255*fx.foam[i]
   fxPixels[4*i+1]=look.streaks?255*(fx.vy[i]*f.cell-1.2)/2.8:0
   fxPixels[4*i+2]=255*fx.sediment[i]
   fxPixels[4*i+3]=255*fx.ripple[i]
  }
  gl.activeTexture(gl.TEXTURE0)
  if(resize)gl.texImage3D(V,0,gl.R8,w,h,layers,0,gl.RED,gl.UNSIGNED_BYTE,packed)
  else if(fresh)gl.texSubImage3D(V,0,0,0,0,w,h,layers,gl.RED,gl.UNSIGNED_BYTE,packed)
  function upload(unit,x,y,pixels){
   gl.activeTexture(gl.TEXTURE0+unit)
   const format=unit===8?gl.RED:gl.RGBA
   if(resize)gl.texImage2D(T,0,unit===8?gl.R8:gl.RGBA8,x,y,0,format,gl.UNSIGNED_BYTE,pixels)
   else gl.texSubImage2D(T,0,0,0,x,y,format,gl.UNSIGNED_BYTE,pixels)
  }
  // Store the wall-cell address beside each ray interval. Only the small
  // wetness grid changes per frame, even when the terrain spans the screen.
  if(resize||reset){
   for(let n=0;n<B*H;n++){
    const k=look.wall[n]
    address[4*n]=paths[2*n];address[4*n+1]=paths[2*n+1]
    address[4*n+2]=k<0?255:k%f.nx;address[4*n+3]=k<0?255:Math.floor(k/f.nx)
   }
   upload(1,B,H,new Uint8Array(out.buffer));upload(2,B,H,address)
  }
  upload(8,f.nx,f.ny,new Uint8Array(wet.buffer))
  upload(3,f.nx,f.ny,new Uint8Array(fxPixels.buffer))
  if(fresh)upload(4,f.nx,f.ny,new Uint8Array(lightGrid(e,work).buffer))
  if(actor){
   gl.activeTexture(gl.TEXTURE0+7)
   const size=actor.width+':'+actor.height
   if(size!==actorSize)gl.texImage2D(T,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,actor)
   else gl.texSubImage2D(T,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,actor)
   actorSize=size
  }
  pass(march,current.fb,rw,rh)
  const at=march.at
  gl.uniform3f(at('tuning'),+!!look.surfaceSmooth,strength,0)
  gl.uniform3f(at('waveParams'),look.rings.length,step,f.thickness)
  for(let i=0;i<look.rings.length;i++){
   const r=look.rings[i],age=e.time-r.start
   gl.uniform4f(at('rings['+i+']'),r.x,r.z,age*1.95,r.power*Math.exp(-age*2.45))
   gl.uniform4f(at('bounds['+i+']'),r.left,r.right,8-r.y,0)
  }
  gl.uniform4f(at('mapping'),...origin,...delta)
  gl.uniform4f(at('ray'),-look.yaw*f.thickness/step,look.pitch*f.thickness/step,steps,ds)
  gl.uniform4f(at('style'),threshold,look.clarity,look.foamStrength,+wire)
  gl.uniform3f(at('phase'),(count*.618034)%1,count?1:0,step/f.thickness)
  const jitter=count&&factor<1?.3:0
  gl.uniform4f(at('raster'),rw,rh,count&1?jitter:-jitter,count&2?jitter:-jitter)
  gl.uniform4f(at('optics'),+!!look.clearWater,+!!look.reflections,+!!look.shafts,e.time)
  draw()
  const grid=[(origin[0]-.5*delta[0])/(w-1),(origin[1]-.5*delta[1])/(h-1),B*delta[0]/(w-1),H*delta[1]/(h-1)]
  bind(6,history[index].tex);index=1-index
  pass(resolve,history[index].fb,B,H)
  gl.uniform4f(resolve.at('grid'),...grid)
  gl.uniform4f(resolve.at('timing'),B,H,count?dt:0,factor<1?.73:.56)
  draw()
  bind(6,history[index].tex)
  pass(present,null,W,Y)
  gl.uniform4f(present.at('grid'),...grid)
  gl.uniform4f(present.at('screen'),W,Y,actor?1:0,0)
  gl.uniform4f(present.at('extras'),+!!look.reflections,+!!look.clearWater,+!!look.shafts,0)
  draw()
  if(look.temporal)count++
  if((resize||reset)&&gl.getError()!==gl.NO_ERROR)throw Error('Volume texture setup failed')
 }
}
