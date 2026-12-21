import * as T from 'three';
import {gradeShader} from '../../src/camera/grade-shader.js';
import {sunRayShader} from '../../src/weather/three/sun-ray-shader.js';
const shaftShader = sunRayShader({steps: 19, falloff: 0.94, sample: 'skyAt(uv)'});
// Share the kit's output transform and radial sun gather, with a small buffer
// for both the bright pass and the rays. Keep the aircraft in native MSAA.
export function createFlightPost(renderer) {
  const target = new T.WebGLRenderTarget(1, 1, {depthBuffer: false, type: T.HalfFloatType});
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const point = new T.Vector3(),
    forward = new T.Vector3(),
    size = new T.Vector2();
  const settings = {shafts: true, film: true, bloom: 0.24};
  const u = {
    tClouds: {value: null},
    hasClouds: {value: false},
    tAir: {value: null},
    hasAir: {value: false},
    tDiffuse: {value: null},
    sceneDepth: {value: null},
    sunScreen: {value: new T.Vector3()},
    texel: {value: new T.Vector2()},
    uBloom: {value: 0},
    tGlow: {value: target.texture},
    uExposure: {value: 1},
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
  const sky = `
 uniform sampler2D tClouds,tDiffuse;
 uniform bool hasClouds;
 vec3 skyAt(vec2 uv){
   vec3 col=texture2D(tDiffuse,uv).rgb;
   if(hasClouds){vec4 cloud=texture2D(tClouds,uv);col=col*cloud.a+cloud.rgb;}
   return col;
 }`;
  const gather = shader(
    sky +
      `
 varying vec2 vUv;
 uniform highp sampler2D sceneDepth;
 uniform vec3 sunScreen;
 uniform vec2 texel;
 uniform float uBloom;
 const float rayGlare=.86;
 #define viewUV vUv
 #define sceneColor tDiffuse
 ${shaftShader}
 vec3 highlight(vec2 p){
   vec3 c=skyAt(p);
   float peak=max(c.r,max(c.g,c.b));
   return min(vec3(4.),c)*smoothstep(.85,1.9,peak);
 }
 void main(){
   vec3 glow=vec3(0.);
   if(uBloom>0.)glow=uBloom*.25*(highlight(vUv+texel)+highlight(vUv-texel)+highlight(vUv+texel*vec2(1.,-1.))+highlight(vUv+texel*vec2(-1.,1.)));
   if(sunScreen.z>0.)glow+=sunRays()*sunScreen.z;
   gl_FragColor=vec4(glow,1.);
 }`,
  );
  const output = shader(
    sky +
      `uniform sampler2D tGlow,tAir;uniform vec2 texel;uniform bool hasAir;
 vec3 background(vec2 p){
   vec3 col=skyAt(p);
   if(hasAir){vec4 air=texture2D(tAir,p);col=col*air.a+air.rgb;}
   return col;
 }
 vec3 diffuseBloom(vec2 p){
   vec2 delta=texel*4.;
   vec3 c=texture2D(tGlow,p).rgb;
   c+=texture2D(tGlow,p+delta).rgb+texture2D(tGlow,p-delta).rgb;
   return c/3.;
 }` +
      gradeShader('background(vUv)+diffuseBloom(vUv)', ''),
  );
  return {
    settings,
    dispose() {
      target.dispose();
      quad.geometry.dispose();
      gather.dispose();
      output.dispose();
    },

    draw(input, eye, sun, inside, share, sunlight) {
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
      u.sunScreen.value.set(
        point.x * 0.5 + 0.5,
        point.y * 0.5 + 0.5,
        settings.shafts && facing > 0.1 ? 1.06 * sunlight * fade * (1 - inside) : 0,
      );
      u.uBloom.value = settings.bloom;
      u.uContrast.value = settings.film ? 1.075 : 1;
      u.uSaturation.value = settings.film ? 1.105 : 1;
      u.uVignette.value = settings.film ? 0.24 : 0;
      u.uExposure.value = renderer.toneMappingExposure * (settings.film ? 0.94 : 1);
      quad.material = gather;
      renderer.setRenderTarget(target);
      renderer.render(quad, camera);
      quad.material = output;
      renderer.setRenderTarget(null);
      renderer.render(quad, camera);
    },
  };
}
