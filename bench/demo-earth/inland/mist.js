// The same world-space optical depth is used for near meshes, distant
// terrain and grazing sky rays. Positions are metres, path lengths km.
import {planetFogGLSL} from '../weather/height-fog.js';

// Linear irradiance under direct sky and next to a sunlit wall.
const WALL_FILL = .18, FIELD_FILL = .09, SUN_BOOST = .16;
export const valleyHaze = `
${planetFogGLSL}
uniform float hazeAmount,skyRain,skyGloom;
uniform vec4 flightFill;
uniform float valleyMode,valleyTime;
uniform vec3 franceEast,franceSouth;
uniform bool worldFlight;
vec3 airPoint(vec3 p,vec3 rel){
 fogRay=rel;
 if(!worldFlight)return p;
 // Live mesh coordinates restart at each tile. Use the same tangent frame
 // for the original globe, every imagery level and the near scenery.
 return vec3(dot(rel,franceEast)*1000.,p.y,dot(rel,franceSouth)*1000.);
}
float rainAt(float east){
 return valleyMode<4.?skyRain:smoothstep(10.,38.,valleyTime-east/68.);
}
float layerMean(float a,float b){
 // Integral of exp along a linear height profile, capped below the layer.
 // Clipping the endpoints independently would overestimate a long slant.
 float hi=max(a,b),lo=min(a,b);
 if(lo>=0.)return 1.;
 if(hi-lo<.005)return exp(min(0.,.5*(hi+lo)));
 return (exp(min(0.,hi))-exp(lo)+max(0.,hi))/(hi-lo);
}
vec3 valleyAir(vec3 rgb,vec3 p,float km,float mu){
 float day=smoothstep(-.093,.27,mu);
 float dusk=smoothstep(-.12,.025,mu)*(1.-smoothstep(.025,.31,mu));
 vec3 haze=mix(vec3(.0026,.0048,.012),vec3(.39,.54,.73),day);
 haze+=dusk*vec3(.081,.036,.014);
 float eye=heightKm*1000.;
 // Thin air gets clearer above the ridges. Limit the length of the
 // local atmosphere rather than restoring unfogged terrain at range.
 float air=layerMean((440.-eye)/390.,(440.-p.y)/390.);
 // Approach a finite boundary-layer column continuously. The global
 // Rayleigh and aerosol path is integrated independently on long rays.
 float depth=hazeAmount*.092*air*(km<8.?km:8.+12.*(1.-exp(-(km-8.)/12.)));
 float rain=rainAt(p.x);
 if(rain>0.){
   depth+=rain*.61*min(14.,km)*layerMean((550.-eye)/460.,(550.-p.y)/460.);
   haze=mix(haze,vec3(.003,.005,.012)+day*vec3(.29,.38,.49),rain*.68);
 }
 // Under a front the air is as dark as the clouds above it.
 haze*=mix(1.,.6,skyGloom);
 return heightFog(mix(haze,rgb,exp(-depth)),p);
}
// The fog below cloud base cannot obscure a cloud viewed from above.
// For an observer below it, integrate only up to the cloud entry height.
vec3 cloudAir(vec3 rgb,vec3 ray,float distanceKm,float mu){
 // A front darkens its own clouds, with Flyby's tint.
 rgb*=mix(vec3(1.),vec3(.16,.204,.30),skyGloom);
 if(heightKm>=.62)return rgb;
 float span=min(distanceKm,(.62-heightKm)/max(.0001,dot(ray,vertical)));
 vec3 p=vec3(0.,1000.*(heightKm+span*dot(ray,vertical)),0.);
 return valleyAir(rgb,airPoint(p,ray*span),span,mu);
}
vec3 valleySurface(vec3 c,float mu,float cosine,float shade,float rain,float up){
 float daylight=smoothstep(-.05,.24,mu);
 vec3 warm=mix(vec3(1.,.63,.32),vec3(1.,.94,.83),smoothstep(.05,.69,mu));
 vec3 ambient=(.026+daylight*.32)*vec3(.81,.98,1.19);
 vec3 beam=warm*(cosine*1.06+.21)*shade*daylight*(1.-.53*rain);
 // The lower hemisphere is more visible to a wall than to a flat field.
 // Diffuse sky and ground light still reach surfaces in the cloud shadow.
 float hemisphere=mix(${WALL_FILL},${FIELD_FILL},clamp(up,0.,1.));
 vec3 indirect=hemisphere*flightFill.rgb;
 return c*c*(ambient+beam+flightFill.w*(indirect+${SUN_BOOST}*beam));
}
`;
