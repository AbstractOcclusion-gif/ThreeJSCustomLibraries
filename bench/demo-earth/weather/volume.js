import {COVER_BY_STATE} from '../../demo-flyby/weather-panel.js';
import {localWeight} from './flyby-field.js';
import {setup23, stride23, interior23} from './near-flight.js';
import {GRID_SUN} from './transmission.js';
import {farSunGLSL} from './cloud-light.js';

// Tiers follow flightBudget. Distances are slant range in km, including
// the clear part of the ray above or below the shell.
export const steps22 = [34, 36, 38, 42, 46, 52, 64];
export const detail22 = `
uniform bool unified22;
vec2 flow22(vec3 n){
 vec3 uv=cubeUV(n);
 return .5*mix(flowAt(uv,weatherTime.x,0.),flowAt(uv,weatherTime.y,0.),weatherTime.z).xy;
}
// Use the same coordinates for the wings, shadows and the visible march.
// Wind is applied before the regional warp, including at the finest scale.
vec4 field22(vec3 n,vec2 speed){
 float pole=n.z<0.?-1.:1.;
 vec2 v=windAt(n,speed,pole);
 if(abs(n.z)<.004)v=mix(windAt(n,speed,-1.),windAt(n,speed,1.),smoothstep(-.004,.004,n.z));
 readRegime(n);
 return regionalCells(plane(n,pole)-v*clockSeconds*.001);
}
float mass22(inout vec3 pos,float h,float cut,float t,inout vec4 cell,out vec4 detail){
 float raw=cell.r-cut;
 detail=vec4(0.);
 if(raw<-.135)return 0.;
 float local=1.-smoothstep(8.,16.,t);
 float weight=(1.-smoothstep(15.,42.,t))*smoothstep(-.135,-.051,raw);
 float noise=0.;
 if(weight>0.){
   vec3 p=pos*vec3(cellSpan,cellSpan,3.48);
   vec3 drift22=clockSeconds*vec3(.0017,-.00056,-.0024);
   vec4 big=2.*textureLod(eddy,(p+drift22)/1.48,0.)-1.;
   vec3 warp=.103*big.xyz;
   noise=.041*big.w;
   if(local>0.){
     vec4 fine=2.*textureLod(eddy,(p.zxy+.51*warp.zxy-.48*drift22.zxy)/.54,0.)-1.;
     warp+=.043*local*fine.yzx;
     noise+=.025*local*fine.w;
     float wisp=1.-smoothstep(.85,3.7,t);
     if(wisp>0.){
       vec4 wisps=2.*textureLod(eddy,(p.yzx+.24*warp.yzx+.3*drift22.yzx)/.177,0.)-1.;
       warp+=.014*wisp*wisps.zxy;
       noise+=.014*wisp*wisps.w;
       detail.z=wisps.w*wisp;
     }
     detail.y=fine.w*local;
   }
   pos+=weight*warp/vec3(cellSpan,cellSpan,3.48);
   cell=textureLod(tower,pos,0.);
   detail.x=big.w;
 }
 float d=cell.r-cut+weight*noise;
 detail.w=d;
 float soft=smoothstep(9.,44.,t);
 return smoothstep(-.044-.045*soft,.116+.047*soft,d)*smoothstep(0.,.062,h)*(1.-smoothstep(.88,1.,h));
}
`;

