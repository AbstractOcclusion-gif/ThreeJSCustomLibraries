// INVENTED detail, below the resolution of the real relief and as shading only: it never changes a height.
// Craters stay inside one square of a fixed grid on the cube faces, so they cannot swim or depend on the tile level.
const FIRST = 11, // grid of 2^11 squares per face: craters up to 1.3 km, under three samples of the real data
  LAST = 22, // squares of 1.6 m, for a craft close to the ground
  DOUBLE = 16, // up to here two shifted grids overlap, beyond one is enough
  FILL = 0.36, // largest radius as a share of a square
  REACH = 1.36, // a rim fades out at this many radii. FILL times REACH must stay under half a square
  HILLS = 5, // octaves of gentle ground between the craters
  GRAIN = 19, // and from here again, as the rough skin of the regolith
  HILL_SLOPE = 0.075,
  GRAIN_SLOPE = 0.034;
export const INVENTED_BELOW_KM = (2 * 1737.4 * 2 * FILL) / 2 ** FIRST;
export const cratersGLSL = `
vec4 hash4(uvec3 p){
  p=p*1664525u+1013904223u;
  p.x+=p.y*p.z;p.y+=p.z*p.x;p.z+=p.x*p.y;p^=p>>16u;
  p.x+=p.y*p.z;p.y+=p.z*p.x;p.z+=p.x*p.y;
  return vec4(p&65535u,(p.x>>16u)&65535u)/65535.;
}
// Slope of smooth noise over the grid, along both face axes.
vec2 hillSlope(vec2 whole,vec2 q,uint seed){
  vec2 cell=floor(q),f=q-cell;
  uvec2 at=uvec2(whole+cell);
  float a=hash4(uvec3(at,seed)).x,b=hash4(uvec3(at+uvec2(1u,0u),seed)).x;
  float c=hash4(uvec3(at+uvec2(0u,1u),seed)).x,d=hash4(uvec3(at+1u,seed)).x;
  vec2 s=f*f*(3.-2.*f),ds=6.*f*(1.-f);
  return ds*vec2(mix(b-a,d-c,s.y),mix(c-a,d-b,s.x));
}
// tile: whole tile numbers and level. at: position inside it. metric: km along both slope axes per unit of face coordinate.
vec2 inventedSlope(vec3 tile,vec2 at,float face,mat2 metric,float pixelKm){
  vec2 slope=vec2(0.);
  for(int k=${FIRST};k<=${LAST};k++){
    float count=exp2(float(k)-tile.z),square=2./exp2(float(k)),km=square*length(metric[0]);
    float seen=smoothstep(3.,14.,km/pixelKm);
    if(seen<=0.)break;
    vec2 whole=tile.xy*count;
    if(k<${FIRST + HILLS}||k>=${GRAIN})slope+=hillSlope(whole,at*count,uint(900+k*8+int(face)))*(k<${GRAIN}?${HILL_SLOPE}:${GRAIN_SLOPE})*seen;
    for(int pass=0;pass<(k<${DOUBLE}?2:1);pass++){
      vec2 q=at*count+float(pass)*.5;
      vec2 cell=floor(q);
      vec4 r=hash4(uvec3(uvec2(whole+cell),uint(k*16+int(face)*2+pass)));
      // Counts rise with the inverse square of size across the octaves. Some squares stay empty.
      if(r.z<.5)continue;
      float size=(r.z-.5)/.5,radius=${FILL.toFixed(2)}*mix(.34,1.,size*size);
      vec2 d=q-cell-(.5+(r.xy-.5)*(1.-${(2 * REACH).toFixed(2)}*radius));
      vec2 offset=metric*(d*square);
      float x=length(offset)/(radius*square*length(metric[0]));
      if(x>=${REACH})continue;
      // Mostly worn, shallow bowls, a few fresh ones with a sharp rim.
      float fresh=r.w*r.w*r.w,depth=mix(.07,.42,fresh),edge=mix(.45,.84,fresh);
      float bowl=x*(1.-smoothstep(edge,1.02,x)),rim=smoothstep(edge+.05,1.04,x)*(1.-smoothstep(1.02,${REACH},x));
      slope+=offset/max(length(offset),1e-6)*(1.5*bowl-.42*rim)*depth*seen;
    }
  }
  return slope;
}`;
