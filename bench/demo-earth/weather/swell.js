import {Vector4} from 'three';
import {makeBands, waveGain} from '../../demo-flyby/spectrum.js';

// Keep three long waves from each Flyby group. The slope texture already
// carries the short ones. Renormalise both ends of the power blend so
// the retained sines still have the requested significant height (4 RMS).
const spectrum = makeBands();
function group(indices) {
  const waves = indices.map((i) => spectrum[i]);
  for (const key of ['gain', 'stormGain']) {
    const scale = Math.SQRT2 / (4 * Math.hypot(...waves.map((wave) => wave[key])));
    for (const wave of waves) wave[key] *= scale;
  }
  return waves;
}
const roll = [...group([0, 1, 3]), ...group([11, 13, 14])];

export function createSwell(u) {
  const bands = roll.map(() => new Vector4());
  u.seaRoll = {value: bands};
  return (centre, heading, seconds, heights) => {
    // Reduce the phase in double precision before moving the origin to the eye.
    for (let i = 0; i < roll.length; i++) {
      const w = roll[i], angle = heading + w.angle;
      const x = w.k * Math.cos(angle), y = w.k * Math.sin(angle);
      const phase = x * centre.x + y * centre.y + w.phase - w.omega * seconds;
      const power = w.group === 'wind' ? heights.longSea : heights.longSwell;
      bands[i].set(x, y, phase % (2 * Math.PI), heights[w.group] * waveGain(w, power));
    }
  };
}

export const swellGLSL = `
uniform vec4 seaRoll[${roll.length}];
// xy: gradient, z: signed height in metres. Fade each wavelength out
// before it aliases. Beyond the longest one only roughness remains.
vec3 swellAt(vec2 p,float footprint){
 vec3 wave=vec3(0.);
 for(int i=0;i<${roll.length};i++){
   vec4 b=seaRoll[i];
   float phase=dot(p,b.xy)+b.z;
   float amp=b.w*(1.-smoothstep(.65,2.8,footprint*length(b.xy)));
   wave+=amp*vec3(b.xy*cos(phase),sin(phase));
 }
 return wave;
}
`;
