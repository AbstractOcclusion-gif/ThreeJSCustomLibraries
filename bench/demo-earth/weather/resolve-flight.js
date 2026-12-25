import {
  HalfFloatType,
  Mesh,
  PlaneGeometry,
  RedFormat,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  WebGLRenderTarget,
} from 'three';
import {resolveGLSL} from './range.js';

// Transient motion is only needed until resolve. The two retained buffers
// each contain radiance, opacity, shafts, scene depth and one cloud range.
export function flightTarget(half) {
  const target = new WebGLRenderTarget(1, 1, {
    type: half ? HalfFloatType : UnsignedByteType,
    count: 2,
    depthBuffer: false,
  });
  target.textures[1].format = RedFormat;
  return target;
}

export const metadata23 = `
#ifdef NEAR23
uniform bool steady,detailed;
layout(location=1) out vec4 meta23;
float range23(float km){
 #ifdef PACKED23
 return log2(1.+km*40.)/14.;
 #else
 return km;
 #endif
}
#endif
`;

// Rays without cloud still carry sunlit air. Reproject them by direction, as
// for the transparent rays below, unless the march replaces this afterwards.
export const clearRay23 = `
void clearRay(vec3 ray){
 #ifdef NEAR23
 vec3 before=eyeDelta+ray*30.;
 float z=dot(before,oldForward);
 vec2 uv=.5+.5*vec2(dot(before,oldRight),dot(before,oldTop))/(max(.001,z)*oldLens);
 meta23.x=range23(30.);
 vec2 travel=(uv-vUv)*vec2(textureSize(history,0));
 if(historyWeight<=0.||!steady||z<=0.||any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return;
 #ifdef PACKED23
 if(max(abs(travel.x),abs(travel.y))>43.)return;
 meta23.zw=(128.+sign(travel)*min(8.*abs(travel),84.+abs(travel)))/255.;
 #else
 meta23.zw=travel;
 #endif
 meta23.y=range23(length(before));
 #endif
}
`;

export const reproject23 = `
 float km23=depth/max(1.-trans,.00001);
 float blend23=valleyDepth&&!clipWeather?fade:1.;
 float opacity23=opacity*blend23;
 float code23=clipWeather?surfaceCode(ground,heightKm):
   (valleyDepth?opacity23*sqrt(km23/64.):fade);
 gl_FragColor=vec4(light*blend23,opacity23,sunlight,code23);
 meta23.x=range23(km23);
 // At a receding edge a transparent ray has no measured distance.
 // Rotation still projects it exactly. Use a far anchor for that case.
 if(historyWeight>0.&&(steady||opacity23>.012)){
   float hit23=steady&&opacity23<=.012?max(1.,start):max(.018,km23);
   vec3 p23=normalize(vertical*r+ray*hit23);
   vec3 east23=normalize(vec3(-p23.y,p23.x,.000001));
   vec2 flow=flow22(p23);
   vec3 drift23=(flow.x*east23+flow.y*cross(p23,east23))*.001*windDelta;
   vec3 before23=eyeDelta+ray*hit23-drift23;
   float z23=dot(before23,oldForward);
   vec2 uv23=.5+.5*vec2(dot(before23,oldRight),dot(before23,oldTop))/(max(.001,z23)*oldLens);
   vec2 delta23=(uv23-vUv)*vec2(textureSize(history,0));
   bool onScreen=all(greaterThan(uv23,vec2(0.))) && all(lessThan(uv23,vec2(1.)));
   float travel=max(abs(delta23.x),abs(delta23.y));
   bool reuse=steady?onScreen:travel<15.8;
   #ifdef PACKED23
     if(steady)reuse=reuse&&travel<43.;
   #endif
   if(z23>0.&&reuse){
     meta23.y=range23(length(before23));
     #ifdef PACKED23
      // E23.1 keeps eighth-pixel accuracy up to 12 pixels and
      // uses the remaining codes for wider turns on byte targets.
      vec2 packedDelta=steady?sign(delta23)*min(8.*abs(delta23),84.+abs(delta23)):8.*delta23;
      meta23.zw=(128.+packedDelta)/255.;
     #else
      meta23.zw=delta23;
     #endif
   }
 }
`;

