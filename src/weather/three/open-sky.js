// The sky over the open sea, from the waves to the edge of space: the clouds of the flight march go on to the horizon, and the air
// thins out with height. Past NEAR the same field is read again in long steps, from its smaller copies: what is seen
// from afar is the gas that is flown through, so there is no other picture to fade to.
import {LinearMipmapLinearFilter, MathUtils} from 'three';
import {createCloudLight, relight, RELIEF_REACH} from './cloud-light.js';
import {createPatterns, layOut} from './cloud-patterns.js';

export const EARTH_RADIUS = 6371000; // m
const NEAR = 8400; // m from the eye, where the near march begins to hand over. It ends at MARCH_RANGE (cumulus-march.js)
const FAR_STEPS = 28; // at the finest quality
const FAR_SHARE = [0.64, 0.64, 0.68, 0.72, 0.86, 1, 1]; // of them, for each level of flightBudget. Under 18 steps far clouds flicker
// How far clouds are followed, m, from the waves and from high up: beyond, the air hides them.
const REACH = {low: 90000, high: 700000, from: 400, to: 25000};
export const HIT_RANGE = REACH.high; // m, the unit of the distance kept for the reprojection
const FIELD_CELL = 40, // m of the field's texels
  PATTERN_CELL = 469; // m of the pattern's
const SMOOTHNESS = 0.7; // which smaller copy of the field the near clouds read: 0 shows its cells, 1 rounds their folds away
const SETTLE = [2500, 9000]; // m, between which the clouds go over to the steadier blend of frames (cloud-flight.js)
const STEP_BLUR = 0.18; // share of a step over which its sample is averaged
const SOFTEN = 34, // m that an edge widens for each smaller copy of the field
  SUNK = 0.7; // share of that by which its light is taken further in, or the wide edge would shine more than the sharp one
// The air: share lost per metre at sea level, and the height over which it thins out e times. Clean sea air sees some
// 100 km. The veil of rain and storm (setFront) lies low as well.
const AIR = {clear: 0.0000105, clearTop: 8000, haze: 0.000026, hazeTop: 1200, frontTop: 1700};
// The dome: how much of the light of each colour the whole air scatters, seen straight up, and the air along a level view
// against that. The pale haze at its foot lies low.
const SCATTERS = [0.045, 0.105, 0.25],
  LEVEL_AIR = 35,
  HAZE_TOP = 3500; // m
const BASE_EDGE = 0.062; // share of the layer over which the flat base fades in, as in cumulus-march.js
// Sea fog lies on the water, with clear air over it. Nothing but the haze of the front draws it: the banks of fog.js follow
// valleys. thickness: per metre at the water, for some 250 m of view. top: m, over which it thins out e times. near: the
// same thickness for the aircraft, by the host's fog convention.
export const SEA_FOG = {thickness: 0.013, top: 90, near: 0.008};
const FOG_SWELL = [5200, 1700]; // m, sizes of the swells on the top of sea fog
const TOP_LIGHT = [150, 260]; // m into a cloud from the height where all tops end, that dim the sun and the sky e times
const STARS = [16000, 42000]; // m of height, between which they come out by day

const f = (x) => {
  const text = String(x);
  return /[.e]/.test(text) ? text : text + '.';
};
export const airGLSL = `
// Mean of exp(-y/top) between two heights.
float airBetween(float a,float b,float top){
 a=max(a,0.)/top;b=max(b,0.)/top;
 float d=b-a;
 return abs(d)<.001?exp(-a):(exp(-a)-exp(-b))/d;
}
// Share of a view that is lost in the air, over a distance that ends at height b.
float airVeil(float a,float b,float metres){
 return 1.-exp(-metres*(${f(AIR.clear)}*airBetween(a,b,${f(AIR.clearTop)})+${f(AIR.haze)}*airBetween(a,b,${f(AIR.hazeTop)})));
}`;

