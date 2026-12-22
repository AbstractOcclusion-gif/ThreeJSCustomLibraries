import {BASE_KM, RAIN_RADIUS, RAIN_TOP} from './cell.js';

// East, up, south. Both the planetary pass and Flyby integrate this volume
// in kilometres. Output is premultiplied radiance and remaining transmission.
export const cellShader = `
uniform highp sampler3D stormMass;
uniform vec4 cellShape,cellMotion;
const float cellBase=${BASE_KM};
float cellBody(vec3 p){
 float h=(p.y-cellBase)/(cellShape.x-cellBase);
 float width=(.68+.32*cellShape.y)*(1.08-.19*clamp(h,0.,1.));
 vec3 q=vec3((p.x-.038*p.y)/width+7.,1.+h*11.4,p.z/width+7.)/14.;
 float mass=textureLod(stormMass,clamp(q,0.,1.),0.).r-.5;
 mass=min(mass,1.06-h);
 mass-=max(0.,max(abs(q.x-.5),abs(q.z-.5))-.44)*6.;
 float sheet=cellShape.z;
 // Spread downshear while the updraft is vigorous. The detached ice
 // lingers high above the weakening rain shaft.
 vec3 a=p-vec3(5.15*sheet,7.05+1.55*smoothstep(14.,25.,cellMotion.z),-.62);
 a.y-=.105*a.x;
 a.z+=.08*a.x;
 float anvil=(1.-length(a/vec3(2.+5.76*sheet,.28+sheet*(1.02-.055*a.x),1.58+2.42*sheet)))*.83;
 return max(mass-.47*(1.-cellShape.y),anvil-.81*(1.-sheet));
}
float stormNoise(vec3 p){
 vec3 move=vec3(.025,-.13,.013)*cellMotion.z;
 vec4 a=textureLod(eddy,(p+move)*.154,0.)-.5;
 vec4 b=textureLod(eddy,(p.zxy+.87*a.xyz+move.zxy*.72)*.43,0.)-.5;
 vec4 c=textureLod(eddy,(p.yzx+b.xyz*.33+move.yzx*.48)*1.17,0.)-.5;
 return dot(vec3(a.w,b.w,c.w),vec3(.41,.165,.075))+.04*c.x;
}
float stormDensity(vec3 p){
 float d=cellBody(p);
 if(d<-.30||p.y<cellBase)return 0.;
 float floorKm=cellBase+.53*cellShape.w+.066*p.x+.045*p.z;
 return smoothstep(-.07,.145,d+stormNoise(p))*smoothstep(floorKm,floorKm+.24,p.y);
}
float rainCurtain(vec3 p){
 if(p.y>${RAIN_TOP}||cellShape.w<.002)return 0.;
 vec2 st=p.xz*vec2(1.,.89)+vec2(.38*(${RAIN_TOP}-p.y),0.);
 float wet=cellShape.w*(1.-smoothstep(1.35,${RAIN_RADIUS},length(st)))*(1.-smoothstep(.5,${RAIN_TOP},p.y));
 vec3 q=vec3(st,p.y+cellMotion.z*.65);
 float streak=textureLod(eddy,q*vec3(.45,.39,.042),0.).w;
 float fine=textureLod(eddy,q*vec3(2.4,1.8,.14),0.).w;
 // Shared shear across each curtain stops its fine streaks averaging
 // to uniform fog when the camera looks through kilometres of rain.
 float lane=dot(st,vec2(.34,-.94))+.05*p.y+.055*cellMotion.z;
 float veil=textureLod(eddy,vec3(lane*.46,st.x*.032,q.z*.038),0.).w;
 return wet*(.08+2.35*streak*streak+1.2*fine*fine)*(.12+1.9*smoothstep(.35,.68,veil));
}
vec4 crossCell(vec3 eye,vec3 ray,vec3 solar,float limit,int steps,float jitter,out float moment){
 moment=0.;
 eye.xz-=cellMotion.xy;
 vec3 inv=1./mix(ray,vec3(.00001),lessThan(abs(ray),vec3(.00001)));
 vec3 a=(vec3(-7.3,0.,-7.3)-eye)*inv,b=(vec3(15.,12.,7.3)-eye)*inv;
 vec3 frontEdge=min(a,b),backEdge=max(a,b);
 float start=max(0.,max(frontEdge.x,max(frontEdge.y,frontEdge.z)));
 float finish=min(limit,min(backEdge.x,min(backEdge.y,backEdge.z)));
 if(finish<=start||cellShape.y<.001)return vec4(0.,0.,0.,1.);
 float ds=(finish-start)/float(steps);
 float day=smoothstep(-.11,.22,solar.y);
 float gold=1.-smoothstep(.01,.38,solar.y);
 vec3 beam=mix(vec3(1.,.986,.945),vec3(1.,.49,.18),gold)*smoothstep(-.035,.25,solar.y);
 float forward=pow(max(0.,dot(ray,solar)),9.);
 vec3 sky=mix(vec3(.006,.009,.023),vec3(.34,.55,.88),day);
 vec3 lit=vec3(0.);
 float through=1.;
 for(int i=0;i<56;i++){
  if(i>=steps||through<.012)break;
  float t=start+(float(i)+.5+.8*(jitter-.5))*ds;
  vec3 p=eye+ray*t;
  float cloud=stormDensity(p)*cellShape.y;
  float rain=rainCurtain(p);
  float thick=cloud*3.35+rain*.7;
  if(thick<.001)continue;
  float h=smoothstep(.52,10.8,p.y);
  float sunward=0.;
  if(cloud>.001){
   sunward=stormDensity(p+solar*.36)*.88+stormDensity(p+solar*1.14)*1.2;
   sunward+=1.36*smoothstep(-.07,.135,cellBody(p+solar*2.7));
  }
  float glow=exp(-sunward);
  float soft=(.078+.30*h+.092*glow)*(.7+.30*(1.-cloud));
  vec3 cloudLight=sky*soft+beam*(.17+.96*glow+forward*.42)*(.39+.61*h);
  cloudLight*=mix(.48,1.,smoothstep(.9,4.4,p.y));
  vec3 shade=mix(sky*.245,cloudLight,cloud*3.35/thick);
  float pulse=cellMotion.w;
  vec3 bolt=p-vec3(.1,4.7,1.45);
  float pool=exp(-.097*dot(bolt,bolt))+.5*exp(-.25*dot(bolt-vec3(1.5,-2.,0.),bolt-vec3(1.5,-2.,0.)));
  shade+=vec3(.62,.72,1.)*pulse*(.12+2.25*pool);
  float haze=1.-exp(-.012*min(t,32.)-.0017*max(0.,t-32.));
  float absorbed=through*(1.-exp(-ds*thick));
  lit+=absorbed*mix(shade,sky*.64,haze);
  through-=absorbed;
  moment+=t*absorbed;
 }
 return vec4(lit,through);
}
`;
export const planetaryCell = `
if(cellMotion.z>=0.){
 vec3 eye=(vertical-site)*r;
 vec3 pos=vec3(dot(eye,siteEast),heightKm,-dot(eye,siteNorth));
 vec3 dir=vec3(dot(ray,siteEast),dot(ray,site),-dot(ray,siteNorth));
 vec3 light=vec3(dot(sun,siteEast),dot(sun,site),-dot(sun,siteNorth));
 float moment;
 float jitter=fract(hash(floor(gl_FragCoord.xy))+sequence*.618034);
 vec4 value=crossCell(pos,dir,light,ground,min(56,marchCount+10),jitter,moment);
 gl_FragColor=vec4(value.rgb,1.-value.a);
 if(historyWeight>0.)gl_FragColor=mix(gl_FragColor,texture2D(history,vUv),historyWeight);
 return;
}
`;

