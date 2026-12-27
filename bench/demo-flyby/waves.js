import {gustGLSL, windFront} from './gust.js';
import {shoreGain} from './waterline.js';
import * as T from 'three';
import {makeBands, waveGain} from './spectrum.js';
// Share the Gerstner band constants with surface contact. Precompute wave
// direction, frequency and phase once per frame instead of at every vertex.
export function bindWaves(material) {
  const windGain = 0.42;
  const tau = 2 * Math.PI;
  const bands = makeBands();
  const waves = bands.map(() => new T.Vector4()),
    u = material.uniforms;
  if (u.shower) u.windAuto = {value: true};
  u.flightBands = {value: waves};
  material.vertexShader = material.vertexShader
    .replace(
      / float waveHash[\s\S]*? void main\(\) \{/,
      `
 ${u.shower ? gustGLSL + 'uniform bool windAuto; varying float windPulse;' : ''}
 uniform vec4 flightBands[16];
 void addWaves(inout WaveField f,vec2 xz,float limit) {
   for(int i=0;i<16;++i){
     vec4 wave=flightBands[i];
     float k=length(wave.xy);
     float len=6.2831853/k;
     if(len<=limit*.7)continue;
     vec2 dir=wave.xy/k;
     float phase=dot(wave.xy,xz)+wave.z;
     float a=wave.w*smoothstep(limit*.7,limit*1.5,len);
     ${u.shower ? 'if(i<' + bands.filter((b) => b.group === 'wind').length + ')a*=1.+windPulse*' + windGain + ';' : ''}
     float sn=a*sin(phase),cs=a*cos(phase);
     f.height+=sn;
     f.slope+=cs*wave.xy;
     f.shift+=cs*dir;
     f.derivative-=k*sn*vec3(dir.x*dir.x,dir.x*dir.y,dir.y*dir.y);
   }
 }
 void main() {`,
    )
    .replace(
      /  band\(field,.*\n  band\(field,.*/,
      (u.shower ? '  windPulse=windAuto?windFront(vSource):0.;' : '') +
        '  if(limit<318.)addWaves(field,vSource,limit);',
    );
  return {
    sync(heights) {
      for (let i = 0; i < waves.length; i++) {
        const b = bands[i],
          heading = u.heading.value + b.angle;
        waves[i].set(
          b.k * Math.cos(heading),
          b.k * Math.sin(heading),
          (b.phase - b.omega * u.clock.value) % tau,
          waveGain(b, b.group === 'wind' ? heights.longSea : heights.longSwell) * heights[b.group],
        );
      }
    },
    // Invert the horizontal Gerstner displacement near the landing gear.
    height(p, camera = p) {
      if (p.y > 24) return 0;
      let x = p.x,
        z = p.z,
        y = 0;
      const limit = Math.max(1.9, camera.y * 0.042, 0.172 * Math.hypot(p.x - camera.x, p.z - camera.z));
      for (let step = 0; step < 3; step++) {
        const gain = u.wideShelf ? shoreGain(u, x, z) : 1;
        const wind = u.windAuto?.value
          ? 1 + windGain * windFront(u.shower.value, x, z, u.showerTime.value, u.stormFX.value.w)
          : 1;
        let dx = 0,
          dz = 0;
        y = 0;
        for (let i = 0; i < waves.length; i++) {
          const w = waves[i],
            b = bands[i],
            phase = w.x * x + w.y * z + w.z;
          const amp =
            gain * (b.group === 'wind' ? wind : 1) * w.w * T.MathUtils.smoothstep(b.length, 0.7 * limit, 1.5 * limit);
          const shift = (amp * Math.cos(phase)) / b.k;
          y += amp * Math.sin(phase);
          dx += shift * w.x;
          dz += shift * w.y;
        }
        x = p.x - dx * u.choppiness.value;
        z = p.z - dz * u.choppiness.value;
      }
      return y;
    },
  };
}
