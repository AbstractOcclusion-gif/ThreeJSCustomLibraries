import {DataTexture, LinearFilter, RepeatWrapping, RGFormat} from 'three';

// INVENTED detail, below the resolution of the real relief and as shading only: it never changes a height.
// Craters stay inside one square of a fixed grid on the cube faces, so they cannot swim or depend on the tile level.
const FIRST = 11, // grid of 2^11 squares per face: craters up to 1.3 km, under three samples of the real data
  LAST = 20, // squares of 6.6 m. Below that the soil texture takes over
  DOUBLE = 16, // up to here two shifted grids overlap, beyond one is enough
  FILL = 0.36, // largest radius as a share of a square
  REACH = 1.36, // a rim fades out at this many radii. FILL times REACH must stay under half a square
  HILLS = 5, // octaves of gentle ground between the craters
  HILL_SLOPE = 0.075,
  NOISE_SEED = 1737400;
export const INVENTED_BELOW_KM = (2 * 1737.4 * 2 * FILL) / 2 ** FIRST;
const NOISE_CELLS = 64, // the noise repeats after this many squares
  NOISE_TEXELS = 4; // per square
// Slopes of smooth value noise, -1.5 to 1.5 in both channels.
export function createNoiseSlope() {
  // Same hills on a return visit, independent of other random effects.
  let seed = NOISE_SEED;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const width = NOISE_CELLS * NOISE_TEXELS,
    data = new Uint8Array(width * width * 2),
    lattice = Float32Array.from({length: NOISE_CELLS ** 2}, random);
  const at = (x, y) => lattice[(y % NOISE_CELLS) * NOISE_CELLS + (x % NOISE_CELLS)],
    mix = (a, b, t) => a + (b - a) * t;
  for (let j = 0; j < width; j++)
    for (let i = 0; i < width; i++) {
      const u = (i + 0.5) / NOISE_TEXELS,
        v = (j + 0.5) / NOISE_TEXELS,
        x = Math.floor(u),
        y = Math.floor(v),
        f = u - x,
        g = v - y,
        a = at(x, y),
        b = at(x + 1, y),
        c = at(x, y + 1),
        d = at(x + 1, y + 1);
      const du = 6 * f * (1 - f) * mix(b - a, d - c, g * g * (3 - 2 * g)),
        dv = 6 * g * (1 - g) * mix(c - a, d - b, f * f * (3 - 2 * f));
      data[2 * (j * width + i)] = Math.round((du / 3 + 0.5) * 255);
      data[2 * (j * width + i) + 1] = Math.round((dv / 3 + 0.5) * 255);
    }
  const texture = new DataTexture(data, width, width, RGFormat);
  return Object.assign(texture, {wrapS: RepeatWrapping, wrapT: RepeatWrapping, minFilter: LinearFilter, magFilter: LinearFilter, needsUpdate: true});
}
export const cratersGLSL = `
vec4 hash4(uvec3 p){
  p=p*1664525u+1013904223u;
  p.x+=p.y*p.z;p.y+=p.z*p.x;p.z+=p.x*p.y;p^=p>>16u;
  p.x+=p.y*p.z;p.y+=p.z*p.x;p.z+=p.x*p.y;
  return vec4(p&65535u,(p.x>>16u)&65535u)/65535.;
}
// Slope of smooth noise over the grid, along both face axes. One texture read in place of sixteen random numbers.
uniform sampler2D noiseSlope;
vec2 hillSlope(vec2 whole,vec2 q,float seed){
  return (textureLod(noiseSlope,(mod(whole,${NOISE_CELLS}.)+q)/${NOISE_CELLS}.+seed,0.).rg-.5)*3.;
}
// tile: whole tile numbers and level. at: position inside it. metric: km along both slope axes per unit of face coordinate.
vec2 inventedSlope(vec3 tile,vec2 at,float face,mat2 metric,float pixelKm,vec2 toSun,float elevation,out float open){
  open=1.;
  vec2 slope=vec2(0.);
  float count=exp2(${FIRST}.-tile.z),unit=length(metric[0]),km=unit*${2 / 2 ** FIRST};
  mat2 shape=metric/unit;
  for(int k=${FIRST};k<=${LAST};k++,count*=2.,km*=.5){
    float seen=smoothstep(3.,14.,km/pixelKm);
    if(seen<=0.)break;
    vec2 whole=tile.xy*count;
    if(k<${FIRST + HILLS})slope+=hillSlope(whole,at*count,float(k)*.37)*${HILL_SLOPE}*seen;
    for(int pass=0;pass<(k<${DOUBLE}?2:1);pass++){
      vec2 q=at*count+float(pass)*.5;
      vec2 cell=floor(q);
      vec4 r=hash4(uvec3(uvec2(whole+cell),uint(k*16+int(face)*2+pass)));
      // Counts rise with the inverse square of size across the octaves. Some squares stay empty.
      if(r.z<.5)continue;
      float size=(r.z-.5)/.5,radius=${FILL.toFixed(2)}*mix(.34,1.,size*size);
      vec2 d=q-cell-(.5+(r.xy-.5)*(1.-${(2 * REACH).toFixed(2)}*radius));
      vec2 radial=shape*d/radius;
      float r2=dot(radial,radial);
      if(r2>=${REACH ** 2})continue;
      float x=sqrt(r2);
      // Mostly worn, shallow bowls, a few fresh ones with a sharp rim.
      float fresh=r.w*r.w*r.w,depth=mix(.07,.42,fresh),edge=mix(.45,.84,fresh);
      float bowl=x*(1.-smoothstep(edge,1.02,x)),rim=smoothstep(edge+.05,1.04,x)*(1.-smoothstep(1.02,${REACH},x));
      slope+=radial/max(x,1e-6)*(1.5*bowl-.42*rim)*depth*seen;
      // Horizon of a parabolic bowl towards the sun. The chord to the
      // opposite rim gives the rise/run without a ray march or height data.
      if(x<1. && elevation<1.4*depth+sunWidth){
        float along=dot(radial,toSun);
        float horizon=.55*depth*(sqrt(max(0.,1.-r2+along*along))+along);
        float penumbra=sunWidth+depth*min(.25,pixelKm/(radius*km));
        float shadow=1.-smoothstep(-penumbra,penumbra,elevation-horizon);
        open=min(open,1.-shadow*seen*(1.-smoothstep(.88,1.,x)));
      }
    }
  }
  return slope;
}`;