const farGLSL = `
uniform float farSteps,farReach,farPixel; // farPixel: metres across a pixel, for each metre away
uniform float veilTop,fogShare;
${airGLSL}
// The map of the light knows towers, not the height at which a pattern ends them all: without this a full deck lies in
// the shade of clouds that are not there. Sun and sky that reach a sample from that height.
vec2 openTop(float h,float top){
 float under=max(0.,1./top-h)*uCloudThickness;
 return exp(-under/vec2(${f(TOP_LIGHT[0])}*max(.2,sunDirection.y),${f(TOP_LIGHT[1])}));
}
// The height of the veil under the front. Sea fog seen from over it lies in swells and thin places.
float unevenTop(vec3 eye,vec3 dir){
 float over=smoothstep(1.2,3.,eye.y/veilTop)*fogShare;
 if(over<=0.||dir.y>-.002)return veilTop;
 float at=(eye.y-veilTop)/-dir.y,pixel=at*farPixel/-dir.y; // m of fog under a pixel, along the view
 vec2 p=(eye+dir*at).xz;
 // What is smaller than a pixel would sparkle.
 vec2 shown=(1.-smoothstep(vec2(.06),vec2(.25),pixel/vec2(${f(FOG_SWELL[0])},${f(FOG_SWELL[1])})));
 float swell=.5+1.24*shown.x*(textureLod(eddy,vec3(p.x,0.,p.y)/${f(FOG_SWELL[0])},0.).w-.5)
  +.7*shown.y*(textureLod(eddy,vec3(p.y,900.,p.x)/${f(FOG_SWELL[1])},0.).w-.5);
 return veilTop*mix(1.,mix(.45,1.8,smoothstep(.2,.8,swell)),over);
}
// Where a ray meets a height above the round sea: y0+dy*t+bend*t*t=0. x>y: never.
vec2 crossings(float bend,float dy,float y0){
 float d=dy*dy-4.*bend*y0;
 if(d<0.)return vec2(1.,-1.);
 float q=-.5*(dy+(dy<0.?-1.:1.)*sqrt(d));
 if(abs(q)<1e-9)return vec2(0.);
 float a=q/bend,b=y0/q;
 return vec2(min(a,b),max(a,b));
}
// The stretches of a ray inside the cloud layer between two distances: down through it, then up again beyond the lowest point.
void farStretches(float y,vec3 dir,float bend,float from,float until,out vec2 first,out vec2 second){
 first=second=vec2(1.,-1.);
 vec2 top=crossings(bend,dir.y,y-uCloudBottom-uCloudThickness*patternFrame.w);
 if(top.x>top.y||top.y<=from)return;
 vec2 base=crossings(bend,dir.y,y-uCloudBottom),sea=crossings(bend,dir.y,y);
 bool under=base.x<=base.y;
 first=vec2(max(from,top.x),min(until,under?base.x:top.y));
 // The sea hides what rises behind it.
 if(under&&!(sea.x<=sea.y&&sea.x>0.))second=vec2(max(from,base.y),min(until,top.y));
}
`;
const farMarch = `
 // The far clouds. If the near march ran out of steps, they begin where it stopped.
 bool stopped=t<min(end,${f(NEAR)})&&trans>=transCut;
 float farFrom=stopped?t:${f(NEAR)};
 if(trans>=transCut&&(openView||stopped)&&uCloudDensity>0.&&amount>0.){
  farStretches(eye.y,dir,bend,farFrom,seenTo,stretchA,stretchB);
  float lenA=max(0.,stretchA.y-stretchA.x),lenB=max(0.,stretchB.y-stretchB.x),along=0.,all=lenA+lenB;
  for(int i=0;i<${FAR_STEPS};i++){
   if(along>=all||trans<transCut||float(i)>=farSteps)break;
   float shift=along<lenA?stretchA.x:stretchB.x-lenA;
   float at0=along+shift;
   // Even steps in the logarithm of the distance: each takes the same share of the way to the end.
   float stepLen=at0*(pow((all+shift)/max(at0,1.),1./(farSteps-float(i)))-1.);
   // No shorter than the near march's last ones: a finer look at the same deck would find it brighter.
   stepLen=max(stepLen,98./length(dir*vec3(1.,topHere,1.)));
   if(along<lenA)stepLen=min(stepLen,lenA-along+1.);
   stepLen=min(stepLen,all-along);
   float at=at0+stepLen*jitter;
   along+=stepLen;
   vec3 p=eye+dir*at;
   p.y+=bend*at*at;
   float h=(p.y-uCloudBottom)/uCloudThickness;
   if(h<=0.||h>=1.)continue;
   float blur=max(at*farPixel,stepLen*${f(STEP_BLUR)});
   float lod=clamp(log2(blur/${f(FIELD_CELL)}),0.,4.5);
   vec2 form=patternAt(p.xz,max(0.,log2(blur/${f(PATTERN_CELL)})));
   cutHere=patternCut(cut,form,h);
   topHere=form.y;
   float shown=min(1.,h*form.y);
   vec4 c=textureLod(tower,vec3(p.xz/span+.5,shown),lod);
   vec2 weatherCell=textureLod(tCloudWeather,(p.xz+uCloudOffset*.4)/uCloudMapScale,0.).rg;
   float d=c.r*1030.-720.-cutHere+(weatherCell.r-.5)*106.+(weatherCell.g-.4)*100.*smoothstep(.52,.9,h);
   float soft=${f(SOFTEN)}*lod;
   float mass=smoothstep(-38.-soft,109.+soft,d)*smoothstep(0.,${f(BASE_EDGE)},h)*(1.-smoothstep(.95,1.,h));
   if(mass<.002)continue;
   float inward=${f(SUNK)}*soft;
   vec4 shadeRank=textureLod(shadeGrid,vec3(p.xz/span+.5,shown),max(0.,lod-1.))*1030.-720.-cutHere+inward;
   float sunOpen=1.-smoothstep(-52.-soft,95.+soft,dot(shadeRank.rgb,flightLight.xyz));
   float skyOpen=1.-smoothstep(-108.,120.,shadeRank.r);
   vec2 fromTop=openTop(h,topHere);
   sunOpen=max(sunOpen,fromTop.x);
   skyOpen=max(skyOpen,fromTop.y);
   float altered=smoothstep(8.,118.,abs(cutHere));
   float face=1.-smoothstep(-18.,143.,d+inward);
   float direct=mix(dot(c.gba,flightLight.xyz),mix(mix(.046,.22,face),.99,sunOpen)*(.67+.33*face),altered);
   float ambient=mix(c.g,.13+.38*skyOpen+.30*face,altered);
   float reach=max(${f(RELIEF_REACH)},blur);
   float sunward=textureLod(tower,vec3((p.xz+sunDirection.xz*reach)/span+.5,min(1.,shown+sunDirection.y*reach*form.y/uCloudThickness)),lod).r;
   direct*=mix(1.,cloudRelief(c.r*1030.,sunward*1030.,reach),lightShare);
   vec3 shade=cloudSky(sky,ambient,h,lightShare);
   shade+=solar*cloudScatter(direct,mass,h,forward,lobes,lightShare)*mix(vec3(1.),cloudWarmth(h),lightShare);
   float shareFar=stopped?1.:smoothstep(${f(NEAR)},range,at);
   float through=exp(-mass*uCloudDensity*stepLen*shareFar);
   float weight=trans*(1.-through);
   lit+=mix(shade,mist,airVeil(eye.y,p.y,at))*weight;
   moment+=at*weight;
   trans*=through;
  }
 }
`;

