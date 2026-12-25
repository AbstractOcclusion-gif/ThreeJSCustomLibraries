import {localLimit, localShare, localWeight} from './flyby-field.js';
import {flybyBridge} from './flyby-bridge.js';
import {convergence, detailShare, nearShare, nearSteps, coreSettings} from './near-flight.js';
import {clearRay23, flightTarget, flightHistory, metadata23, reproject23} from './resolve-flight.js';
import {detail22, march22, steps22} from './volume.js';
import {metadata22, project22, depthHistory} from './depth-history.js';
import {densityGLSL} from './mass.js';
import {cellShader, planetaryCell} from '../storm/cloud-shader.js';
import {sunColumns, shaftGLSL, useShafts, lightSteps} from './sun-columns.js';
import {occlusionPass} from './occlusion.js';
import {rangeGLSL, resolveGLSL} from './range.js';
import {profileGLSL, bands, ORBIT_HANDOFF_KM} from './profile.js';
import {weatherVariation} from './variation.js';
import {STORM_CUT} from '../storm/field.js';
import {
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import {weatherGLSL} from '../flight/weather-field.js';
import {RADIUS} from '../navigation.js';
import {cubeSampling} from './sampling.js';
import {localSunGLSL} from './formations.js';
import {cloudLightGLSL} from './cloud-light.js';

// Legacy extinction along the viewing ray, in km (inherited E57.6 tuning).
const RAY_FADE_END_KM = 205;

// R is integrated radiance, G extinction, B the sunlit share of the air and A the
// transition weight. The upper decks remain in the full-size planet pass.
const fragmentShader = `
varying vec2 vUv;
uniform float homeCover;
uniform vec3 oldForward,oldRight,oldTop,eyeDelta;
uniform vec2 oldLens;
uniform float windDelta;
${rangeGLSL}
${resolveGLSL}
uniform highp sampler2D surfaceDepth;
uniform highp sampler3D tower,eddy;
uniform highp sampler2DArray weatherCube;
uniform vec3 vertical,forward,topDir,right,sun,site,siteEast,siteNorth;
uniform vec2 lens,drift;
uniform vec4 weatherTime,nearCover;
uniform float heightKm,stormOn,historyWeight,sequence;
uniform sampler2D history;
uniform int marchCount;
const float radius=${RADIUS}.;
${cubeSampling}
${weatherGLSL}
${profileGLSL}
${weatherVariation}
${densityGLSL}
${detail22}
${metadata22}
${metadata23}
uniform bool useGrid22,fly17;
${localSunGLSL}
${cloudLightGLSL}
${shaftGLSL}
${cellShader}
float hash(vec2 p){
 vec3 v=fract(p.xyx*vec3(.1031,.1030,.0973));
 v+=dot(v,v.yzx+33.33);
 return fract((v.x+v.y)*v.z);
}
${clearRay23}
// Entry and exit of the shell between the two altitudes.
vec2 shellChord(vec2 caps,float r,float b){
 vec2 delta=(heightKm-caps)*(r+radius+caps);
 vec2 roots=sqrt(max(b*b-delta,vec2(0.)));
 if(b*b<delta.y || (heightKm>caps.y&&b>0.))return vec2(1.,0.);
 float start=heightKm>caps.y?delta.y/(-b+roots.y):0.;
 float end=heightKm>caps.x&&b<0.&&b*b>delta.x?delta.x/(-b+roots.x):-b+roots.y;
 if(heightKm<caps.x)start=-b+roots.x;
 return vec2(start,end);
}
float roofAt(vec3 n){
 readRegime(normalize(n));
 return formationTop(1.04*layerShare(regime));
}
void main(){
 gl_FragColor=vec4(0.);
 #ifdef DISTANCE22
 meta22=vec4(0.);
 #elif defined(NEAR23)
 meta23=vec4(0.);
 #endif
 vec3 ray=normalize(forward+right*(2.*vUv.x-1.)*lens.x+topDir*(2.*vUv.y-1.)*lens.y);
 float r=radius+heightKm;
 float mu=dot(vertical,ray);
 float b=r*mu;
 float c=heightKm*(2.*radius+heightKm);
 float disc=b*b-c;
 float ground=(disc>0.&&b<0.)?c/(-b+sqrt(disc)):1.e5;

 if(clipWeather){
   vec2 packedRange=texture2D(surfaceDepth,vUv).rg;
   float sceneKm=exp2(dot(packedRange,vec2(256.,1.))*(8./257.))-1.;
   // The coarse ocean mesh can lie behind the analytic sphere.
   // Match the exact surface that will perform the final depth test.
   ground=fly17&&sceneKm<254.9?sceneKm:min(ground,sceneKm);
   gl_FragColor.a=surfaceCode(ground,heightKm);
 }
 // Air below, beside and between the clouds is lit as well. Integrate it
 // before the rays that miss the shell return.
 if(shaftsOn){
   gl_FragColor.b=integrateSun(ray,ground,fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))+sequence*.618034));
   clearRay(ray);
 }
 ${planetaryCell}
 float pole=vertical.z<0.?-1.:1.;
 vec2 caps=stormOn>.5?stormBand:lowBand;
 float base=caps.x,ceiling=caps.y;
 float thickness=ceiling-base;
 if((meteo||formation!=vec4(0.))&&stormOn<.5)ceiling=caps.y=min(caps.y,formationRoof());
 vec2 chord=shellChord(caps,r,b);
 if(meteo&&stormOn<.5&&chord.x<chord.y){
   // Most archived decks are thin. Do not spend samples on the clear air above.
   vec3 eye=vertical*r;
   float far=min(min(chord.y,ground),chord.x+210.);
   ceiling=caps.y=min(ceiling,max(roofAt(eye+ray*chord.x),max(roofAt(eye+ray*mix(chord.x,far,.5)),roofAt(eye+ray*far))));
   chord=shellChord(caps,r,b);
 }
 float start=chord.x,end=chord.y;
 if(start>end)return;
 // At grazing angles a full shell chord is hundreds of km. Reserve the
 // fine samples for the first visible cells and limit their reach in haze.
 float closeRange=1.-smoothstep(6.5,17.,heightKm);
 float reach22=mix(38.,210.,smoothstep(3.,48.,start));
 float fadeExit22=step(start+reach22,min(end,ground));
 end=min(min(end,ground),start+(unified22?reach22:mix(230.,26.,closeRange)));
 // Flyby already fades its extinction over 8.4–11.9 km along the ray.
 if(start>=end)return;
 // Keep the shaft integral even when the entire shell is local.
 if(fly17)start=min(end,max(start,8.4*${localWeight}));
 float mid=mix(start,end,mix(.56,.23,closeRange));
 float fade=1.-smoothstep(55.,${RAY_FADE_END_KM}.,mid);
 // Fade through the shared orbital columns across the chart change.
 fade*=smoothstep(0.,.004,abs(vertical.z));
 if(unified22){
   mid=mix(start,end,.36);
   float refHeight=min(heightKm,1.7);
   float delta22=(heightKm-refHeight)*(2.*radius+heightKm+refHeight);
   float rayKm=b<0.&&b*b>delta22?delta22/(-b+sqrt(b*b-delta22)):mid;
   fade=1.-smoothstep(44.,200.,rayKm);
 }
 if(fade<=0.)return;
 vec3 n=normalize(vertical*r+ray*mid);
 vec3 chart=cubeUV(n);
 vec2 speed=mix(flowAt(chart,weatherTime.x,0.),flowAt(chart,weatherTime.y,0.),weatherTime.z).xy*.5;
 float cover=blendCloud(n,speed).x;
 float range=length(n-site)*radius;
 float coastal=1.-smoothstep(18.,52.,range);
 cover=mix(cover,nearCover.x,coastal);
 if(homeCover>=0.)cover=homeCover;
 if(stormOn>.5){
   fade*=1.-smoothstep(6.,17.4,range);
   cover=.76;
 }
 if(!clipWeather&&(homeCover<0.||heightKm>=lowBand.y))gl_FragColor.a=fade;
 if((!unified22&&cover<.015)||fade<.001)return;
 vec2 offset=windAt(n,speed,pole)*clockSeconds*.001;
 // The storm is already aligned with the local Flyby field.
 bool matchBay=stormOn>.5;
 float threshold=matchBay?${(720 + STORM_CUT) / 1030}:mix(1.05,.51,cover);
 float span=matchBay?8.96:cellSpan;
 float solar=dot(n,sun);
 vec2 ls=windAt(n,vec2(dot(sun,normalize(vec3(-n.y,n.x,.00001))),dot(sun,cross(n,normalize(vec3(-n.y,n.x,.00001))))),pole);
 if(!matchBay)ls=cellRotation*ls;
 else ls=vec2(dot(sun,siteEast),-dot(sun,siteNorth));
 vec3 toLight=vec3(ls/span,solar/thickness);
 float sunlight=gl_FragColor.b;
 float stride=(end-start)/float(marchCount);
 float curve=closeRange*.93;
 bool valleyDepth=clipWeather||(homeCover>=0.&&heightKm<lowBand.y&&!matchBay);
 float jitter=fract(hash(floor(gl_FragCoord.xy))+sequence*.618034);
 float spread=mix(.89,.46,smoothstep(.12,.50,abs(mu)));
 // Stable, low-amplitude interleaved noise for clipped flight rays.
 // The motion of the eye and wind already varies the sampled density.
 if(clipWeather||unified22)jitter=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
 if(valleyDepth)spread*=.18;
 float trans=1.,light=0.,depth=0.;
 vec3 tangent=ray-mu*vertical;
 float toward=max(0.,dot(ray,sun));
 float scatter=.86+.25*pow(toward,6.);
 float rim=shaftsOn?.92*pow(toward,18.):0.;
 if(unified22){
 ${march22}
 }else{
 for(int i=0;i<42;i++){
  if(i>=marchCount||trans<.025)break;
  float u=fract(jitter+.75487767*float(i));
  float f=(float(i)+.5+spread*(u-.5))/float(marchCount);
  float t=mix(start,end,mix(f,f*f,curve));
  float ds=stride*mix(1.,2.*f,curve);
  if(clipWeather){
    // Integrate partial steps at the end of a column. Never move a
    // foreground sample behind the surface during the jitter phase.
    float left=float(i)/float(marchCount);
    float rightEdge=float(i+1)/float(marchCount);
    float a=mix(start,end,mix(left,left*left,curve));
    float b=mix(start,end,mix(rightEdge,rightEdge*rightEdge,curve));
    ds=max(0.,min(ground,b)-a);
    if(ds<=0.)break;
    t=a+ds*(.5+spread*(u-.5));
  }
  // Stable radial height close to the camera. Include planetary curvature.
  float alt=heightKm+t*mu+dot(tangent,tangent)*t*t/(2.*radius);
  float h=(alt-base)/thickness;
  if(h<0.||h>1.)continue;
  vec3 unit=normalize(vertical*r+t*ray);
  vec2 st;
  float cut=threshold;
  if(matchBay){
    vec2 gp=vec2(dot(unit-site,siteEast)*6387900.,-dot(unit-site,siteNorth)*6364200.)-drift;
    st=weatherPoint(gp)/8960.;
  }else{
    vec4 patchData=regionalCells(plane(unit,pole)-offset);
    st=patchData.xy;
    cut=cellCut(cover,patchData);
    h*=crownScale(patchData);
    if(h>1.)continue;
  }
  vec3 pos=vec3(st+.5,h);
  vec4 cell,curl;
  float mass=cloudMass(pos,h,cut,cell,curl);
  if(mass<.002)continue;
  float shadowNear=textureLod(tower,pos+toLight*.44,0.).r;
  float shadowFar=textureLod(tower,pos+toLight*1.32,0.).r;
  float sunward=.95*smoothstep(-.06,.10,shadowNear-cut)+1.55*smoothstep(-.06,.11,shadowFar-cut);
  float beam=exp(-sunward);
  float shade=.018+.27*cell.g+.078*h+scatter*beam*(1.07+.24*curl.w);
  // Thin, sun-facing edges brighten most. The background air is
  // integrated separately, so only fade the in-front part of a tower.
  shade+=rim*beam*(1.-.84*mass);
  float veil=(1.-smoothstep(5.,12.,heightKm))*(1.-exp(-.027*max(0.,t-1.)));
  shade=mix(shade,.58,veil);
  float alpha=1.-exp(-mass*ds*2.7*(1.-closeRange*smoothstep(14.,26.,t-start)));
  depth+=trans*alpha*min(t,44.);
  light+=trans*alpha*shade;
  trans*=1.-alpha;
 }
 }
 float strength=unified22?1.:smoothstep(.02,.23,cover);
 float opacity=(1.-trans)*strength;
 #ifdef NEAR23
 ${reproject23}
 #else
 if(valleyDepth){
   float km=depth/max(1.-trans,.00001);
   float a=opacity*fade;
   // At high cruise weatherLight owns the blend with the orbital
   // column. Foreground weight is zero above the transfer band.
   if(unified22&&clipWeather){a=opacity;fade=1.;}
   vec4 now=vec4(light*strength*fade,a,sunlight,clipWeather?surfaceCode(ground,heightKm):a*sqrt(km/64.));
   #ifdef DISTANCE22
   meta22.x=encode22(km);
   #endif
   if(historyWeight>.0&&a>.012){
     if(unified22){
       n=normalize(vertical*r+ray*km);
       speed=flow22(n);
     }
     vec3 east=normalize(vec3(-n.y,n.x,0.));
     vec3 wind=(speed.x*east+speed.y*cross(n,east))*.001;
     vec3 previousRay=eyeDelta+ray*km-wind*windDelta;
     float z=dot(previousRay,oldForward);
     vec2 uv=.5+.5*vec2(dot(previousRay,oldRight),dot(previousRay,oldTop))/(max(.001,z)*oldLens);
     if(z>0.&&all(greaterThan(uv,vec2(.002)))&&all(lessThan(uv,vec2(.998)))){
       ${project22}
       vec4 last;
       float accept;
       if(clipWeather){
         // Reproject continuously as in Flyby. Reject individual taps
         // outside the old surface before mixing across a silhouette.
         last=gatherWeather(history,uv,now.a,true);
         accept=last.a*(1.-smoothstep(.05,.29,abs(a-last.g)));
       }else{
         last=texture2D(history,uv);
         float error=abs(cloudKm(last)-length(previousRay))/max(.3,km);
         accept=(1.-smoothstep(.064,.23,error))*(1.-smoothstep(.09,.4,abs(a-last.g)));
       }
       now.rgb=mix(now.rgb,last.rgb,accept*historyWeight);
       if(!clipWeather)now.a=now.g*sqrt(km/64.);
       #endif
     }
   }
   gl_FragColor=now;
   return;
 }
 gl_FragColor=vec4(light*strength,opacity,sunlight,fade);
 if(historyWeight>0.)gl_FragColor=mix(gl_FragColor,texture2D(history,vUv),historyWeight);
 #endif
}
`;
const vertexShader = 'varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}';
export function puffPass(uniforms, shore) {
  // A standalone pass may be created without the calendar atlas uniforms.
  for (const name of ['followColumn', 'livingCells', 'traceSky', 'skyBeams'])
    uniforms[name] ??= {value: false};
  let buffer = new WebGLRenderTarget(1, 1, {depthBuffer: false}),
    prior = buffer.clone();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const scene = new Scene();
  const history = {value: null},
    historyWeight = {value: 0},
    sequence = {value: 0};
  let pose = '',
    frames = 0,
    previousTime = 0,
    previousDrift = 0,
    previousAge = -1;
  const oldForward = {value: new Vector3()},
    oldRight = {value: new Vector3()},
    oldTop = {value: new Vector3()},
    eyeDelta = {value: new Vector3()},
    oldLens = {value: new Vector2(1, 1)},
    windDelta = {value: 0};
  const eye = new Vector3(),
    previousEye = new Vector3();
  let viewKey = '';
  uniforms.columnShift = {value: new Vector2()};
  const occlusion = occlusionPass(),
    surfaceDepth = {value: null};
  const clipWeather = (uniforms.clipWeather = {value: false});
  const cloudsAfter = (uniforms.cloudsAfter = {value: false});
  const unified22 = (uniforms.unified22 = {value: false});
  const nearField = (uniforms.nearField = {value: false});
  const bridge = flybyBridge(uniforms, shore, vertexShader);
  const steady = {value: false},
    detailed = {value: false};
  const useGrid22 = {value: false};
  let extra = null,
    pipeline = 'standard';
  function configure(mode) {
    if (pipeline === mode) return;
    const half = mode === 'fp16',
      near = half || mode === 'packed';
    extra?.dispose();
    buffer.dispose();
    prior.dispose();
    const make = () => (near ? flightTarget(half) : new WebGLRenderTarget(1, 1, {depthBuffer: false}));
    buffer = make();
    prior = make();
    extra = near
      ? flightHistory(material.uniforms, vertexShader, half)
      : mode === 'lab'
        ? depthHistory(material.uniforms, vertexShader)
        : null;
    material.defines = near
      ? half
        ? {NEAR23: 1}
        : {NEAR23: 1, PACKED23: 1}
      : mode === 'lab'
        ? {DISTANCE22: 1}
        : {};
    material.needsUpdate = true;
    pipeline = mode;
    pose = viewKey = '';
    frames = 0;
  }
  const marchCount = {value: 24};
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      ...uniforms,
      surfaceDepth,
      useGrid22,
      steady,
      detailed,
      history,
      historyWeight,
      sequence,
      tower: shore.volume.uniforms.tower,
      eddy: shore.volume.uniforms.eddy,
      shadeGrid: shore.flyby?.uniforms.shadeGrid ?? {value: null},
      marchCount,
      oldForward,
      oldRight,
      oldTop,
      eyeDelta,
      oldLens,
      windDelta,
    },
    depthTest: false,
    depthWrite: false,
  });
  const columns = sunColumns(material.uniforms, camera, shore.flyby?.shader);
  const renderCell = (uniforms.renderCell = {value: false});
  const projected = (uniforms.projected = {value: false});
  const castShadows = (uniforms.castShadows = {value: true});
  const shaftsOn = (uniforms.shaftsOn = {value: false});
  const airSteps = {value: 8};
  Object.assign(material.uniforms, {shaftsOn, airSteps, sunColumns: {value: columns.texture}});
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);
  const size = {value: new Vector2()};
  Object.assign(uniforms, {puffSize: size, puffImage: {value: buffer.texture}});
  return {
    bridge,
    // With after, flight clouds wait for the finished ground: call the function returned
    // with one that measures the distances to it.
    draw(renderer, s, w, h, level, world, worldCamera, dt = 0, after = false) {
      const choice = document.getElementById('cloud22')?.value;
      const request = choice === 'hybrid';
      const unified = (unified22.value =
        (choice === 'unified' ||
          choice === 'near' ||
          choice === 'steady' ||
          choice === 'detail' ||
          request) &&
        !uniforms.stormOn.value &&
        !shore.field.cell);
      const supported = request && shore.flyby && renderer.extensions?.has('EXT_color_buffer_float');
      const hybrid = Boolean(unified && supported && s.km < localLimit);
      detailed.value = unified && (choice === 'detail' || request);
      steady.value = detailed.value || (unified && choice === 'steady');
      const near = (nearField.value = steady.value || (unified && choice === 'near'));
      s.cloudPass = null;
      s.columnRefresh = null;
      clipWeather.value = cloudsAfter.value = false;
      size.value.set(0, 0);
      s.cloudHistory = 0;
      renderCell.value = shaftsOn.value = projected.value = false;
      // Keep just the existing 72 km solar grid attached to this route.
      // The expensive local volume still stops at its original distance.
      uniforms.followColumn.value = Boolean(s.marine57 && unified && supported && uniforms.traceSky.value);
      uniforms.livingCells.value = Boolean(s.cells57 && !s.storm && !s.flybyPass);
      uniforms.skyBeams.value = Boolean(s.beams57 && uniforms.cloudAmount.value &&
        !uniforms.stormOn.value && document.getElementById('beams').checked);
      castShadows.value = document.getElementById('shadows').checked;
      uniforms.gulf.value = shore.field.region;
      if (
        !uniforms.cloudAmount.value ||
        !uniforms.decks.value.x ||
        (s.km > ORBIT_HANDOFF_KM && !uniforms.followColumn.value) ||
        !document.getElementById('puffs').checked
      ) {
        columns.invalidate();
        bridge.prepare(s, false);
        bridge.dispose();
        pose = '';
        viewKey = '';
        const status = document.getElementById('cost22');
        const text = s.km > ORBIT_HANDOFF_KM ? 'Orbital weather' : 'Cumulus off';
        if (status && status.textContent !== text) status.textContent = text;
        return;
      }
      const cloudScale = level === 0 ? s.cloudScale ?? 1 : 1;
      bridge.prepare(s, hybrid, localShare[level] * cloudScale);
      if (!hybrid) bridge.dispose();
      renderCell.value = Boolean(shore.field.cell);
      const beams = document.getElementById('beams').checked;
      const active = useShafts(
        beams || castShadows.value || unified,
        s.km,
        s.up.dot(uniforms.sun.value),
        s.up.z,
        uniforms.stormOn.value,
      );
      shaftsOn.value = active && beams;
      projected.value = active || (uniforms.followColumn.value &&
        useShafts(true, 0, s.up.dot(uniforms.sun.value), s.up.z, uniforms.stormOn.value));
      useGrid22.value = projected.value && unified;
      let lightRefresh = false;
      if (projected.value) {
        airSteps.value = lightSteps[level];
        lightRefresh = columns.draw(renderer, level, s.cloudReplay, dt, cloudScale, shore.atlas, s.marine57?.anchor);
        s.columnRefresh = lightRefresh;
        uniforms.gulf.value = columns.texture;
      } else columns.invalidate();
      if (s.km > ORBIT_HANDOFF_KM) {
        pose = viewKey = '';
        const status = document.getElementById('cost22');
        const text = 'Orbital weather · Mediterranean';
        if (status && status.textContent !== text) status.textContent = text;
        return;
      }
      const lab = document.getElementById('depthHistory22');
      if (lab) lab.disabled = !unified || near;
      const clipping = Boolean(
        world &&
        (hybrid || uniforms.homeCover.value >= 0 || uniforms.valleyMode?.value > 0) &&
        !uniforms.stormOn.value &&
        !renderCell.value &&
        s.km < 32 &&
        document.getElementById('depth21').checked,
      );
      const depth = unified && clipping && lab?.checked;
      const half = near && renderer.extensions?.has('EXT_color_buffer_float');
      configure(near ? (half ? 'fp16' : 'packed') : depth ? 'lab' : 'standard');
      // Byte targets round away the small steps of a long history. They keep the fixed dither.
      const converging = detailed.value && half;
      const scale = cloudScale * (hybrid
        ? localShare[level]
        : detailed.value
          ? detailShare[level]
          : near
            ? nearShare[level]
            : [0.59, 0.62, 0.65, 0.69, 0.74, 0.79, 0.87][level]);
      marchCount.value = hybrid
        ? [22, 24, 26, 28, 30, 34, 38][level]
        : near
          ? nearSteps[level]
          : unified
            ? steps22[level]
            : [25, 26, 28, 30, 32, 36, 41][level];
      const round = hybrid ? Math.round : Math.ceil;
      buffer.setSize(Math.max(1, round(w * scale)), Math.max(1, round(h * scale)));
      clipWeather.value = clipping;
      cloudsAfter.value = after && hybrid && clipping;
      s.cloudPass = {
        model: hybrid
          ? 'E24'
          : detailed.value
            ? 'E23.2'
            : steady.value
              ? 'E23.1'
              : near
                ? 'E23'
                : unified
                  ? 'E22'
                  : 'E21.2',
        width: buffer.width,
        height: buffer.height,
        steps: marchCount.value,
        lightRefresh,
        cloudScale,
        localSteps: hybrid ? shore.volume.budget.tier.steps : 0,
        localCover: hybrid ? uniforms.amount.value : 0,
        separateDepth: !!extra,
        pipeline,
        level,
        clock: uniforms.clockSeconds.value,
      };
      const status = document.getElementById('cost22');
      const label = uniforms.stormOn.value
        ? 'Dedicated storm'
        : (hybrid
            ? 'Flyby 17 · ' + s.cloudPass.localSteps + ' + Earth · '
            : request && !supported
              ? 'E23.2 fallback · '
              : '') +
          buffer.width +
          ' × ' +
          buffer.height +
          ' · ' +
          marchCount.value +
          ' steps max · L' +
          (level + 1) +
          (near ? ' · ' + (half ? 'FP16' : '8-bit') : '');
      if (status && status.textContent !== label) status.textContent = label;
      const valley =
        near ||
        clipWeather.value ||
        (uniforms.homeCover?.value >= 0 && s.km < bands.lowBand[1] + uniforms.cloudLift.value && !uniforms.stormOn.value);
      const revision = [
        unified,
        s.cloudReplay,
        // A smoothly changing annual profile should not reject every
        // frame. Large steps are still covered by the time and wind gates.
        ...(s.year ? [s.year.profile] : uniforms.formation?.value ?? []),
        uniforms.meteo?.value,
        pipeline,
        steady.value,
        detailed.value,
        hybrid,
        s.plane?.shifts,
        s.plane?.cabin,
        s.surveyStats?.traversal?.engine,
      ].join('/');
      const frameKey = valley
        ? [
            revision,
            cloudScale,
            w,
            h,
            level,
            clipWeather.value,
            s.homeWeather,
            uniforms.grouped.value,
            shaftsOn.value,
          ].join('/')
        : '';
      eye.copy(s.up).multiplyScalar(RADIUS + s.km);
      eyeDelta.value.subVectors(eye, previousEye);
      windDelta.value = uniforms.clockSeconds.value - previousDrift;
      const key = [
        revision,
        cloudScale,
        w,
        h,
        level,
        s.km,
        ...s.up,
        ...s.east,
        s.tilt,
        s.roll,
        s.magnification,
        uniforms.stormOn.value,
        uniforms.grouped.value,
        uniforms.homeCover?.value,
        renderCell.value,
        shaftsOn.value,
      ].join('/');
      // Fast wind can move a cloud across several texels during the history window.
      const moving = uniforms.clockSeconds.value - previousDrift > 0.25;
      if (!valley)
        frames =
          pose === key && Math.abs(s.weatherUTC - previousTime) < 60000
            ? Math.min(moving ? 1 : 7, frames + 1)
            : 0;
      if (valley) {
        const valid =
          viewKey === frameKey &&
          Math.abs(oldLens.value.y - uniforms.lens.value.y) < 0.03 &&
          eyeDelta.value.lengthSq() < 0.012 &&
          oldForward.value.dot(uniforms.forward.value) > 0.99 &&
          oldTop.value.dot(uniforms.topDir.value) > 0.99 &&
          Math.abs(s.weatherUTC - previousTime) < 60000 &&
          Math.abs(windDelta.value) < 0.75;
        frames = valid ? Math.min(converging ? convergence.frames : 4, frames + 1) : 0;
      }
      viewKey = frameKey;
      const age = shore.field.cell?.age ?? -1;
      if (Math.abs(age - previousAge) > 0.25) frames = 0;
      previousAge = age;
      previousDrift = uniforms.clockSeconds.value;
      pose = key;
      previousTime = s.weatherUTC;
      const limit = converging ? convergence.history : near ? coreSettings.history : 1;
      historyWeight.value = Math.min(limit, frames / (frames + 1));
      if (renderCell.value)
        historyWeight.value = Math.min(historyWeight.value, shore.field.cell.flash > 0.01 ? 0.08 : 0.4);
      // A moving valley camera already supplies subpixel variation. Avoid a new random phase every frame.
      if (near) {
        if (!frames) sequence.value = 0;
        else if (converging || Math.abs(windDelta.value) > 0.00001 || eyeDelta.value.lengthSq() > 1e-10)
          sequence.value = (sequence.value + 1) % 64;
      } else sequence.value = frames && !valley && !unified ? (sequence.value + 1) % 256 : 0;
      history.value = prior.texture;
      size.value.set(w, h);
      const march = (measure) => {
        if (clipping) surfaceDepth.value = measure(renderer, buffer.width, buffer.height);
        const target = renderer.getRenderTarget();
        try {
          renderer.setRenderTarget(extra ? extra.begin(buffer.width, buffer.height) : buffer);
          renderer.render(scene, camera);
          extra?.finish(renderer, camera, buffer, prior);
          uniforms.puffImage.value = hybrid
            ? bridge.draw(
                renderer,
                clipping ? surfaceDepth.value : null,
                buffer,
                frames > 0,
                s,
                buffer.textures[1],
              )
            : buffer.texture;
        } finally {
          renderer.setRenderTarget(target);
        }
        if (valley) {
          previousEye.copy(eye);
          oldForward.value.copy(uniforms.forward.value);
          oldRight.value.copy(uniforms.right.value);
          oldTop.value.copy(uniforms.topDir.value);
          oldLens.value.copy(uniforms.lens.value);
          s.cloudHistory = historyWeight.value;
        }
        [prior, buffer] = [buffer, prior];
      };
      if (cloudsAfter.value) return march;
      march(() => occlusion.draw(renderer, world, worldCamera, buffer.width, buffer.height));
    },
    resetContext() {
      pose = '';
      viewKey = '';
      frames = 0;
      buffer.dispose();
      prior.dispose();
      extra?.dispose();
      columns.dispose();
      bridge.dispose();
      occlusion.dispose();
      material.dispose();
      quad.geometry.dispose();
    },
    dispose() {
      extra?.dispose();
      columns.dispose();
      bridge.dispose();
      occlusion.dispose();
      material.dispose();
      quad.geometry.dispose();
      buffer.dispose();
      prior.dispose();
    },
  };
}
