import * as T from 'three';
import {ORIGINAL, TONE_MAPS} from './looks.js';
import {gradeShader} from '../../src/camera/grade-shader.js';
import {sunRayShader} from '../../src/weather/three/sun-ray-shader.js';
import {FXAAShader} from 'three/addons/shaders/FXAAShader.js';
const shaftShader = sunRayShader({steps: 19, falloff: 0.94, sample: 'skyAt(uv)'});
// Share the kit's output transform and radial sun gather, with a small buffer
// for both the bright pass and the rays. Keep the aircraft in native MSAA.
export function createFlightPost(renderer, filter = null) {
  const target = new T.WebGLRenderTarget(1, 1, {depthBuffer: false, type: T.HalfFloatType});
  // For antialiasing: the finished frame as the screen shows it, which Three's FXAA then smooths onto the screen.
  const flat = new T.WebGLRenderTarget(1, 1, {depthBuffer: false});
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const point = new T.Vector3(),
    forward = new T.Vector3(),
    size = new T.Vector2();
  const settings = {...ORIGINAL};
  const u = {
    ...filter?.uniforms,
    softenEdges: {value: false},
    tClouds: {value: null},
    hasClouds: {value: false},
    tAir: {value: null},
    hasAir: {value: false},
    tDiffuse: {value: null},
    sceneDepth: {value: null},
    sunScreen: {value: new T.Vector3()},
    texel: {value: new T.Vector2()},
    uBloom: {value: 0},
    uNight: {value: 0},
    uThreshold: {value: ORIGINAL.threshold},
    uRadius: {value: ORIGINAL.radius},
    uNightGlow: {value: ORIGINAL.nightGlow},
    glowStep: {value: new T.Vector2()},
    tGlow: {value: target.texture},
    uExposure: {value: 1},
    uEncode: {value: false},
    uContrast: {value: 1},
    uMode: {value: 3},
    uSaturation: {value: 1},
    uVignette: {value: 0},
  };
  const shader = (fragmentShader) =>
    new T.ShaderMaterial({
      toneMapped: false,
      depthTest: false,
      depthWrite: false,
      uniforms: u,
      fragmentShader,
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    });
  // Only the final composite can opt in. Keep bloom, sun rays, cockpit
  // and HUD outside the filter. Work along high-contrast silhouettes.
  const sceneSample = /* glsl */ `
 uniform bool softenEdges;
 vec3 sampleScene(vec2 uv){
   vec3 col=texture2D(tDiffuse,uv).rgb;
   if(!softenEdges)return col;
   float luma=dot(col,vec3(.2126,.7152,.0722));
   vec2 slope=vec2(dFdx(luma),dFdy(luma));
   float contrast=length(slope);
   float weight=smoothstep(.085,.35,contrast/(.05+luma));
   if(weight>0.){
     vec2 tangent=vec2(-slope.y,slope.x)/contrast;
     vec2 offset=(tangent*.86+slope/contrast*.22)/vec2(textureSize(tDiffuse,0));
     vec3 pair=textureLod(tDiffuse,uv-offset,0.).rgb+textureLod(tDiffuse,uv+offset,0.).rgb;
     col=mix(col,pair*.5,.53*weight);
   }
   return col;
 }`;
  const sky = (smooth = false) => `
 uniform sampler2D tClouds,tDiffuse;
 uniform bool hasClouds;
 ${smooth ? sceneSample : ''}
 vec3 skyAt(vec2 uv){
   vec3 col=${smooth ? 'sampleScene(uv)' : 'texture2D(tDiffuse,uv).rgb'};
   if(hasClouds){vec4 cloud=texture2D(tClouds,uv);col=col*cloud.a+cloud.rgb;}
   return col;
 }`;
  const gather = shader(
    sky() +
      `
 varying vec2 vUv;
 uniform highp sampler2D sceneDepth;
 uniform vec3 sunScreen;
 uniform vec2 texel;
 uniform float uBloom,uNight,uThreshold;
 uniform vec2 glowStep;
 const float rayGlare=.86;
 #define viewUV vUv
 #define sceneColor tDiffuse
 ${shaftShader}
 // The alpha channel carries warm window light below the daylight threshold.
 // Sample after cloud occlusion, so the city disappears in dense cloud.
 vec4 highlight(vec2 p){
   vec3 c=skyAt(p);
   float peak=max(c.r,max(c.g,c.b));
   float warm=max(0.,c.r-c.b);
   float lamp=min(1.7,warm)*smoothstep(.065,.34,warm);
   return vec4(min(vec3(4.),c)*smoothstep(uThreshold,uThreshold+1.05,peak),lamp);
 }
 void main(){
   vec4 glow=vec4(0.);
   if(uBloom>0.){
     // Cover the whole low-resolution pixel at night, including on Eco.
     vec2 d=mix(texel,glowStep/3.,uNight);
     vec2 other=vec2(d.x,-d.y);
     glow=highlight(vUv+d)+highlight(vUv-d)+highlight(vUv+other)+highlight(vUv-other);
     if(uNight>0.){
       vec2 x=vec2(d.x,0.),y=vec2(0.,d.y);
       glow+=uNight*(highlight(vUv)+highlight(vUv+x)+highlight(vUv-x)+highlight(vUv+y)+highlight(vUv-y));
     }
     glow*=uBloom/(4.+5.*uNight);
   }
   if(sunScreen.z>0.)glow.rgb+=sunRays()*sunScreen.z;
   gl_FragColor=glow;
 }`,
  );
  const output = shader(
    sky(true) + (filter?.glsl ?? '') +
      `uniform sampler2D tGlow,tAir;uniform vec2 texel;uniform bool hasAir;uniform float uNight,uRadius,uNightGlow;
 vec3 background(vec2 p){
   vec3 col=skyAt(p);
   ${filter ? 'col=sceneFilter(col,p);' : ''}
   if(hasAir){vec4 air=texture2D(tAir,p);col=col*air.a+air.rgb;}
   return col;
 }
 vec3 diffuseBloom(vec2 p){
   vec2 delta=texel*4.*uRadius;
   vec4 center=texture2D(tGlow,p);
   vec4 pair=texture2D(tGlow,p+delta)+texture2D(tGlow,p-delta);
   vec3 c=(center.rgb+pair.rgb)/3.;
   if(uNight>0.){
     // The second diagonal rounds the halo. Retain a brighter core.
     delta.y=-delta.y;
     float ring=pair.a+texture2D(tGlow,p+delta).a+texture2D(tGlow,p-delta).a;
     c+=vec3(1.,.435,.135)*uNight*uNightGlow*(1.15*center.a+.49*ring);
   }
   return c;
 }` +
      gradeShader('background(vUv)+diffuseBloom(vUv)', ''),
  );
  const edges = new T.ShaderMaterial({
    toneMapped: false,
    depthTest: false,
    depthWrite: false,
    uniforms: {tDiffuse: {value: flat.texture}, resolution: {value: new T.Vector2()}},
    vertexShader: FXAAShader.vertexShader,
    fragmentShader: FXAAShader.fragmentShader,
  });
  return {
    settings,
    compare: false,
    // Smooths the edges of the finished frame (Three's FXAA): one more pass over the screen, in place of softenEdges.
    antialias: false,
    dispose() {
      flat.dispose();
      edges.dispose();
      target.dispose();
      quad.geometry.dispose();
      gather.dispose();
      output.dispose();
    },

    draw(input, eye, sun, inside, share, sunlight, darkAdaptation, softenEdges = false) {
      const smooth = this.antialias && !this.compare;
      u.softenEdges.value = softenEdges && !this.compare && !smooth;
      u.uEncode.value = smooth;
      renderer.getDrawingBufferSize(size);
      const divisor = share <= 0.245 ? 7 : share < 0.4 ? 5 : 4;
      target.setSize(Math.ceil(size.x / divisor), Math.ceil(size.y / divisor));
      u.texel.value.set(1 / size.x, 1 / size.y);
      u.tAir.value = input.volume ?? null;
      u.hasAir.value = !!input.volume;
      u.tClouds.value = input.clouds ?? null;
      u.hasClouds.value = !!input.clouds;
      u.tDiffuse.value = input.color;
      u.sceneDepth.value = input.depth;
      const facing = eye.getWorldDirection(forward).dot(sun);
      point.copy(sun).multiplyScalar(9000).add(eye.position).project(eye);
      const fade = 1 - T.MathUtils.smoothstep(Math.max(Math.abs(point.x), Math.abs(point.y)), 0.92, 1.32);
      const look = this.compare ? ORIGINAL : settings;
      u.sunScreen.value.set(
        point.x * 0.5 + 0.5,
        point.y * 0.5 + 0.5,
        look.shafts && facing > 0.1 ? 1.06 * look.rayGain * sunlight * fade * (1 - inside) : 0,
      );
      u.uBloom.value = look.bloom;
      u.uThreshold.value = look.threshold;
      u.uRadius.value = look.radius;
      u.uNightGlow.value = look.nightGlow;
      u.uMode.value = look.film ? TONE_MAPS[look.toneMap] : TONE_MAPS.ACES;
      u.uNight.value = look.bloom > 0 ? darkAdaptation : 0;
      u.glowStep.value.set(1 / target.width, 1 / target.height);
      u.uContrast.value = look.film ? look.contrast : 1;
      u.uSaturation.value = look.film ? look.saturation : 1;
      u.uVignette.value = look.film ? look.vignette : 0;
      u.uExposure.value = renderer.toneMappingExposure * (look.film ? look.exposure : 1);
      quad.material = gather;
      renderer.setRenderTarget(target);
      renderer.render(quad, camera);
      quad.material = output;
      if (smooth) {
        flat.setSize(size.x, size.y);
        renderer.setRenderTarget(flat);
        renderer.render(quad, camera);
        edges.uniforms.resolution.value.set(1 / size.x, 1 / size.y);
        quad.material = edges;
      }
      renderer.setRenderTarget(null);
      renderer.render(quad, camera);
    },
  };
}