const resolve23 = `
varying vec2 vUv;
uniform highp sampler2D raw23,motion23,lastRange23,history;
uniform float historyWeight,windDelta;
uniform vec3 eyeDelta;
uniform bool steady,detailed;
layout(location=1) out vec4 rangeOut;
${resolveGLSL}
void main(){
 ivec2 at=ivec2(gl_FragCoord.xy), size=textureSize(raw23,0);
 vec4 now=texelFetch(raw23,at,0);
 vec4 meta=texelFetch(motion23,at,0);
 rangeOut=vec4(meta.x,0.,0.,1.);
 gl_FragColor=now;
 // Use the same neighbourhood for reconstruction and history bounds.
 // A depth break excludes a tap even if its colour matches perfectly.
 if(now.g<.001&&(!steady||meta.y<=0.))return;
 vec3 centre=now.rgb;
 vec3 filtered=now.rgb*4.;
 float total=4.;
 vec2 slope=vec2(0.);
 vec3 lo=now.rgb,hi=now.rgb;
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
   if(x==0&&y==0)continue;
   vec4 tap=texelFetch(raw23,clamp(at+ivec2(x,y),ivec2(0),size-1),0);
   if(!clipWeather||abs(tap.a-now.a)<.018){
     float weight=float(2-abs(x))*float(2-abs(y));
     filtered+=weight*tap.rgb;
     total+=weight;
     if(detailed)slope+=vec2(x,y)*weight*(tap.r-centre.r);
     lo=min(lo,tap.rgb);
     hi=max(hi,tap.rgb);
   }
 }
 // Preserve the texture of distant tops. At the near rim or in a
 // chaotic patch, smooth more strongly. Never spread across a ridge.
 #ifdef PACKED23
 float distanceKm=(exp2(meta.x*14.)-1.)/40.;
 #else
 float distanceKm=meta.x;
 #endif
 float nearWeight=1.-smoothstep(.5,4.,distanceKm);
 float roughness=smoothstep(.04,.28,hi.r-lo.r);
 float spatial=.48+.24*nearWeight+.19*roughness;
 now.rgb=mix(now.rgb,filtered/total,spatial);
 // Keep the transmittance filter. Resolve small variations of light
 // inside a continuous cloud without sharpening the silhouette.
 if(detailed){
   float body=smoothstep(.04,.55,now.g)*(1.-smoothstep(.15,.55,hi.g-lo.g));
   // An isolated hot sample has no consistent slope across the kernel.
   float alignment=length(slope)/max(.016,hi.r-lo.r);
   now.r=mix(now.r,centre.r,body*.47*smoothstep(.95,3.,alignment));
 }
 gl_FragColor.rgb=now.rgb;
 if(meta.y<=0.||historyWeight<=0.||(!steady&&now.g<.012))return;
 vec2 offset=meta.zw;
 #ifdef PACKED23
 offset=(offset*255.-128.)/8.;
 if(steady)offset=sign(offset)*max(abs(offset),abs(offset)*8.-84.);
 #endif
 vec2 uv=vUv+offset/vec2(size);
 if(any(lessThan(uv,vec2(.001)))||any(greaterThan(uv,vec2(.999))))return;
 float old=texture2D(lastRange23,uv).r;
 #ifdef PACKED23
 float valid=1.-smoothstep(.012,.036,abs(old-meta.y));
 #else
 float valid=1.-smoothstep(.12,.43,abs(old-meta.y)/max(.15,meta.y));
 #endif
 // Rotation has a unique previous ray even when the opacity moment
 // jumps between two depth layers. Only translation creates parallax.
 float confidence=0.;
 if(steady){
   float travelKm=length(eyeDelta)+.012*abs(windDelta);
   float parallax=travelKm/max(.06,distanceKm);
   float trust=1.-smoothstep(.004,.075,parallax);
   // A moving dither has to settle on a still camera too.
   confidence=trust*(detailed?1.:smoothstep(.04,.65,length(offset)));
   valid=mix(valid,1.,trust*.98);
 }
 if(valid<=0.)return;
 vec4 last=clipWeather?gatherWeather(history,uv,now.a,true):vec4(texture2D(history,uv).rgb,1.);
 // Transmittance alone cannot detect a moving shadow inside an opaque core.
 float lighting=1.-smoothstep(.085,.38,abs(last.r-now.r));
 // In a turn, a wide far interval can hit or miss an entire tower.
 // Trust the reprojected direction only where the previous footprint
 // has scene depth support and the angular error from travel is tiny.
 float horizon=confidence*smoothstep(.15,.55,length(offset))*smoothstep(6.,10.,distanceKm)
   *smoothstep(.93,.995,last.a);
 float keep=historyWeight*valid*lighting*last.a*(1.-smoothstep(.09,.36,abs(last.g-now.g)));
 if(steady){
   float reactive=1.-smoothstep(.13,.5,abs(last.g-now.g))*smoothstep(.09,.43,abs(last.r-now.r));
   reactive=mix(reactive,1.,horizon);
   keep=mix(keep,historyWeight*last.a*valid*reactive,confidence);
 }
 if(keep<.001)return;
 vec3 margin=(hi-lo)*.18+.0008;
 // Keep the air channel's original clamp. A disappearing bank has
 // no neighbourhood support and must clear promptly.
 margin.rg+=horizon*vec2(.055,.045)*smoothstep(.025,.25,hi.g);
 // Avoid stacking a full spatial blur on top of subpixel history filtering.
 if(steady)now.rgb=mix(now.rgb,centre,.28*confidence*keep);
 vec3 retained=vec3(keep);
 // Give high-contrast light a little more time to converge in a turn.
 // No extra weight on disocclusion, changing opacity or low confidence.
 if(detailed)retained.r+=.045*confidence*smoothstep(.56,.78,keep)*roughness;
 gl_FragColor.rgb=mix(now.rgb,clamp(last.rgb,lo-margin,hi+margin),retained);
}
`;

export function flightHistory(uniforms, vertexShader, half) {
  const raw = new WebGLRenderTarget(1, 1, {
    count: 2,
    depthBuffer: false,
    type: half ? HalfFloatType : UnsignedByteType,
  });
  const scene = new Scene();
  const material = new ShaderMaterial({
    uniforms: {
      history: uniforms.history,
      steady: uniforms.steady,
      detailed: uniforms.detailed,
      windDelta: uniforms.windDelta,
      eyeDelta: uniforms.eyeDelta,
      historyWeight: uniforms.historyWeight,
      clipWeather: uniforms.clipWeather,
      raw23: {value: raw.texture},
      motion23: {value: raw.textures[1]},
      lastRange23: {value: null},
    },
    defines: half ? {} : {PACKED23: 1},
    vertexShader,
    fragmentShader: resolve23,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return {
    begin(w, h) {
      raw.setSize(w, h);
      return raw;
    },
    finish(renderer, camera, target, prior) {
      material.uniforms.lastRange23.value = prior.textures[1];
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    },
    dispose() {
      raw.dispose();
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
