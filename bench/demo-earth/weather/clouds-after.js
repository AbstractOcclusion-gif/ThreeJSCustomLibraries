import {
  HalfFloatType,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  PlaneGeometry,
  ShaderMaterial,
  WebGLRenderTarget,
} from 'three';
import {scattering} from '../atmosphere.js';
import {valleyHaze} from '../inland/mist.js';
import {RADIUS} from '../navigation.js';
import {cloudLightGLSL} from './cloud-light.js';
import {layers17} from './flyby-compose.js';
import {cloudLayersGLSL} from './globe.js';
import {fogTapGLSL} from './height-fog.js';
import {packKmGLSL} from './occlusion.js';
import {profileGLSL} from './profile.js';
import {farDeckGLSL, rangeGLSL, resolveGLSL} from './range.js';
import {airGLSL} from './sun-columns.js';
import {projectedLight} from './transmission.js';

// Clouds laid over the finished ground, the order of Tailfin by Felix Yang (MIT licence,
// github.com/felixpy/tailfin). The ground is drawn once, its own depth tells the marches
// where to stop, and one pass lays both cloud layers over the frame.
// Streamed tiles end somewhere in this range, in km. Haze over the far deck starts there,
// so that the ground beyond them and the sky meet without a line.
const HAZED_GROUND = ['30.', '60.'];
const depthGLSL = `
uniform highp sampler2D sceneDepth;
uniform vec2 nearFar;
uniform vec3 vertical,right,topDir,forward;
uniform float heightKm;
const float radius=${RADIUS}.;
// The fallback globe has colour but no mesh depth while terrain loads.
// Stop both cloud passes at the same sea-level intersection on those rays.
float globeKm(vec3 ray){
 float b=dot(vertical,ray)*(radius+heightKm);
 float c=heightKm*(2.*radius+heightKm);
 float disc=b*b-c;
 if(b>=0.||disc<=0.)return 1.e5;
 return c/(-b+sqrt(disc));
}
// Eye to surface in km. Subtract from one first: a distant depth has few bits below it.
float depthKm(float d,vec2 uv){
 float z=nearFar.x/((1.-d)+d*nearFar.x/nearFar.y);
 return z*length(vec3((uv*2.-1.)*lens,1.));
}
`;
const vertexShader = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
// What occlusion.js draws the ground a second time for: one distance per cloud pixel.
const rangeShader = `
varying vec2 vUv;
uniform vec2 lens;
${depthGLSL}
${packKmGLSL}
void main(){
 float d=textureLod(sceneDepth,vUv,0.).r;
 if(d<1.)gl_FragColor=packKm(depthKm(d,vUv));
 else{
   vec2 s=(vUv*2.-1.)*lens;
   gl_FragColor=packKm(globeKm(normalize(forward+right*s.x+topDir*s.y)));
 }
}`;
const composeShader = `
varying vec2 vUv;
uniform sampler2D sceneColor,puffImage,gulf,optics,nightMap;
uniform highp sampler2DArray weatherCube;
uniform vec3 sun;
uniform vec2 lens,puffSize;
uniform float inspectSea;
uniform bool unified22,shaftsOn;
uniform int samples;
${depthGLSL}
${valleyHaze}
${rangeGLSL}
${resolveGLSL}
${layers17}
${cloudLightGLSL}
${fogTapGLSL}
${airGLSL}
${profileGLSL}
${farDeckGLSL}
${projectedLight}
${scattering}
float sunInAir(vec3 p,float h){return 1.;}
${cloudLayersGLSL}
void main(){
 ivec2 at=ivec2(gl_FragCoord.xy);
 vec3 color=texelFetch(sceneColor,at,0).rgb;
 float d=texelFetch(sceneDepth,at,0).r;
 vec2 s=(vUv*2.-1.)*lens;
 vec3 ray=normalize(forward+right*s.x+topDir*s.y);
 float km=1.e5,hazed=1.;
 if(d<1.){
   km=depthKm(d,vUv);
   hazed=smoothstep(${HAZED_GROUND.join(',')},km);
 }else{
   float globe=globeKm(ray);
   if(globe<1.e5)km=min(globe,rimKm());
 }
 vec4 far,near;
 layers17(vUv,surfaceCode(km,heightKm),far,near);
 float visible=farDeck(ray,vertical,heightKm)*mix(1.,hazedDeck(ray,vertical,heightKm),hazed);
 gl_FragColor=vec4(cloudLayers(color,ray,km,far,near,visible),1.);
}`;

export function createCloudsAfter(u) {
  const measured = new WebGLRenderTarget(1, 1, {
      minFilter: NearestFilter,
      magFilter: NearestFilter,
      depthBuffer: false,
    }),
    frame = new WebGLRenderTarget(1, 1, {type: HalfFloatType, depthBuffer: false});
  const uniforms = {...u, sceneColor: {value: null}, sceneDepth: {value: null}, nearFar: {value: [0, 0]}};
  const material = (fragmentShader) =>
    new ShaderMaterial({vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false});
  const range = material(rangeShader),
    compose = material(composeShader);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1),
    quad = new Mesh(new PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  function pass(renderer, shader, target, width, height) {
    const previous = renderer.getRenderTarget();
    target.setSize(width, height);
    quad.material = shader;
    try {
      renderer.setRenderTarget(target);
      renderer.render(quad, camera);
    } finally {
      renderer.setRenderTarget(previous);
    }
    return target.texture;
  }
  return {
    // scene: a target with its depth texture, drawn by eye.
    read(scene, eye) {
      uniforms.sceneColor.value = scene.texture;
      uniforms.sceneDepth.value = scene.depthTexture;
      uniforms.nearFar.value = [eye.near, eye.far];
    },
    range: (renderer, width, height) => pass(renderer, range, measured, width, height),
    compose: (renderer, width, height) => pass(renderer, compose, frame, width, height),
    dispose() {
      measured.dispose();
      frame.dispose();
      range.dispose();
      compose.dispose();
      quad.geometry.dispose();
    },
  };
}
