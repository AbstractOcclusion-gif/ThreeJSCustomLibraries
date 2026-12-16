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
uniform sampler2D rock,limits,flow,history;
uniform vec4 mapping,ray,style;
uniform vec3 phase;
out vec4 color;
float rho(vec3 p){return texture(density,p).r*2.;}
void main(){
 vec2 res=vec2(textureSize(rock,0));
 vec2 uv=gl_FragCoord.xy/res;
 vec2 st=vec2(uv.x,1.-uv.y);
 vec3 bg=texture(rock,st).rgb;
 color=vec4(bg,1.);
 ivec2 span=ivec2(round(texture(limits,st).rg*255.));
 if(span.x>=span.y)return;
 vec3 dim=vec3(textureSize(density,0));
 vec2 origin=mapping.xy+(st*res-.5)*mapping.zw;
 vec2 slope=ray.xy;
 float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+phase.x);
 float offset=.5+phase.y*(noise-.5);
 float sum=0.;
 vec3 hit=vec3(0.);
 vec4 fx=vec4(0.);
 for(int i=0;i<48;i++){
  int z=span.x+i;
  if(z>=span.y)break;
  float t=(float(z)+((i==0||z==span.y-1)?.5:offset))/ray.z;
  vec2 xy=origin+slope*t;
  vec3 p=vec3((xy+.5)/dim.xy,t);
  float a=smoothstep(style.x-.19,style.x+.19,rho(p));
  if(a<=0.)continue;
  if(sum==0.){
   hit=p;
   fx=texture(flow,xy/(dim.xy-1.));
  }
  sum+=a;
 }
 if(sum==0.)return;
 vec3 d=1./dim;
 vec3 g=vec3(rho(hit+vec3(d.x,0,0))-rho(hit-vec3(d.x,0,0)),
             rho(hit+vec3(0,d.y,0))-rho(hit-vec3(0,d.y,0)),
             rho(hit+vec3(0,0,d.z))-rho(hit-vec3(0,0,d.z)));
 vec3 N=normalize(vec3(-g.xy,.29-g.z*.28));
 vec3 V=normalize(vec3(-slope*phase.z,1.));
 float edge=smoothstep(.04,.65,length(g.xy));
 float sky=max(0.,dot(N,normalize(vec3(-.34,-.88,.34))));
 float fresnel=.02+.98*pow(1.-clamp(dot(N,V),0.,1.),5.);
 float optical=sum*ray.w/style.y;
 float cover=smoothstep(0.,.16,optical);
 vec3 trans=exp(-vec3(2.15,1.32,.68)*optical);
 vec2 refr=clamp(st+N.xy*2.5/res,vec2(0.),vec2(1.));
 if(all(equal(texture(limits,refr).rg,texture(limits,st).rg)))bg=texture(rock,refr).rgb;
 vec3 c=mix(vec3(.018,.51,.73),bg,trans);
 c+=vec3(.16,.27,.25)*edge*sky+vec3(.17,0.,-.09)*fx.b;
 c=mix(c,vec3(.79,.98,1.),edge*(.44*fresnel+.26*pow(sky,12.)));
 c=mix(c,vec3(.86,.99,1.),min(.95,fx.r*style.z*(.32+.68*edge)+fx.g*.3+fx.a*.18));
 if(style.w>.5&&min(fract(hit.x*dim.x),fract(hit.y*dim.y))<.12)c+=.13;
 c=mix(color.rgb,c,cover);
 // Same-pixel history, only for current liquid. Reject moving silhouettes.
 if(phase.y>.5){
  vec3 prev=texture(history,uv).rgb;
  float agree=1.-smoothstep(.035,.22,length(c-prev));
  c=mix(c,prev,.68*agree*(1.-fx.g)*cover);
 }
 color=vec4(c,1.);
}`

export function waterGPU(surface){
 const gl=surface.getContext('webgl2',{alpha:true,antialias:false,depth:false,stencil:false})
 if(!gl)throw Error('WebGL2 unavailable')
 const program=gl.createProgram()
 for(const [type,src] of [[gl.VERTEX_SHADER,waterVertex],[gl.FRAGMENT_SHADER,waterFragment]]){
  const shader=gl.createShader(type)
  gl.shaderSource(shader,src);gl.compileShader(shader)
  gl.attachShader(program,shader);gl.deleteShader(shader)
 }
 gl.linkProgram(program)
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
 gl.useProgram(program)
 const loc=name=>gl.getUniformLocation(program,name)
 const [mapping,ray,style,phase]=['mapping','ray','style','phase'].map(loc)
 const T=gl.TEXTURE_2D,V=gl.TEXTURE_3D
 gl.pixelStorei(gl.UNPACK_ALIGNMENT,1)
 gl.disable(gl.DITHER)
 ;['density','rock','limits','flow','history'].forEach((name,i)=>{
  const t=i?T:V,filter=i===2?gl.NEAREST:gl.LINEAR
  gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(t,gl.createTexture())
  for(const a of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(t,a,filter)
  for(const a of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,...(i?[]:[gl.TEXTURE_WRAP_R])])gl.texParameteri(t,a,gl.CLAMP_TO_EDGE)
  gl.uniform1i(loc(name),i)
 })
 let packed,fxPixels,count=0,stamp,lastTime
 return function draw(e,field,look,wire,out,paths,B,H,origin,delta,steps,ds,reset){
  if(gl.isContextLost())throw Error('Context lost')
  const {w,h,layers,data,threshold,step}=field,{f,fx}=e
  const key=[B,H,w,h,layers,look.temporal,wire,look.clarity,look.foamStrength,look.streaks,look.wetness].join()
  const resize=stamp!==key
  if(resize){
   surface.width=B;surface.height=H;gl.viewport(0,0,B,H)
   packed=new Uint8Array(data.length);fxPixels=new Uint8ClampedArray(f.nx*f.ny*4)
   stamp=key
  }
  if(reset||resize||!look.temporal||lastTime===e.time)count=0
  lastTime=e.time
  for(let i=0;i<data.length;i++)packed[i]=Math.min(255,data[i]*127.5+.5)
  for(let i=0;i<f.nx*f.ny;i++){
   fxPixels[4*i]=255*fx.foam[i]
   fxPixels[4*i+1]=look.streaks?255*(fx.vy[i]*f.cell-1.2)/2.8:0
   fxPixels[4*i+2]=255*fx.sediment[i]
   fxPixels[4*i+3]=255*fx.ripple[i]
  }
  gl.activeTexture(gl.TEXTURE0)
  if(resize)gl.texImage3D(V,0,gl.R8,w,h,layers,0,gl.RED,gl.UNSIGNED_BYTE,packed)
  else gl.texSubImage3D(V,0,0,0,0,w,h,layers,gl.RED,gl.UNSIGNED_BYTE,packed)
  function upload(unit,x,y,pixels){
   gl.activeTexture(gl.TEXTURE0+unit)
   const format=unit===2?gl.RG:gl.RGBA
   if(resize)gl.texImage2D(T,0,unit===2?gl.RG8:gl.RGBA8,x,y,0,format,gl.UNSIGNED_BYTE,pixels)
   else if(pixels)gl.texSubImage2D(T,0,0,0,x,y,format,gl.UNSIGNED_BYTE,pixels)
  }
  upload(1,B,H,new Uint8Array(out.buffer))
  if(resize||reset)upload(2,B,H,paths)
  upload(3,f.nx,f.ny,new Uint8Array(fxPixels.buffer))
  upload(4,B,H,null)
  gl.uniform4f(mapping,...origin,...delta)
  gl.uniform4f(ray,-look.yaw*f.thickness/step,look.pitch*f.thickness/step,steps,ds)
  gl.uniform4f(style,threshold,look.clarity,look.foamStrength,+wire)
  gl.uniform3f(phase,(count*.618034)%1,count?1:0,step/f.thickness)
  gl.drawArrays(gl.TRIANGLES,0,3)
  if(look.temporal){gl.copyTexSubImage2D(T,0,0,0,0,0,B,H);count++}
  if((resize||reset)&&gl.getError()!==gl.NO_ERROR)throw Error('Volume texture setup failed')
 }
}
