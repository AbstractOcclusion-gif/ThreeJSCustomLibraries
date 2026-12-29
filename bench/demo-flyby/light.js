import * as T from 'three';
import {createVolumetricLight} from '../../src/lighting/volumetric.js';

export async function makeCover(volume, signal) {
  const response = await fetch(new URL('./assets/shadows.gz', import.meta.url), {signal});
  if (!response.ok) throw Error('Missing sunlight cache');
  let data = new Uint8Array(await response.arrayBuffer());
  if (data[0] === 31 && data[1] === 139)
    data = new Uint8Array(
      await new Response(
        new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip')),
      ).arrayBuffer(),
    );
  if (data.length !== 112 * 112 * 36 * 4) throw new Error('Bad sunlight cache');
  const texture = new T.Data3DTexture(data, 112, 112, 36);
  texture.format = T.RGBAFormat;
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.wrapR = T.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  Object.assign(volume.uniforms, {shadeGrid: {value: texture}, cut: {value: 0}, amount: {value: 0.4}});
  return data;
}
export function attachSky(volume) {
  const patch = (a, b) => {
    if (!volume.fragmentShader.includes(a)) throw Error('Missing cloud shader hook: ' + a);
    volume.fragmentShader = volume.fragmentShader.replace(a, b);
  };
  // Move an isosurface in a cached 3D field. Keep the optical density inside the cloud.
  patch(
    'uniform highp sampler3D tower, eddy;',
    'uniform highp sampler3D tower, eddy, shadeGrid; uniform float cut,amount;',
  );
  patch('if(end<=t || uCloudDensity<=0.){', 'if(amount<=0. || end<=t || uCloudDensity<=0.){');
  patch('c.x*870.-640.', 'c.x*1030.-720.-cut');
  patch('c.r*870.-640.', 'c.r*1030.-720.-cut');
  patch(
    'float direct=mix(c.b,c.a,dusk);',
    `
    float direct=dot(vec3(c.g,c.b,c.a),flightLight.xyz);
    vec4 occlusion=textureLod(shadeGrid,vec3(p.xz/span+.5,h),0.)*1030.-720.-cut;
    float shadow=dot(occlusion.rgb,flightLight.xyz);
    float sunOpen=1.-smoothstep(-52.,95.,shadow);
    float skyOpen=1.-smoothstep(-108.,120.,occlusion.r);
    float altered=smoothstep(8.,118.,abs(cut));
    float face=1.-smoothstep(-18.,143.,d);
    float bounce=mix(.046,.22,face);
    float incident=mix(bounce,.99,sunOpen)*(.67+.33*face);
    direct=mix(direct,incident,altered);`,
  );
  patch('float ambient=c.g;', 'float ambient=mix(c.g,.13+.38*skyOpen+.30*face,altered);');
  patch(
    'float skip=clamp((-raw-56.)*.9,localStep,520.);',
    'float skip=clamp((-raw-51.)*.85,localStep,460.);',
  );
}
// Share of the sky under cloud at which daylight shafts reach full strength.
// Without gaps to shine through, lit air is only haze over the whole sky,
// which the sky capture already holds. It turned blue noon skies grey.
const FULL_SHAFTS = 0.8;
// A December noon already counts as 0.13 dusk. Below this the sky is still blue.
const BLUE_SKY = 0.4;
export function shaftShare(cloud, dusk) {
  return T.MathUtils.lerp(T.MathUtils.smoothstep(cloud, 0, FULL_SHAFTS), 1, T.MathUtils.smoothstep(dusk, BLUE_SKY, 1));
}
export function sunlight(renderer, view, volume, mapCover, streets) {
  const {shadeGrid, cut, dusk, amount, flightLight} = volume.uniforms;
  const shift = view.sky.cloudUniforms.uCloudOffset;
  const sky = new T.WebGLRenderTarget(1, 1, {depthBuffer: false, type: T.HalfFloatType});
  const size = new T.Vector2();
  const cover = {
    uniforms: {shadeGrid, cut, flightLight, amount, shift},
    read: 'throughCloud(worldPosition)',
    glsl: `
 uniform highp sampler3D shadeGrid;
 uniform vec2 shift;
 uniform float cut, amount;
 uniform vec4 flightLight;
 float throughCloud(vec3 p){
   if(p.y>2824.||amount<=0.)return 1.;
   vec2 xz=p.xz-shift;
   if(p.y<520.)xz+=uVolumeSunDirection.xz*((520.-p.y)/max(.08,uVolumeSunDirection.y));
   vec4 rank=textureLod(shadeGrid,vec3(xz/8960.+.5,(p.y-520.)/2304.),0.);
   float path=dot(rank.rgb,flightLight.xyz)*1030.-720.-cut;
   return 1.-.98*smoothstep(-26.,52.,path);
 }`,
  };
  if (mapCover) cover.glsl = mapCover(cover.glsl);
  const pass = createVolumetricLight({
    renderer,
    cloudDepth: true,
    rig: streets?.rig,
    lightDensity: 0.037,
    lightSteps: 5,
    sun: cover,
    scale: 0.22,
    steps: 13,
    density: 0.00006,
    heightBase: 490,
    heightFalloff: 900,
    distance: 4700,
    ambient: 0.65,
    anisotropy: 0.51,
    temporal: 0.61,
  });
  const input = {cloudRange: volume.maxDistance};
  let reset = true;
  return {
    reset() {
      reset = true;
    },
    draw(scene, camera, tier, power, inside, enabled) {
      const active = enabled && power > 0 && inside <= 0.95 && camera.position.y <= 3900;
      renderer.getDrawingBufferSize(size);
      sky.setSize(Math.ceil(size.x * tier.sea), Math.ceil(size.y * tier.sea));
      input.volume = null;
      view.render({output: sky, airLit: true, layers: input});
      const local = streets?.hasAir && inside < 0.95;
      if (!active && !local) {
        reset = true;
        return input;
      }
      const s = pass.settings;
      s.scale = tier.air;
      s.steps = active ? tier.airSteps : 1;
      s.lightSteps = tier.air < 0.18 ? 3 : 5;
      s.distance = active ? 4700 : 85;
      s.lights = local ? 1 : 0;
      s.density =
        (active ? 0.000049 : 0) *
        shaftShare(amount.value, dusk.value) * (1 - inside) * (1 - T.MathUtils.smoothstep(camera.position.y, 3200, 3900));
      s.temporal = reset ? 0 : 0.62;
      reset = false;
      s.sun = (active ? power : 0) * T.MathUtils.lerp(4.7, 9, dusk.value);
      input.volume = pass.captureAir(scene, camera, view.environment, input);
      return input;
    },
    dispose() {
      sky.dispose();
      pass.dispose();
      volume.uniforms.townUplight?.value.dispose();
      shadeGrid.value.dispose();
    },
  };
}
