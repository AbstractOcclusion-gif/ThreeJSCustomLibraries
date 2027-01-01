import * as T from 'three';
import {addLightSlot} from '../../src/core/light-slots.js';
import {createChannelCausticMaterial} from '../../src/water/channel-material.js';
import {createWaveBank} from '../../src/water/waves.js';
import {SPAN} from './terrain/land.js';

// The channel's refracted grid only. The extra margin catches rays
// arriving from outside the cut edges of this small seabed sample.
const width=SPAN*1.25,segments=56,pixels=192;
const waves={waveCount:15,directionSpread:1,waveLengthMeters:.35,waveHeightMeters:.008,windFromDegrees:-12,animationSpeed:.23};
export function coveLight(depth){
  const bank=createWaveBank();
  bank.configure(waves);
  const sun={value:new T.Vector3()},strength={value:0};
  const target=new T.WebGLRenderTarget(pixels,pixels,{type:T.HalfFloatType,depthBuffer:false});
  const material=createChannelCausticMaterial({...bank.uniforms,uSkySun:sun,
    causticDepth:{value:depth},causticNormalScale:{value:1},rippleActive:{value:false},
    rippleMap:{value:null},rippleCell:{value:1},rippleStrength:{value:0},
    rippleBounds:{value:new T.Vector4(-width/2,-width/2,width,width)}});
  const grid=new T.Mesh(new T.PlaneGeometry(2,2,segments,segments).rotateX(-Math.PI/2),material);
  grid.frustumCulled=false;
  const slot={key:'cove',worldPosition:true,uniforms:{coveMap:{value:target.texture},coveStrength:strength},
    declarations:'uniform sampler2D coveMap;uniform float coveStrength;',
    directional:`
      if(coveStrength>0.){
        float focus=texture2D(coveMap,.5+vLightWorld.xz/${width.toFixed(3)}).r;
        directLight.color*=vec3(.53,.96,1.08)*(1.+coveStrength*clamp(focus-1.,-.74,3.));
      }`};
  const receivers=new Map();
  return {
    prepare(renderer,root,on){
      const supported=on&&renderer?.extensions?.has('EXT_color_buffer_float');
      strength.value=supported ? .43 : 0;
      if(!strength.value)return;
      for(const child of root.children){
        if(child===root.children[1])continue; // Cut walls are outside the water.
        const m=child.material;
        if(!receivers.has(m))receivers.set(m,addLightSlot(m,slot));
      }
    },
    draw(renderer,camera,key,elapsed){
      if(!strength.value)return;
      sun.value.subVectors(key.position,key.target.position).normalize();
      bank.uniforms.uWindTime.value=elapsed;
      const previous=renderer.getRenderTarget(),refresh=renderer.shadowMap.needsUpdate;
      try{
        renderer.setRenderTarget(target);
        renderer.render(grid,camera);
      }finally{
        renderer.setRenderTarget(previous);renderer.shadowMap.needsUpdate=refresh;
      }
    },
    get cost(){
      return strength.value?{draws:1,triangles:2*segments**2,vertices:(segments+1)**2,bytes:pixels**2*8}:null;
    },
    dispose(){
      for(const remove of receivers.values())remove();
      receivers.clear();grid.geometry.dispose();material.dispose();target.dispose();
    }
  };
}
