import * as T from 'three';
import {ORIGINAL, TONE_MAPS} from './looks.js';
import {createLensFlare} from './lens-flare.js';
import {gradeShader} from '../../src/camera/grade-shader.js';
import {sunRayShader} from '../../src/weather/three/sun-ray-shader.js';
import {FXAAShader} from 'three/addons/shaders/FXAAShader.js';
const shaftShader = sunRayShader({steps: 19, falloff: 0.94, sample: 'skyAt(uv)'});
const SOFT_STEP = 0.0045; // of the picture's height: between two samples of the soft glow's blur
// Share the kit's output transform and radial sun gather, with a small buffer
// for both the bright pass and the rays. Keep the aircraft in native MSAA.
export function createFlightPost(renderer, filter = null) {
  const target = new T.WebGLRenderTarget(1, 1, {depthBuffer: false, type: T.HalfFloatType});
  // For softGlow: the glow on its way through the blur.
  const spare = new T.WebGLRenderTarget(1, 1, {depthBuffer: false, type: T.HalfFloatType});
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
    lens: {value: new T.Vector2()},
    sunScreen: {value: new T.Vector3()},
    texel: {value: new T.Vector2()},
    uBloom: {value: 0},
    uNight: {value: 0},
    uThreshold: {value: ORIGINAL.threshold},
    uRadius: {value: ORIGINAL.radius},
    uNightGlow: {value: ORIGINAL.nightGlow},
    uSoft: {value: 0},
    glowStep: {value: new T.Vector2()},
    tGlow: {value: target.texture},
    uExposure: {value: 1},
    uEncode: {value: false},
    uContrast: {value: 1},
    uMode: {value: 3},
    uSaturation: {value: 1},
    uVignette: {value: 0},
  };
  // Drawn with the quad's last pass only, over the finished picture.
  const flare = createLensFlare(u);
  quad.add(flare.mesh);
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
  // The clouds and the lit air are drawn small. Stretched as they are, the haze behind a pole spreads over the pole and
  // the clear air in front of it spreads around it. As in the kit's own passes (cloudLayerAt in cloud-flight.js), only the
  // small pixels that saw this pixel's distance count. A pole thinner than a small pixel may have none: it then takes the
  // share of the haze that lies in front of it. Far things are read straight: ridges and the sea's horizon would jitter.
  // A pixel on an outline is part object, part background, but has a single depth. Its colour tells the two shares, so
  // that it takes as much of each one's haze, not all or none of it.
  const layerSample = /* glsl */ `
 uniform highp sampler2D sceneDepth;
 uniform vec2 lens;
 const float LAYER_EDGE=30.;            // how fast a small pixel that saw another distance loses its say (per relative difference)
 const float LAYER_FLOOR=.0001;         // what every one keeps, so the four never all drop out
 const vec2 LAYER_NEAR=vec2(250.,900.); // m: up to where outlines are kept apart, and from where nothing is
 const float OUTLINE=1.1;               // how many times further the background is than the object, at least
 const float OUTLINE_CONTRAST=.0004;    // squared colour difference under which an outline does not show
 vec2 outlineNear,outlineFar;
 float farShare=-1.;                    // the background's share of this pixel; below 0 away from outlines
 float metresAt(vec2 uv){return 1./(lens.x*(textureLod(sceneDepth,uv,0.).r*2.-1.)+lens.y);}
 float keptApart(float metres){return 1.-smoothstep(LAYER_NEAR.x,LAYER_NEAR.y,metres);}
 void findOutline(vec2 uv){
   vec2 pixel=1./vec2(textureSize(sceneDepth,0));
   float low=1e9,high=0.;
   for(int k=0;k<4;k++){
     vec2 beside=uv+pixel*(k<2?vec2(float(k*2-1),0.):vec2(0.,float(k*2-5)));
     float metres=metresAt(beside);
     if(metres<low){low=metres;outlineNear=beside;}
     if(metres>high){high=metres;outlineFar=beside;}
   }
   if(high<low*OUTLINE||low>LAYER_NEAR.y)return;
   vec3 object=textureLod(tDiffuse,outlineNear,0.).rgb,gap=textureLod(tDiffuse,outlineFar,0.).rgb-object;
   float contrast=dot(gap,gap);
   if(contrast>OUTLINE_CONTRAST)farShare=clamp(dot(textureLod(tDiffuse,uv,0.).rgb-object,gap)/contrast,0.,1.);
 }
 vec4 layerAt(sampler2D layer,vec2 uv){
   vec2 size=vec2(textureSize(layer,0)),at=uv*size-.5,cell=floor(at),f=at-cell;
   float here=metresAt(uv),total=0.;
   vec4 sum=vec4(0.);
   for(int k=0;k<4;k++){
     vec2 corner=vec2(k&1,k>>1),centre=(clamp(cell+corner,vec2(0.),size-1.)+.5)/size;
     float seen=metresAt(centre),apart=keptApart(min(here,seen));
     vec2 share=mix(1.-f,f,corner);
     float weight=share.x*share.y*exp(-LAYER_EDGE*apart*abs(seen-here)/here)+LAYER_FLOOR;
     sum+=mix(vec4(0.,0.,0.,1.),textureLod(layer,centre,0.),mix(1.,min(1.,here/seen),apart))*weight;
     total+=weight;
   }
   return sum/total;
 }
 vec4 hazeAt(sampler2D layer,vec2 uv){
   return farShare<0.?layerAt(layer,uv):mix(layerAt(layer,outlineNear),layerAt(layer,outlineFar),farShare);
 }`;
  const sky = (smooth = false) => `
 uniform sampler2D tClouds,tDiffuse;
 uniform bool hasClouds;
 ${smooth ? sceneSample + layerSample : ''}
 vec3 skyAt(vec2 uv){
   vec3 col=${smooth ? 'sampleScene(uv)' : 'texture2D(tDiffuse,uv).rgb'};
   if(hasClouds){vec4 cloud=${smooth ? 'hazeAt(tClouds,uv)' : 'texture2D(tClouds,uv)'};col=col*cloud.a+cloud.rgb;}
   return col;
 }`;
  const gather = shader(
    sky() +
      `
 varying vec2 vUv;
 uniform highp sampler2D sceneDepth;
 uniform vec3 sunScreen;
 uniform vec2 texel;
 uniform float uBloom,uNight,uThreshold,uSoft;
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
     // Cover the whole low-resolution pixel at night, including on Eco, and for softGlow: a thin line that falls between
     // the samples would come and go in squares.
     float whole=max(uNight,uSoft);
     vec2 d=mix(texel,glowStep/3.,whole);
     vec2 other=vec2(d.x,-d.y);
     glow=highlight(vUv+d)+highlight(vUv-d)+highlight(vUv+other)+highlight(vUv-other);
     if(whole>0.){
       vec2 x=vec2(d.x,0.),y=vec2(0.,d.y);
       glow+=whole*(highlight(vUv)+highlight(vUv+x)+highlight(vUv-x)+highlight(vUv+y)+highlight(vUv-y));
     }
     glow*=uBloom/(4.+5.*whole);
   }
   if(sunScreen.z>0.)glow.rgb+=sunRays()*sunScreen.z;
   gl_FragColor=glow;
 }`,
  );
  const output = shader(
    sky(true) + (filter?.glsl ?? '') +
      `uniform sampler2D tGlow,tAir;uniform vec2 texel;uniform bool hasAir;uniform float uNight,uRadius,uNightGlow,uSoft;
 vec3 background(vec2 p){
   if(hasClouds||hasAir)findOutline(p);
   vec3 col=skyAt(p);
   ${filter ? 'col=sceneFilter(col,p);' : ''}
   if(hasAir){vec4 air=hazeAt(tAir,p);col=col*air.a+air.rgb;}
   return col;
 }
 vec3 diffuseBloom(vec2 p){
   vec2 delta=texel*4.*uRadius;
   vec4 center=texture2D(tGlow,p);
   vec4 pair=texture2D(tGlow,p+delta)+texture2D(tGlow,p-delta);
   vec3 c=mix((center.rgb+pair.rgb)/3.,center.rgb,uSoft);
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
  // One way of a round blur over the small glow buffer: nine samples of a bell curve.
  const soften = new T.ShaderMaterial({
    toneMapped: false,
    depthTest: false,
    depthWrite: false,
    uniforms: {tGlow: {value: null}, way: {value: new T.Vector2()}},
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `
 varying vec2 vUv;
 uniform sampler2D tGlow;
 uniform vec2 way;
 void main(){
   vec4 sum=.2042*texture2D(tGlow,vUv);
   ${[0.1802, 0.1238, 0.0663, 0.0276].map((weight, i) => `sum+=${weight}*(texture2D(tGlow,vUv+way*${i + 1}.)+texture2D(tGlow,vUv-way*${i + 1}.));`).join('')}
   gl_FragColor=sum;
 }`,
  });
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
    // A round, smooth glow in place of the quick one, for small bright lines: {strength, threshold, spread}, each a factor on
    // the look's own. Two small passes more.
    softGlow: null,
    dispose() {
      flare.dispose();
      flat.dispose();
      edges.dispose();
      target.dispose();
      spare.dispose();
      soften.dispose();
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
      // What turns a depth into metres from the eye.
      u.lens.value.set(eye.projectionMatrixInverse.elements[11], eye.projectionMatrixInverse.elements[15]);
      const facing = eye.getWorldDirection(forward).dot(sun);
      point.copy(sun).multiplyScalar(9000).add(eye.position).project(eye);
      const fade = 1 - T.MathUtils.smoothstep(Math.max(Math.abs(point.x), Math.abs(point.y)), 0.92, 1.32);
      const look = this.compare ? ORIGINAL : settings;
      u.sunScreen.value.set(
        point.x * 0.5 + 0.5,
        point.y * 0.5 + 0.5,
        look.shafts && facing > 0.1 ? 1.06 * look.rayGain * sunlight * fade * (1 - inside) : 0,
      );
      const soft = this.compare ? null : this.softGlow;
      u.uSoft.value = soft ? 1 : 0;
      u.uBloom.value = look.bloom * (soft?.strength ?? 1);
      u.uThreshold.value = look.threshold * (soft?.threshold ?? 1);
      u.uRadius.value = look.radius;
      u.uNightGlow.value = look.nightGlow;
      u.uMode.value = look.film ? TONE_MAPS[look.toneMap] : TONE_MAPS.ACES;
      u.uNight.value = look.bloom > 0 ? darkAdaptation : 0;
      u.glowStep.value.set(1 / target.width, 1 / target.height);
      u.uContrast.value = look.film ? look.contrast : 1;
      u.uSaturation.value = look.film ? look.saturation : 1;
      u.uVignette.value = look.film ? look.vignette : 0;
      u.uExposure.value = renderer.toneMappingExposure * (look.film ? look.exposure : 1);
      flare.mesh.visible = false;
      quad.material = gather;
      renderer.setRenderTarget(target);
      renderer.render(quad, camera);
      if (soft && u.uBloom.value > 0) {
        spare.setSize(target.width, target.height);
        quad.material = soften;
        // The same width on screen whatever the size of the buffer.
        const reach = SOFT_STEP * size.y * look.radius * soft.spread;
        for (const [from, to, x, y] of [[target, spare, reach / size.x, 0], [spare, target, 0, reach / size.y]]) {
          soften.uniforms.tGlow.value = from.texture;
          soften.uniforms.way.value.set(x, y);
          renderer.setRenderTarget(to);
          renderer.render(quad, camera);
        }
      }
      quad.material = output;
      if (smooth) {
        flat.setSize(size.x, size.y);
        renderer.setRenderTarget(flat);
        renderer.render(quad, camera);
        edges.uniforms.resolution.value.set(1 / size.x, 1 / size.y);
        quad.material = edges;
      }
      // Without the scene's depth nothing says whether the sun is hidden.
      const sees = !this.compare && input.depth && facing > 0.1;
      flare.aim(point.x, point.y, sun.y, sees ? settings.flare * sunlight * fade * (1 - inside) : 0, size.x / size.y);
      renderer.setRenderTarget(null);
      renderer.render(quad, camera);
    },
  };
}