// In the hybrid pass one interval can span an entire distant cloud.
// Lock most of the phase to the stratified spatial pattern for sparse skies.
// Keep a small temporal contribution so history can still resolve fine detail.
const FEW = COVER_BY_STATE['cloudy 1'] / 100, CUMULUS = COVER_BY_STATE['cloudy 2'] / 100;
const SPARSE_PHASE = .12;
export const march22 = `
 #ifdef NEAR23
 float phaseTravel=fly17?mix(${SPARSE_PHASE},1.,smoothstep(${FEW},${CUMULUS},amount)):1.;
 #endif
 // Project the same four solar paths as the shadow receivers. The local
 // term supplies contact shadows finer than a solar-grid texel.
 vec3 east22,north22;
 vec2 slope22;
 lightFrame(east22,north22,slope22);
 vec2 axis22=vec2(dot(ray,east22),dot(ray,north22));
 float cursor=start;
 float reach=end-start;
 // Concentrate the short intervals at the entry point when it is
 // nearby. Above the layer spread the samples across the full chord.
 float count=mix(float(marchCount),float(marchCount)*.76,smoothstep(12.,40.,start));
 int samples=int(ceil(count));
 float curve=(1.-smoothstep(1.,13.,start))*.925;
 float phase=mix(.22,.91,smoothstep(.04,.26,reach/float(samples)));
 // The depth-aware four-tap reconstruction keeps more high frequencies
 // than the broad orbital filter, especially below a ridge.
 if(valleyDepth)phase*=mix(.17,.61,smoothstep(.55,1.15,heightKm));
 float width=1./float(samples);
 #ifdef NEAR23
 ${setup23}
 #endif
 float solarHeight=dot(vertical,sun);
 float halo=pow(toward,8.);
 float silver=.56*pow(toward,19.);
 vec3 lobes=cloudPhase(dot(ray,sun));
 for(int i=0;i<64;i++){
   if(i>=samples||cursor>=end||trans<.012)break;
   // Recover the original phase after an empty interval. Do not
   // amplify a near miss into a different sampling pattern downrange.
   float u22=float(i+1)*width;
   float boundary=start+reach*mix(u22,u22*u22,curve);
   #ifdef NEAR23
   ${stride23}
   #endif
   float ds=min(end-cursor,boundary-cursor);
   if(ds<=0.)continue;
   if(i==samples-1)ds=end-cursor;
   float dither=mix(phase,.16,smoothstep(9.,19.,start));
   float samplePhase=fract(jitter+.75487767*float(i));
   #ifdef NEAR23
   // Rotate the sampling pattern between intervals so that the same
   // row of pixels doesn't always miss the illuminated side of a fold.
   vec2 xy23=floor(gl_FragCoord.xy);
   vec2 spun23=(i%2==0?xy23:vec2(xy23.y,-xy23.x));
   float scramble=fract(52.9829189*fract(dot(spun23,vec2(.06711056,.00583715))+.38*float(i)));
   float variation=(1.-smoothstep(.12,1.65,cursor))*smoothstep(.28,.75,historyWeight);
   dither=mix(dither,.43,1.-smoothstep(.3,1.8,cursor));
   // Limit screen-locked displacement on nearby steep density gradients.
   if(steady)dither*=mix(.48,1.,smoothstep(.45,6.,cursor));
   samplePhase=i==0?.5:mix(scramble,fract(scramble+sequence*.618034),.64*variation);
   // The boundaries depend on the length of the ray through the shell, so a
   // reduced or fixed offset prints them as rows. Cover the whole interval.
   #ifndef PACKED23
   if(detailed){
     dither=1.;
     float temporal=fract(jitter+sequence*.618034);
     samplePhase=mix(scramble,temporal,phaseTravel);
   }
   #endif
   #endif
   float t=cursor+ds*(.5+dither*(samplePhase-.5));
   cursor+=ds;
   float alt=heightKm+t*mu+dot(tangent,tangent)*t*t/(2.*radius);
   float h=(alt-base)/thickness;
   if(h<=0.||h>=1.)continue;
   vec3 unit=normalize(vertical*r+t*ray);
   // Use the same wind as the wing probes, even at a chart boundary.
   vec2 velocity=flow22(unit);
   vec4 region=field22(unit,velocity);
   float crown=crownScale(region);
   h*=crown;
   if(h>=1.)continue;
   // Samples above this crown never need the two archived cover reads.
   float coverage22=homeCover>=0.?homeCover:
     mix(blendCloud(unit,velocity).x,nearCover.x,1.-smoothstep(18.,52.,length(unit-site)*radius));
   float cut=cellCut(coverage22,region);
   vec3 pos=vec3(region.xy+.5,h);
   vec4 cell=textureLod(tower,pos,0.),noise;
   float gap=cut-cell.r;
   // Signed distance belongs to the unwarped cache. Limit any extra
   // advance through the sheared field to 155 m and taper it at the fringe.
   if(gap>.135){
     cursor+=min(.155,max(0.,gap-.16)*.38)*(1.-smoothstep(.09,.24,ds));
     continue;
   }
   float mass=mass22(pos,h,cut,t,cell,noise)*smoothstep(.02,.23,coverage22);
   #ifdef NEAR23
   if(i==0)eyeMass=smoothstep(.03,.61,mass);
   #endif
   if(mass<.0002)continue;
   float near22=1.-smoothstep(8.,16.,t);
   float beam=1.;
   if(solarHeight>-.04){
     vec3 path=vec3(toLight.xy,toLight.z*crown);
     float occlusion=textureLod(tower,pos+path*.29,0.).r-cut;
     beam=exp(-1.6*smoothstep(-.065,.125,occlusion));
     #ifdef NEAR23
     // A short second sun ray samples the local face while the column
     // texture carries the shadow of the rest of the bank.
     if(detailed&&near22>0.){
       float slope=cell.r-textureLod(tower,pos+path*.095,0.).r;
       float facing=smoothstep(-.072,.083,slope-.044*noise.y-.024*noise.z);
       beam*=mix(1.,.73+.54*facing,near22);
     }
     #endif
     if(useGrid22){
       vec2 grid=(axis22*t+slope22*(referenceKm-alt))/sunSpan+columnShift;
       float extent=max(abs(grid.x),abs(grid.y));
       float trust=(1.-smoothstep(.37,.5,extent))*smoothstep(${GRID_SUN.gone},${GRID_SUN.full},solarHeight);
       float opening=transmissionAt(columnPaths(sunColumns,grid,false),alt);
       beam*=mix(1.,.12+.88*sqrt(max(.0,opening)),trust);
     }else{
       float farShade=textureLod(tower,pos+path*1.17,0.).r-cut;
       beam*=exp(-1.1*smoothstep(-.06,.12,farShade));
     }
   }
   float textureLight=clamp(1.-.26*noise.x-.18*noise.y,.56,1.52);
   float shade=.038+.26*cell.g+.105*h;
   float plain=(.89+1.04*halo)*beam*(.46+.76*beam)*textureLight*(.79+.21*mass)+silver*beam*(1.-mass);
   shade+=mix(plain,${farSunGLSL},cloudLook.w);
   float interior=smoothstep(.04,.17,noise.w)*(1.-smoothstep(.18,1.85,t));
   float diffuse=.43+.28*h+.16*cell.g+.10*dot(ray,sun)+dot(noise.xyz,vec3(.14,.115,.085));
   shade=mix(shade,diffuse,.93*interior);
   float veil=(1.-smoothstep(5.,15.,heightKm))*(1.-exp(-.034*max(0.,t-1.)));
   shade=mix(shade,.61,veil);
   float sigma=mix(2.7,4.15,near22)*(1.+near22*dot(noise.xyz,vec3(.15,.16,.12)));
   #ifdef NEAR23
   ${interior23}
   #endif
   if(fly17)sigma*=mix(1.,smoothstep(8.4,11.9,t),${localWeight});
   float alpha=1.-exp(-mass*ds*sigma*(1.-smoothstep(.77,1.,(t-start)/max(.001,reach))*fadeExit22));
   depth+=trans*alpha*t;
   light+=trans*alpha*shade;
   trans*=1.-alpha;
 }
`;