// Flyby retains its own scene depth, post effects, reprojection and rain.
export function extendCell(volume, field) {
  Object.assign(volume.uniforms, field.uniforms);
  const hook = 'lowLimit=depth>=infinityDepth?range:min(range,length(ray));';
  if (!volume.fragmentShader.includes(hook) || !volume.fragmentShader.includes('void drawHigh(){'))
    throw Error('Missing Flyby storm ray');
  volume.fragmentShader = volume.fragmentShader.replace('void drawHigh(){', cellShader + '\nvoid drawHigh(){').replace(
    hook,
    hook +
      `
 if(cellMotion.z>=0.){
   float moment;
   float limit=depth>=infinityDepth?45.:min(45.,length(ray)*.001);
   float jitter=fract(dither(floor(gl_FragCoord.xy))+ditherShift*.11059);
   vec4 layer=crossCell(cameraWorld[3].xyz*.001,dir,sunDirection,limit,min(56,int(flightSteps)+6),jitter,moment);
   float opacity=1.-layer.a;
   float distanceKm=moment/max(.001,opacity);
   hit=vec4(mix(1.,min(1.,distanceKm*1000./range),smoothstep(.0,.2,opacity)),0.,0.,1.);
   float fog=1.-exp(-min(limit,mix(limit,distanceKm,opacity))*1000.*front.y);
   vec3 tint=mix(vec3(.044,.075,.137),vec3(.28,.39,.52),1.-front.x)*(.07+.93*flightLight.w);
   gl_FragColor=vec4(mix(layer.rgb,tint+vec3(.18,.24,.4)*flash,fog),layer.a*(1.-fog));
   return;
 }`,
  );
}
