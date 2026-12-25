import {
  Color,
  HalfFloatType,
  MathUtils,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  RedFormat,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import {townField,nearbyGlowGLSL} from './city-glow.js';
import {createCloudFlight} from '../../../src/weather/three/cloud-flight.js';
import {updateFlightLight} from '../../demo-flyby/clock.js';
import {eastAt, northAt} from '../navigation.js';
import {BOTTOM} from '../storm/field.js';
import {flybyFrame, localCut} from './flyby-field.js';
import {convergence} from './near-flight.js';
import {cloudLightUniforms} from './cloud-light.js';
import {chartPoint, chartVector} from './formations.js';

// Native Flyby reads hardware perspective depth. Convert the Earth occluder's
// log radial km on the GPU. A 1 km projection near plane preserves precision
// in R16F. Values below zero are valid here, including cockpit flight.
const projection = `
varying vec2 vUv;
uniform sampler2D radial;
uniform vec2 lens;
void main(){
 float km=exp2(dot(texture2D(radial,vUv).rg,vec2(256.,1.))*(8./257.))-1.;
 float z=km/length(vec3((vUv*2.-1.)*lens,1.));
 // Values beyond the projection far plane would invert the view ray.
 gl_FragColor=vec4(min(1.,(1.-1./max(z,.0001))*24./23.));
}`;
// The globe already uses all 16 fragment samplers on some tablets.
// Pack the two low-resolution layers side by side, preserving both alphas.
const pack = `
${nearbyGlowGLSL}
uniform highp sampler2D localLayer,farLayer,localHit,farRange;
uniform float hitKm,pulse;
uniform bool clipWeather;
uniform vec3 sunScreen,glareTint;
uniform vec2 lens;
// Flyby gathers these rays in its post pass (sun-ray-shader.js). Earth draws
// straight to the screen, so gather them here from the two cloud layers.
float glareRays(vec2 uv,ivec2 size){
 const int STEPS=16;
 vec2 stride=(sunScreen.xy-uv)*(.85/float(STEPS));
 uv+=stride*fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
 float light=0.,weight=1.,total=0.;
 for(int i=0;i<STEPS;i++){
   uv+=stride;
   if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))break;
   ivec2 tap=min(ivec2(uv*vec2(size)),size-1);
   vec4 back=texelFetch(farLayer,tap,0);
   float open=texelFetch(localLayer,tap,0).a*(1.-back.g);
   // Terrain hides the glare. Its code stays below the horizon limit.
   if(clipWeather)open*=smoothstep(.62,.7,back.a);
   vec2 off=(uv-sunScreen.xy)*2.*lens;
   light+=weight*open*exp(-14.*dot(off,off));
   total+=weight;
   weight*=.94;
 }
 return light/max(1.,total);
}
void main(){
 ivec2 at=ivec2(gl_FragCoord.xy);
 int width=textureSize(farLayer,0).x;
 if(at.x<width)gl_FragColor=texelFetch(farLayer,at,0);
 else if(at.x>=2*width){
   ivec2 q=at-ivec2(2*width,0);
   gl_FragColor=vec4(texelFetch(localHit,q,0).r*hitKm,texelFetch(farRange,q,0).r,0.,1.);
 }
 else {
   // Suppress isolated bright/dark samples from under-resolved edges.
   // Preserve the original interior light and never mix across a ridge.
   ivec2 q=at-ivec2(width,0),hi=textureSize(localLayer,0)-1;
   vec4 centre=texelFetch(localLayer,q,0);
   vec4 sum=4.*centre;
   float z=texelFetch(farLayer,q,0).a, total=4.;
   for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
     if(x==0&&y==0)continue;
     ivec2 tap=clamp(q+ivec2(x,y),ivec2(0),hi);
     if(clipWeather&&abs(texelFetch(farLayer,tap,0).a-z)>.018)continue;
     float weight=float(2-abs(x))*float(2-abs(y));
     sum+=weight*texelFetch(localLayer,tap,0);
     total+=weight;
   }
   vec4 filtered=sum/total;
   float edge=smoothstep(.008,.11,abs(centre.a-filtered.a));
   gl_FragColor=mix(centre,filtered,.08+.87*edge);
   if(pulse>0.){
     float cover=1.-gl_FragColor.a*(1.-texelFetch(farLayer,q,0).g);
     gl_FragColor.rgb+=vec3(.18,.24,.37)*pulse*cover;
   }
   if(nightGlow>0. && cityGlow>0.){
     vec2 st=((vec2(q)+.5)/vec2(hi+1)*2.-1.)*lens;
     vec3 ray=normalize(forwardGlow+st.x*rightGlow+st.y*topGlow);
     vec4 far=texelFetch(farLayer,q,0);
     vec3 lower=bankGlow(ray,texelFetch(localHit,q,0).r*hitKm,1.-gl_FragColor.a);
     vec3 upper=bankGlow(ray,texelFetch(farRange,q,0).r,far.g);
     gl_FragColor.rgb+=lower+gl_FragColor.a*upper;
   }
   if(sunScreen.z>0.)gl_FragColor.rgb+=glareTint*glareRays((vec2(q)+.5)/vec2(hi+1),hi+1);
 }
}`;
const look = {
  sunAbove: 1,
  insideVisibility: 105,
  insideExtinction: -Math.log(0.02) / 105,
  insideSunlight: 0.21,
  smoothing: convergence.history,
};
const DAY_GLARE = new Color(1, 0.93, 0.8),
  DUSK_GLARE = new Color(1, 0.66, 0.38),
  GLARE = 0.4;
const uniform = (value) => ({value});
const target = () => new WebGLRenderTarget(1, 1, {depthBuffer: false, type: HalfFloatType});

export function flybyBridge(u, shore, vertexShader) {
  const frame = flybyFrame(),
    sun = new Vector3(),
    native = shore.flyby;
  const common = {
    fly17: uniform(false),
    axis17: uniform(frame.east),
    south17: uniform(frame.south),
    eye17: uniform(frame.centre),
    uCloudBottom: uniform(BOTTOM),
    uCloudThickness: uniform(2304),
    uCloudDetail: uniform(0.319),
    uCloudOffset: uniform(frame.wind),
    uCloudMapScale: uniform(30000),
    tCloudWeather: native?.map ?? uniform(null),
    elapsed: uniform(0),
    cut: uniform(-5.41),
    amount: uniform(0.4),
    flightLight: uniform(new Vector4()),
    regimeNear: uniform(new Vector4()),
    chart17: uniform(new Vector2()),
    chartEast17: uniform(new Vector2()),
    chartSouth17: uniform(new Vector2()),
  };
  Object.assign(u, common);
  const camera = new PerspectiveCamera(50, 1, 1000, 24000);
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    moved = new Vector2();
  const volume = {
    fragmentShader: native?.shader,
    maxDistance: shore.volume.maxDistance,
    budget: {tier: {steps: 34, share: 0.34}},
    revision: 0,
    size: new Vector2(),
    horizon: uniform(new Color()),
    uniforms: {
      ...native?.uniforms,
      ...common,
      ...cloudLightUniforms(u),
      weatherCube: u.weatherCube,
      formation: u.formation,
      formationFrame: u.formationFrame,
      annualShapes: u.annualShapes,
      meteo: u.meteo,
      livingCells: u.livingCells,
      dusk: uniform(0),
      flash: uniform(0),
      front: uniform(new Vector4()),
      zoneSteps: uniform(0),
      zoneSigma: uniform(0),
    },
  };
  const viewport = new Vector2();
  let resources;
  function allocate(renderer) {
    // Only the local pass sees this adapter. Never patch the shared renderer
    // or Flyby's material source.
    const stable = {
      // The coastal transition draws Earth into a smaller offscreen buffer.
      getDrawingBufferSize: (size) => size.copy(viewport),
      setRenderTarget: (target) => renderer.setRenderTarget(target),
      render: (scene, camera) => renderer.render(scene, camera),
    };
    const local = createCloudFlight({
      cumulus: volume,
      sunDirection: sun,
      cloudUniforms: {...common, uCloudDensity: uniform(0.016)},
      lightUniforms: {uCloudBrightness: uniform(5), uCloudAmbient: uniform(1)},
      skyUniforms: {},
    });
    const depth = target(),
      atlas = target(),
      scene = new Scene(),
      screen = new OrthographicCamera();
    depth.texture.format = RedFormat;
    const material = (fragmentShader, uniforms) =>
      new ShaderMaterial({vertexShader, fragmentShader, uniforms, depthWrite: false, depthTest: false});
    const convert = material(projection, {radial: uniform(null), lens: u.lens});
    const towns=townField();
    const join = material(pack, {
      pulse:u.pulse,cityGlow:u.cityGlow,nightMap:u.nightMap,upGlow:u.vertical,heightGlow:u.heightKm,
      rightGlow:u.right,topGlow:u.topDir,forwardGlow:u.forward,
      eastGlow:common.axis17,southGlow:common.south17,
      nightGlow:uniform(0),townLights:uniform(towns.texture),mappedGlow:uniform(false),townDelta:uniform(new Vector2()),
      clipWeather: u.clipWeather,
      localLayer: uniform(null),
      localHit: uniform(null),
      farRange: uniform(null),
      hitKm: uniform(volume.maxDistance / 1000),
      sunScreen: uniform(new Vector3()),
      glareTint: uniform(new Color()),
      lens: u.lens,
      farLayer: uniform(null),
    });
    const mesh = new Mesh(new PlaneGeometry(2, 2), join);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return {stable, local, depth, atlas, convert, join, mesh, scene, screen,towns};
  }
  function project(v, out) {
    return out.set(frame.east.dot(v), u.vertical.value.dot(v), frame.south.dot(v));
  }
  // The fog follows the same frame and light, with or without clouds.
  function follow(s, time, wind) {
    if (frame.move(s.up, time, wind, s.cloudReplay, s.marine57)) volume.revision++;
    project(u.sun.value, sun);
    updateFlightLight({sunDir: sun}, volume);
  }
  return {
    frame,
    volume,
    sun,
    prepare(s, enabled, share) {
      const time = u.clockSeconds.value;
      const wind = shore.atlas.vector(s.up, 1);
      follow(s, time, wind);
      if (s.atlanticView) frame.wind.set(u.siteFlow.value.x, -u.siteFlow.value.y);
      // A tracked solar column needs the same density uniforms from orbit.
      // Only the local draw pass needs the full Flyby render targets.
      if (!enabled && !u.followColumn?.value) {
        if (common.fly17.value) volume.revision++;
        common.fly17.value = false;
        return;
      }
      if (common.fly17.value !== enabled) volume.revision++;
      common.fly17.value = enabled;
      volume.budget.tier.share = share;
      volume.budget.tier.steps = shore.volume.budget.tier.steps;
      // variation.js places the distant columns with the same product.
      const flow = u.siteFlow?.value;
      const speed = s.atlanticView && flow.z ? [flow.x / flow.z, flow.y / flow.z] : wind;
      a.copy(eastAt(s.up)).multiplyScalar(speed[0]).addScaledVector(northAt(s.up), speed[1]);
      chartPoint(s.up, common.chart17.value).addScaledVector(chartVector(s.up, a, moved), -time * 0.001);
      chartVector(s.up, frame.east, common.chartEast17.value);
      chartVector(s.up, frame.south, common.chartSouth17.value);
      if (u.meteo?.value) common.regimeNear.value.fromArray(shore.atlas.regime(s.up));
      const cover = u.homeCover.value;
      const amount = s.year ? s.year.cover[0] : s.flybyPass
        ? 0.4
        : !s.formationCover && s.sky?.amount != null
          ? s.sky.amount
          : cover >= 0
            ? MathUtils.clamp((cover - 0.05) * 0.8, 0, 0.98)
            : s.trace57
              ? shore.atlas.tracedLow(s.up, wind)
              : shore.atlas.coverage(s.up)[0];
      if (Math.abs(amount - common.amount.value) > 0.015) volume.revision++;
      common.amount.value = amount;
      common.cut.value = localCut(amount);
      common.elapsed.value = time;
      common.uCloudBottom.value = BOTTOM + 1000 * u.cloudLift.value;
      if (s.year) volume.uniforms.front.value.set(s.year.gloom,0,0,0);
      else if (s.sky) volume.uniforms.front.value.copy(s.sky.front);
      // Above the hybrid limit only the solar pass needs these uniforms.
      if (!enabled) return;
      const lens = u.lens.value;
      camera.fov = MathUtils.radToDeg(2 * Math.atan(lens.y));
      camera.aspect = lens.x / lens.y;
      camera.updateProjectionMatrix();
      camera.matrixWorld.makeBasis(
        project(u.right.value, a),
        project(u.topDir.value, b),
        project(u.forward.value, c).negate(),
      );
      camera.matrixWorld.setPosition(frame.centre.x, s.km * 1000, frame.centre.y);
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    },
    draw(renderer, radial, far, valid, s, range,dt) {
      if (!valid) volume.revision++;
      const {stable, local, depth, atlas, convert, join, mesh, scene, screen} = (resources ??=
        allocate(renderer));
      const {width: w, height: h} = far;
      depth.setSize(radial ? w : 1, radial ? h : 1);
      renderer.setRenderTarget(depth);
      if (radial) {
        convert.uniforms.radial.value = radial;
        mesh.material = convert;
        renderer.render(scene, screen);
      } else {
        const old = renderer.getClearColor(new Color()),
          alpha = renderer.getClearAlpha();
        renderer.setClearColor(0xffffff, 1);
        renderer.clear();
        renderer.setClearColor(old, alpha);
      }
      viewport.set(w / volume.budget.tier.share, h / volume.budget.tier.share);
      local.draw(stable, camera, depth.texture, look);
      if (local.size.x !== w || local.size.y !== h) throw Error('Flyby and distance buffers disagree');
      atlas.setSize(w * 3, h);
      join.uniforms.farLayer.value = far.texture;
      join.uniforms.localLayer.value = local.texture;
      join.uniforms.localHit.value = local.hit;
      join.uniforms.farRange.value = range;
      const toward = u.sun.value.dot(u.forward.value),
        facing = MathUtils.smoothstep(toward, 0.15, 0.5);
      if (toward > 0)
        join.uniforms.sunScreen.value.set(
          0.5 + (0.5 * u.sun.value.dot(u.right.value)) / (toward * u.lens.value.x),
          0.5 + (0.5 * u.sun.value.dot(u.topDir.value)) / (toward * u.lens.value.y),
          u.shaftsOn?.value && !s?.postRays ? facing : 0,
        );
      else join.uniforms.sunScreen.value.z = 0;
      const day = MathUtils.smoothstep(u.sun.value.dot(u.vertical.value), 0, 0.1);
      join.uniforms.glareTint.value.copy(DAY_GLARE).lerp(DUSK_GLARE, volume.uniforms.dusk.value);
      join.uniforms.glareTint.value.multiplyScalar(s?.postRays ? 0 : GLARE * day * facing);
      const night=s ? 1-MathUtils.smoothstep(u.sun.value.dot(u.vertical.value),-.14,.035) : 0;
      join.uniforms.nightGlow.value=night;
      if(night>0 && u.cityGlow.value>0){
        join.uniforms.mappedGlow.value=resources.towns.update(s,frame,dt);
        join.uniforms.townDelta.value.subVectors(frame.centre,resources.towns.centre);
      } else resources.towns.pause();
      mesh.material = join;
      renderer.setRenderTarget(atlas);
      renderer.render(scene, screen);
      return atlas.texture;
    },
    dispose() {
      if (!resources) return;
      const {local, depth, atlas, convert, join, mesh} = resources;
      resources.towns.dispose();
      local.dispose();
      depth.dispose();
      atlas.dispose();
      convert.dispose();
      join.dispose();
      mesh.geometry.dispose();
      resources = null;
    },
  };
}
