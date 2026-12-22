import {BANK_LAYER, BANK_SPAN_KM} from './banks.js';
import {direction, RADIUS} from '../navigation.js';

// Keep the original Azores flight over its validated group of banks.
// A triangular lattice selects independent phases everywhere else, using
// planet coordinates alone so zooming never changes the pattern.
const centre = direction(39, -26);
export const ANCHOR = [centre.x, centre.y].map((x) => (2 * RADIUS * x) / (1 + centre.z));
export const SPACING = 293;
export const mosaicGLSL = `
vec4 bankTile(vec2 uv,vec2 cell){
 vec3 h=fract(cell.xyx*vec3(.1031,.1030,.0973));
 h+=dot(h,h.yzx+33.33);
 vec2 shift=fract((h.xx+h.yz)*h.zy);
 return textureLod(weatherCube,vec3(uv+shift,${BANK_LAYER}.),0.);
}
vec4 bankMosaic(vec2 p,vec2 bend){
 vec2 uv=(p+bend)/${BANK_SPAN_KM}.;
 vec2 grid=(p-vec2(${ANCHOR.join(',')}))/${SPACING}.;
 grid.y*=1.15470054;
 grid.x-=.5*grid.y;
 vec2 base=floor(grid), f=fract(grid);
 float upper=step(1.,f.x+f.y);
 vec2 b=mix(f,1.-f,upper);
 vec3 w=max(vec3(1.-b.x-b.y,b),vec3(0.));
 // Compact support makes most points use one or two samples.
 w=smoothstep(vec3(.12),vec3(.81),w);
 w/=dot(w,vec3(1.));
 vec4 field=vec4(0.);
 if(w.x>0.)field+=w.x*bankTile(uv,base+upper);
 if(w.y>0.)field+=w.y*bankTile(uv,base+vec2(1.-upper,upper));
 if(w.z>0.)field+=w.z*bankTile(uv,base+vec2(upper,1.-upper));
 // Restore contrast in the overlap without turning dry areas into fog.
 return clamp((field-.32)*inversesqrt(dot(w,w))+.32,0.,1.);
}
`;