function reachOut(source) {
  const patch = (a, b) => {
    if (!source.includes(a)) throw Error('Missing far cloud hook: ' + a);
    source = source.replace(a, b);
  };
  patch('vec4 lookup(vec3 p){', farGLSL + 'float fieldLod=0.;\nvec4 lookup(vec3 p){');
  // No finer than a pixel can show, and never so fine that the cells of the field stand out.
  patch('(p.y-uCloudBottom)/uCloudThickness)),0.)', '(p.y-uCloudBottom)/uCloudThickness)),fieldLod)');
  patch('  float at=t;\n', `  float at=t;\n  fieldLod=max(${f(SMOOTHNESS)},log2(1.5*at*farPixel/${f(FIELD_CELL)}));\n`);
  patch(
    'float skyOpen=1.-smoothstep(-108.,120.,occlusion.r);',
    `float skyOpen=1.-smoothstep(-108.,120.,occlusion.r);
    vec2 fromTop=openTop(h,topHere);
    sunOpen=max(sunOpen,fromTop.x);
    skyOpen=max(skyOpen,fromTop.y);`,
  );
  // A ray that misses the near layer may still meet the far one.
  patch(
    ' float visible=depth>=infinityDepth?range:min(range,length(ray));',
    ` float visible=depth>=infinityDepth?range:min(range,length(ray));
 float bend=max(1e-12,.5*dot(dir.xz,dir.xz)/${f(EARTH_RADIUS)});
 // The island hides the clouds behind it.
 float seenTo=depth>=infinityDepth?farReach:min(farReach,length(ray));
 bool openView=seenTo>${f(NEAR)};
 vec2 stretchA=vec2(1.,-1.),stretchB=stretchA;
 if(openView)farStretches(eye.y,dir,bend,${f(NEAR)},seenTo,stretchA,stretchB);
 bool distant=stretchA.y>stretchA.x||stretchB.y>stretchB.x;`,
  );
  patch('if(end<=t ||', 'if((end<=t&&!distant) ||');
  const veil = `airBetween(eye.y,eye.y+dir.y*DIST,unevenTop(eye,dir))`;
  patch('float veil=1.-exp(-visible*front.y);', `// Sea fog goes on past the clouds' range, the veil of a front does not.
 float veilRange=mix(range,farReach,fogShare),inVeil=depth>=infinityDepth?veilRange:min(veilRange,length(ray));
 float veil=1.-exp(-inVeil*front.y*${veil.replace('DIST', 'inVeil')});`);
  patch('veil=1.-exp(-dist*front.y);', `dist=min(veilRange,mix(inVeil,moment/max(.001,1.-trans),1.-trans));
 veil=1.-exp(-dist*front.y*${veil.replace('DIST', 'dist')});`);
  // The dark of a front is that of the sky under it. Over its tops the sun shines.
  patch('mix(vec3(1.),vec3(.16,.204,.30),front.x)', 'mix(vec3(1.),vec3(.16,.204,.30),front.x*(1.-overTops))');
  patch(
    ' vec3 overcast=mix(vec3(.29,.40,.55),vec3(.044,.075,.137),front.z);',
    ` float overTops=smoothstep(.5,1.1,(eye.y-uCloudBottom)/(uCloudThickness*patternFrame.w));
 vec3 overcast=mix(vec3(.29,.40,.55),vec3(.044,.075,.137),front.z);
 overcast=mix(overcast,skyEdge,overTops);`,
  );
  patch('float aerial=1.-exp(-.000047*at-.000000013*at*at);', 'float aerial=airVeil(eye.y,p.y,at);');
  patch(' // Store the extinction-weighted depth', farMarch + ' // Store the extinction-weighted depth');
  patch(
    'hit=vec4(mix(range,moment/max(.001,1.-trans),smoothstep(.0,.2,1.-trans))/range,0.,0.,1.);',
    `hit=vec4(mix(${f(HIT_RANGE)},moment/max(.001,1.-trans),smoothstep(.001,.01,1.-trans))/${f(HIT_RANGE)},0.,0.,1.);`, // thin cloud too has its own distance
  );
  source = source.replace('hit.r=mix(hit.r,rainDepth/range,weight);', `hit.r=mix(hit.r,rainDepth/${f(HIT_RANGE)},weight);`); // a host's own shower
  return source;
}

