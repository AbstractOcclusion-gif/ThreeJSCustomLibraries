import {DataTexture, RGFormat, LinearFilter} from 'three';
import {BAY, SOUTH, loadPacked} from './coast.js';

export const glowSize = 128;

// As in Earth's bankGlow, evaluate the upward light at the opacity-weighted
// cloud position. The ray marcher has already integrated depth and opacity.
// Reconstruct in world space, not in the drifting, periodic cloud frame.
const declaration = `
uniform sampler2D townUplight;
uniform float cityGlow;
vec3 underCloud(vec3 at, float opacity, float path, float above){
 vec2 uv=(at.xz-vec2(0.,${SOUTH}.))/${BAY}.+.5;
 float rim=max(abs(uv.x-.5),abs(uv.y-.5));
 if(rim>=.5)return vec3(0.);
 vec2 flux=textureLod(townUplight,uv,0.).rg;
 float high=smoothstep(540.,1420.,at.y);
 float source=mix(flux.r,flux.g,.18+.82*high)*(1.-smoothstep(.41,.5,rim));
 float lift=1./(1.+max(0.,at.y-520.)*.00175);
 float through=mix(.28+.72*opacity,.08+.58*(1.-opacity),above);
 float embedded=mix(.18,1.,smoothstep(15.,315.,path));
 vec3 amber=mix(vec3(1.,.405,.137),vec3(1.,.55,.29),high);
 return amber*(source*opacity*through*lift*embedded*cityGlow*.15);
}`;
const contribution = `
 if(cityGlow>0. && flightLight.w<.999 && trans<.996){
   float massDistance=moment/(1.-trans);
   vec3 cloudSite=cameraWorld[3].xyz+dir*massDistance;
   float above=smoothstep(-130.,290.,cameraWorld[3].y-cloudSite.y);
   lit+=underCloud(cloudSite,1.-trans,massDistance,above)*(1.-flightLight.w);
 }
`;
export async function attachCityGlow(volume) {
  const start = 'varying vec2 screenUV;';
  const finish = 'gl_FragColor=vec4(mix(lit,overcast,veil),trans*(1.-veil));';
  if (!volume.fragmentShader.includes(start) || !volume.fragmentShader.includes(finish))
    throw Error('Missing Flyby cloud lighting hook');
  const bytes = new Uint8Array(await loadPacked(new URL('./assets/uplight.gz', import.meta.url)));
  if (bytes.length !== glowSize * glowSize * 2) throw Error('Invalid uplight field');
  const texture = new DataTexture(bytes, glowSize, glowSize, RGFormat);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  Object.assign(volume.uniforms, {townUplight: {value: texture}, cityGlow: {value: 1}});
  volume.fragmentShader = volume.fragmentShader
    .replace(start, start + declaration)
    .replace(finish, contribution + finish);
  return texture;
}

export function bindGlow($, volume) {
  const on = $('cityGlow'),
    power = $('glowPower'),
    compare = $('compareGlow');
  function sync() {
    volume.uniforms.cityGlow.value = on.checked ? power.valueAsNumber * 0.01 : 0;
    power.disabled = !on.checked;
    $('glowReadout').textContent = power.value + '%';
    compare.textContent = on.checked ? 'Glow off' : 'Glow on';
    volume.resetHistory();
  }
  on.onchange = power.oninput = sync;
  compare.onclick = () => {
    on.checked = !on.checked;
    sync();
  };
  sync();
}
