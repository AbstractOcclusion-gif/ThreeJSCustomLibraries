// Reconstruct into a full-size history pair. Alpha records the current
// water footprint. Never carry samples into air, rock or a newly cut void.
export const resolveWater=`#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D current,history,motion,rock,limits,damp;
uniform vec4 grid;
uniform vec4 timing;
out vec4 color;
void main(){
 vec2 uv=gl_FragCoord.xy/timing.xy;
 vec2 st=vec2(uv.x,1.-uv.y);
 vec4 span=texture(limits,st);
 vec4 now=texture(current,uv);
 if(span.x>=span.y||now.a<.005){
  vec3 base=texture(rock,st).rgb;
  float wet=span.b==1.?0.:texelFetch(damp,ivec2(round(span.ba*255.)),0).r;
  color=vec4(base*vec3(1.-.46*wet,1.-.23*wet,1.)+vec3(0.,0.,.031*wet),0.);
  return;
 }
 color=now;
 if(timing.z<=0.)return;
 vec2 vel=(texture(motion,grid.xy+st*grid.zw).rg*255.-128.)*.5;
 vec2 shift=vel*vec2(1.,-1.)*timing.z/(grid.zw*vec2(textureSize(motion,0)));
 vec2 old=uv-shift;
 if(any(lessThan(old,vec2(0.)))||any(greaterThan(old,vec2(1.))))return;
 vec4 prior=texture(history,old);
 float confidence=(1.-smoothstep(.035,.22,abs(now.a-prior.a)))*
  (1.-smoothstep(.045,.29,length(now.rgb-prior.rgb)))*
  (1.-smoothstep(3.,14.,length(shift*timing.xy)));
 if(confidence<.01)return;
 vec2 dx=vec2(1./float(textureSize(current,0).x),0.);
 vec2 dy=vec2(0.,1./float(textureSize(current,0).y));
 vec3 a=texture(current,uv-dx).rgb,b=texture(current,uv+dx).rgb;
 vec3 c=texture(current,uv-dy).rgb,d=texture(current,uv+dy).rgb;
 vec3 lo=min(now.rgb,min(min(a,b),min(c,d)));
 vec3 hi=max(now.rgb,max(max(a,b),max(c,d)));
 color.rgb=mix(now.rgb,clamp(prior.rgb,lo-.018,hi+.018),confidence*timing.w);
}`

// The live actor texture is composited after history, so facial detail
// and appendages never smear into the previous frame.
export const presentWater=`#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D resolved,actor,motion;
uniform vec4 screen,grid,extras;
out vec4 color;
void main(){
 vec2 uv=gl_FragCoord.xy/screen.xy;
 vec2 st=vec2(uv.x,1.-uv.y);
 vec4 water=texture(resolved,uv);
 color=vec4(water.rgb,1.);
 if(screen.z<.5)return;
 vec2 cell=grid.xy+st*grid.zw;
 vec4 info=texture(motion,cell);
 float line=(info.a-grid.y)/grid.w;
 float depth=st.y-line;
 float ripple=(info.r*255.-128.)*.00034;
 if(extras.x>.5&&water.a>.02&&depth>-.085&&depth<.13){
  vec2 mirror=vec2(st.x+ripple,line-abs(depth)-.012);
  vec4 reflection=texture(actor,clamp(mirror,vec2(0.),vec2(1.)));
  float sheen=.43*(1.-smoothstep(.005,.12,abs(depth)))*water.a;
  color.rgb=mix(color.rgb,reflection.rgb,reflection.a*sheen);
 }
 float wet=smoothstep(-.006,.012,depth);
 vec4 body=texture(actor,clamp(st+vec2(ripple*.4*wet,0.),vec2(0.),vec2(1.)));
 float absorption=wet*(.21+min(.40,max(0.,depth)*1.5))*(extras.y>.5?.77:1.28);
 vec3 underwater=mix(body.rgb,water.rgb,absorption);
 underwater+=vec3(.07,.12,.12)*wet*info.b*extras.z;
 color.rgb=mix(color.rgb,underwater,body.a);
}`