// The dome is captured at sea level. Higher up less air is left to scatter: it darkens from the zenith down, and what
// remains is a thin blue edge along the round Earth. At night there is nothing to take away.
function thinOut(dome, uniforms) {
  const foot = 'gl_FragColor.rgb = mix(uHorizonHaze, gl_FragColor.rgb, smoothstep(-.046, .225, normalize(vDir).y));',
    first = 'gl_FragColor = vec4(sky(normalize(vDir), 1.0), 1.0);';
  if (!dome.fragmentShader.includes(foot) || !dome.fragmentShader.includes(first)) throw Error('Missing sky dome hook');
  Object.assign(dome.uniforms, uniforms);
  dome.fragmentShader =
    'uniform float eyeHeight;\n' +
    dome.fragmentShader
      .replace(
        first,
        `vec3 way=normalize(vDir);
      gl_FragColor=vec4(sky(normalize(vec3(way.x,max(way.y,0.),way.z)),way.y<0.?0.:1.),1.0);
      // From high up the sun still stands below the level: its disc at its own place, not drawn out along the edge.
      if(way.y<0.&&dot(way,uSkySun)>.99)gl_FragColor.rgb+=max(vec3(0.),sky(way,1.)-sky(way,0.));
      // The lowest height that this view comes to.
      float lowest=way.y<0.?max(0.,eyeHeight-way.y*way.y*${f(EARTH_RADIUS / 2)}):eyeHeight;
      float path=way.y<0.?${f(LEVEL_AIR)}*(1.+min(1.,-way.y*20.)):1./(way.y+${(1 / LEVEL_AIR).toFixed(4)});
      vec3 whole=vec3(${SCATTERS.join(',')})*path;
      vec3 left=(1.-exp(-whole*exp(-lowest/${f(AIR.clearTop)})))/(1.-exp(-whole));
      float disc=smoothstep(.9985,.9996,dot(way,uSkySun));
      gl_FragColor.rgb*=mix(vec3(1.),left,smoothstep(-.18,0.,uSkySun.y)*(1.-disc));`,
      )
      .replace(foot, `gl_FragColor.rgb=mix(gl_FragColor.rgb,uHorizonHaze,(1.-smoothstep(-.046,.225,way.y))*exp(-lowest/${f(HAZE_TOP)}));`);
  dome.needsUpdate = true;
}

