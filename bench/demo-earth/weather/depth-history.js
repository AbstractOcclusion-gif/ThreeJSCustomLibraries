import {Mesh, PlaneGeometry, Scene, ShaderMaterial, WebGLRenderTarget} from 'three';
import {resolveGLSL} from './range.js';

// Optional flight-only MRT. Keep scene range in A of colour. Metadata
// holds log cloud distance, expected previous distance and signed motion
// (1/8 pixel precision). Reject large motion instead of saturating it.
export const metadata22 = `
#ifdef DISTANCE22
layout(location=1) out vec4 meta22;
float encode22(float km){return log2(1.+km*10.)/11.32;}
#endif
`;
export const project22 = `
#ifdef DISTANCE22
 vec2 deltaPx=(uv-vUv)*vec2(textureSize(history,0));
 if(max(abs(deltaPx.x),abs(deltaPx.y))<15.8)
   meta22.yzw=vec3(encode22(length(previousRay)),(128.+deltaPx*8.)/255.);
#else
`;

const resolve = `
varying vec2 vUv;
uniform sampler2D raw22,resolveDepth22,lastDepth22,history;
uniform float historyWeight;
${resolveGLSL}
void main(){
 ivec2 at=ivec2(gl_FragCoord.xy), size=textureSize(raw22,0);
 vec4 now=texelFetch(raw22,at,0);
 gl_FragColor=now;
 vec4 meta=texelFetch(resolveDepth22,at,0);
 if(historyWeight<=0.||meta.y==0.||now.g<.012)return;
 vec2 uv=vUv+(meta.zw*255.-128.)/(8.*vec2(size));
 if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return;
 float oldKm=texture2D(lastDepth22,uv).r;
 float valid=1.-smoothstep(.007,.026,abs(oldKm-meta.y));
 if(valid<=0.)return;
 vec4 last=gatherWeather(history,uv,now.a,true);
 vec3 lo=now.rgb,hi=now.rgb;
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
   vec4 tap=texelFetch(raw22,clamp(at+ivec2(x,y),ivec2(0),size-1),0);
   if(abs(tap.a-now.a)<.018){
     lo=min(lo,tap.rgb);
     hi=max(hi,tap.rgb);
   }
 }
 float keep=historyWeight*valid*last.a*(1.-smoothstep(.04,.25,abs(now.g-last.g)));
 gl_FragColor.rgb=mix(now.rgb,clamp(last.rgb,lo,hi),keep);
}`;

export function depthHistory(uniforms, vertexShader) {
  let raw = new WebGLRenderTarget(1, 1, {count: 2, depthBuffer: false}),
    old = raw.clone();
  const scene = new Scene();
  const material = new ShaderMaterial({
    uniforms: {
      history: uniforms.history,
      historyWeight: uniforms.historyWeight,
      raw22: {value: null},
      resolveDepth22: {value: null},
      lastDepth22: {value: null},
    },
    vertexShader,
    fragmentShader: resolve,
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
    finish(renderer, camera, target) {
      material.uniforms.raw22.value = raw.texture;
      material.uniforms.resolveDepth22.value = raw.textures[1];
      material.uniforms.lastDepth22.value = old.textures[1];
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      [raw, old] = [old, raw];
    },
    dispose() {
      raw.dispose();
      old.dispose();
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