// Smaller copies of a field, for the far steps. The near ones go on reading the full one.
function shrink(texture) {
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.needsUpdate = true;
}

// Call once the volume (loadOpenSky in cloud-cover.js) has all its other hooks, and before its first picture. island: as
// createPatterns.
export function createOpenSky(volume, view, windHeading, {island} = {}) {
  const patterns = createPatterns({island}),
    light = createCloudLight(volume.horizon);
  patterns.align(windHeading);
  const u = {farSteps: {value: FAR_STEPS}, farReach: {value: REACH.low}, farPixel: {value: 0.005}, veilTop: {value: AIR.frontTop}, fogShare: {value: 0}};
  Object.assign(volume.uniforms, patterns.uniforms, light.uniforms, u);
  volume.fragmentShader = reachOut(relight(layOut(volume.fragmentShader)));
  volume.maxDistance = HIT_RANGE;
  volume.settleFar = SETTLE;
  volume.patterns = patterns;
  const eyeHeight = {value: 0};
  thinOut(view.group.children.find((m) => m.material?.uniforms?.uHorizonHaze).material, {eyeHeight});
  shrink(volume.uniforms.tower.value);
  shrink(volume.uniforms.shadeGrid.value);
  return {
    patterns,
    stars: 0, // 0 to 1, how far they are out for the height alone
    // weather: share of each state. sun: sine of its elevation. instant: no gliding, as while paused.
    update(weather, dt, instant, camera, sun) {
      patterns.update(weather, dt, instant);
      const {front, amount} = volume.uniforms;
      u.fogShare.value = weather.foggy ?? 0;
      u.veilTop.value = MathUtils.lerp(AIR.frontTop, SEA_FOG.top, u.fogShare.value);
      const {uCloudBottom, uCloudThickness} = view.sky.cloudUniforms,
        top = uCloudThickness.value * patterns.uniforms.patternFrame.value.w;
      const under = 1 - MathUtils.smoothstep((camera.position.y - uCloudBottom.value) / top, 0.5, 1.1);
      light.update(sun, amount.value, under * Math.min(1, front.value.x));
      u.farReach.value = MathUtils.lerp(REACH.low, REACH.high, MathUtils.smoothstep(camera.position.y, REACH.from, REACH.to));
      eyeHeight.value = Math.max(0, camera.position.y);
      this.stars = MathUtils.smoothstep(camera.position.y, ...STARS);
      u.farSteps.value = Math.round(FAR_STEPS * FAR_SHARE[volume.budget.level]);
      const rows = volume.size.y || 1;
      u.farPixel.value = (2 * camera.projectionMatrixInverse.elements[5]) / rows;
    },
    dispose: patterns.dispose,
  };
}
