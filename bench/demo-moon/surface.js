import {BufferAttribute, DynamicDrawUsage, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, LessDepth, Mesh, ShaderMaterial, Vector3, Vector4} from 'three';
import {AXES, CELLS, DATA_LEVEL, MAX_DRAWN, MORPH} from './tiles.js';
import {HORIZON, N, SHADE} from './relief-math.js';
import {MOON} from './body.js';
import {cratersGLSL} from './craters.js';
import {reflectanceGLSL} from './reflectance.js';

const SKIRT = 0.012; // depth of the hidden border as a share of the tile's width
export const ALBEDO_FACE = 2048,
  TINT_FACE = 256; // pixels across a cube face of the colour maps
export const TRIANGLES = CELLS * CELLS * 2 + CELLS * 8;
// Per tile: centre from the camera and face; flat centre and half width; both data windows; fade, ease distance, column, row; level.
const PER_TILE = {place: 4, flatCentre: 4, own: 4, parentData: 4, timing: 4, levels: 2};

function gridGeometry() {
  const geometry = new InstancedBufferGeometry(),
    row = CELLS + 1,
    points = [],
    index = [];
  for (let j = 0; j <= CELLS; j++) for (let i = 0; i <= CELLS; i++) points.push(i, j, 0);
  for (let j = 0; j < CELLS; j++)
    for (let i = 0; i < CELLS; i++) {
      const a = i + j * row;
      index.push(a, a + 1, a + row, a + row, a + 1, a + row + 1);
    }
  const edges = [(i) => [i, 0], (i) => [CELLS, i], (i) => [CELLS - i, CELLS], (i) => [0, CELLS - i]];
  for (const edge of edges)
    for (let i = 0; i <= CELLS; i++) {
      const [x, y] = edge(i),
        low = points.length / 3;
      points.push(x, y, 1);
      if (i < CELLS) {
        const [p, q] = edge(i + 1),
          a = x + y * row,
          b = p + q * row;
        index.push(a, low, b, b, low, low + 1);
      }
    }
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  geometry.setIndex(index);
  for (const [name, size] of Object.entries(PER_TILE))
    geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(MAX_DRAWN * size), size).setUsage(DynamicDrawUsage));
  geometry.instanceCount = 0;
  return geometry;
}

const vertexShader = `
precision highp isampler2DArray;
uniform isampler2DArray heights;
uniform vec3 axisU[6],axisV[6];
uniform float groundLevel;
in vec4 place,flatCentre,own,parentData,timing;
in vec2 levels;
out vec3 ground,normalUp;
out vec2 tileUV;
out vec3 ownUV,parentUV;
out float blend;
flat out vec4 tile;
flat out float dataLevel;
float heightAt(vec4 window,vec2 uv){
  vec2 p=clamp((window.yz+uv*window.w)*${N}.,0.,${N}.);
  ivec2 i=min(ivec2(p),ivec2(${N - 1}));
  vec2 f=p-vec2(i);
  int l=int(window.x+.5);
  float a=float(texelFetch(heights,ivec3(i,l),0).r),b=float(texelFetch(heights,ivec3(i+ivec2(1,0),l),0).r);
  float c=float(texelFetch(heights,ivec3(i+ivec2(0,1),l),0).r),d=float(texelFetch(heights,ivec3(i+1,l),0).r);
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y)*.0005;
}
void main(){
  int face=int(place.w+.5);
  vec3 up0=normalize(flatCentre.xyz);
  float reach0=length(flatCentre.xyz);
  // Offsets from the tile's own centre keep millimetres where absolute positions would lose 12 cm.
  vec2 grid=position.xy;
  vec3 rise;
  #define ON_SPHERE(g) {vec2 o=(g/${CELLS / 2}.-1.)*flatCentre.w;vec3 d=o.x*axisU[face]+o.y*axisV[face];float l=length(flatCentre.xyz+d);rise=(d-up0*((2.*dot(flatCentre.xyz,d)+dot(d,d))/(l+reach0)))/l;}
  ON_SPHERE(grid)
  float away=length(place.xyz+rise*${MOON.radius}+(up0+rise)*groundLevel);
  float ease=smoothstep(${MORPH[0]},${MORPH[1]},away/timing.y);
  // Odd points slide onto their even neighbours, which are the points of the parent tile.
  grid-=mod(grid,2.)*ease;
  ON_SPHERE(grid)
  tileUV=grid/${CELLS}.;
  blend=min(timing.x,1.-ease);
  float h=heightAt(own,tileUV);
  if(blend<1.&&own!=parentData)h=mix(heightAt(parentData,tileUV),h,blend);
  normalUp=up0+rise;
  ground=place.xyz+rise*${MOON.radius}+normalUp*(h-position.z*flatCentre.w*${(2 * MOON.radius * SKIRT).toFixed(3)});
  ownUV=vec3(own.yz+tileUV*own.w,own.x);
  parentUV=vec3(parentData.yz+tileUV*parentData.w,parentData.x);
  tile=vec4(timing.zw,levels.x,float(face));
  dataLevel=levels.y;
  gl_Position=projectionMatrix*viewMatrix*vec4(ground,1.);
}`;

const fragmentShader = `
precision highp sampler2DArray;
precision highp samplerCube;
uniform sampler2DArray slopeMap,horizonMap;
uniform samplerCube albedoMap,tintMap;
uniform vec3 axisU[6],axisV[6],sun,earth;
uniform float exposure,earthLight,sunWidth,contrast;
uniform int model;
uniform vec3 craft;
uniform vec4 blobs[8];
uniform float blobsOn;
uniform float craftSize,craftGlow,dustPower,dustTime;
uniform bool colourOn,shadowsOn,inventedOn,levelsOn;
in vec3 ground,normalUp;
in vec2 tileUV;
in vec3 ownUV,parentUV;
in float blend;
flat in vec4 tile;
flat in float dataLevel;
out vec4 paint;
${reflectanceGLSL}
${cratersGLSL}
vec2 slopeAt(vec3 at){return texture(slopeMap,vec3((at.xy*${N}.+.5)/${N + 1}.,at.z)).rg;}
float horizonAt(vec3 at){return texture(horizonMap,vec3((at.xy*${SHADE - 1}.+.5)/${SHADE}.,at.z)).r;}
// Streaks that run outwards from the craft: noise over the angle and the distance, moving along the distance.
float streaks(vec2 p,float r,float ways,float speed,uint seed){
  float a=(atan(p.y,p.x)*.15915494+.5)*ways,t=r*.11-dustTime*speed+4096.;
  float i=floor(a),j=floor(t);
  vec2 f=vec2(a-i,t-j);
  f*=f*(3.-2.*f);
  uint n=uint(ways),x=uint(i)%n,y=(x+1u)%n,k=uint(j);
  return mix(mix(hash4(uvec3(x,k,seed)).x,hash4(uvec3(y,k,seed)).x,f.x),mix(hash4(uvec3(x,k+1u,seed)).x,hash4(uvec3(y,k+1u,seed)).x,f.x),f.y);
}
void main(){
  vec3 up=normalize(normalUp);
  int face=int(tile.w+.5);
  vec3 u=axisU[face],v=axisV[face];
  float reach=1./dot(up,cross(u,v));
  // The frame in which relief-math.js measured the slopes.
  vec3 stepU=(u-up*dot(up,u))/reach,stepV=(v-up*dot(up,v))/reach;
  vec3 along=normalize(stepU),across=cross(up,along);
  vec2 slope=slopeAt(ownUV);
  float edge=horizonAt(ownUV);
  if(blend<1.&&ownUV!=parentUV){
    slope=mix(slopeAt(parentUV),slope,blend);
    edge=mix(horizonAt(parentUV),edge,blend);
  }
  float far=length(ground);
  vec3 view=-ground/far;
  if(inventedOn){
    float pixelKm=max(length(dFdx(ground)),length(dFdy(ground)));
    mat2 metric=mat2(dot(stepU,along),dot(stepU,across),dot(stepV,along),dot(stepV,across))*${MOON.radius};
    slope+=inventedSlope(tile.xyz,tileUV,tile.w,metric,pixelKm);
  }
  vec3 n=normalize(up-along*slope.x-across*slope.y);
  float height=asin(clamp(dot(up,sun),-1.,1.));
  float light=dot(n,sun);
  if(shadowsOn){
    float skyline=edge*${(HORIZON.high - HORIZON.low).toFixed(3)}+${HORIZON.low.toFixed(3)};
    // The sun is half a degree wide: the edge of a shadow is soft over that angle.
    light*=smoothstep(-sunWidth,sunWidth,height-skyline);
  }else light*=smoothstep(-.02,.02,height+.02);
  float phase=degrees(acos(clamp(dot(view,sun),-1.,1.)));
  // Chosen by hand: across the join of two cube faces the automatic level jumps and draws a hairline.
  float level=.5*log2(max(1e-12,length(dFdx(up))*length(dFdy(up))))+log2(${ALBEDO_FACE / 2}.);
  float stored=textureLod(albedoMap,up,level).r;
  vec3 albedo=colourOn?stored*stored*.36*textureLod(tintMap,up,level-${Math.log2(ALBEDO_FACE / TINT_FACE)}.).rgb*2.:vec3(.12);
  float seen=max(dot(n,view),.02);
  float lit=reflectance(model,light,seen,phase);
  // No air. Shadows only receive light from nearby sunlit ground, and Earth's glow on the near side.
  float bounce=.004*smoothstep(-.05,.3,sin(height));
  float glow=earthLight*max(0.,dot(n,earth));
  vec3 colour=albedo*(lit+bounce+glow*vec3(.8,.92,1.15))*exposure;
  if(blobsOn>0.&&length(blobs[3].xyz-ground)<.09){
    // Shadow of the whale, as balls along its body.
    float open=1.;
    for(int i=0;i<8;i++){
      vec3 c=(blobs[i].xyz-ground)*1000.;
      float t=dot(c,sun),soft=.05+abs(t)*sunWidth;
      if(t>0.)open=min(open,smoothstep(blobs[i].w-soft,blobs[i].w+soft,length(c-sun*t)));
    }
    colour*=mix(.03,1.,open);
  }
  if(craftSize>0.){
    // Everything here in metres.
    vec3 toCraft=(craft-ground)*1000.;
    float size=craftSize*1000.,high=dot(toCraft,up);
    vec2 p=-vec2(dot(toCraft,along),dot(toCraft,across));
    float r=length(p);
    if(r<220.+high*14.){
      // Shadow of a flat disc. It softens with the length of the ray, as the sun is half a degree wide.
      float ray=high/max(dot(sun,up),.01);
      float miss=length(toCraft-sun*ray),soft=.12+ray*sunWidth;
      float open=mix(1.,smoothstep(size-soft,size+soft,miss),step(0.,ray));
      colour*=mix(.03,1.,open);
      vec3 glow=vec3(.1,.75,1.)*craftGlow*.3*exp(-r*r/(size*size*1.7))/(1.+high*high*.02);
      colour+=albedo*glow*exposure*3.;
      if(dustPower>0.){
        float sheet=.62*streaks(p,r,72.,2.3,71u)+.38*streaks(p,r,190.,3.4,72u);
        float reach=16.+58.*dustPower;
        float veil=dustPower*smoothstep(1.,size*.95,r)*exp(-r/reach)*smoothstep(.22,.8,sheet)*1.7;
        // The sheet hides the ground under it. It is lit like level ground, and the craft shades it.
        vec3 cloud=albedo*1.45*(reflectance(model,max(0.,dot(up,sun))*step(.001,light),max(dot(up,view),.25),phase)+bounce+glow)*mix(.22,1.,open)*exposure;
        colour=mix(colour,cloud,min(.93,veil));
      }
    }
  }
  // High-contrast lunar look: no air ever lifts the dark parts.
  colour=pow(1.-exp(-colour),vec3(contrast));
  if(levelsOn){
    vec2 border=min(tileUV,1.-tileUV)/max(fwidth(tileUV),vec2(1e-6));
    float line=1.-smoothstep(.3,1.4,min(border.x,border.y));
    vec3 code=.5+.5*cos(6.2832*(dataLevel/${DATA_LEVEL + 1}.+vec3(0.,.33,.67)));
    colour=mix(colour*mix(vec3(1.),code,.45),code,line*.8);
  }
  paint=vec4(pow(colour,vec3(1./2.2)),1.);
}`;

export function createSurface(relief, colours) {
  const uniforms = {
    heights: {value: relief.textures.heights},
    slopeMap: {value: relief.textures.slopeMap},
    horizonMap: {value: relief.textures.horizonMap},
    albedoMap: {value: colours.albedo},
    tintMap: {value: colours.tint},
    axisU: {value: AXES.map((a) => a.u)},
    axisV: {value: AXES.map((a) => a.v)},
    sun: {value: new Vector3(1, 0, 0)},
    earth: {value: new Vector3(1, 0, 0)},
    exposure: {value: 1},
    earthLight: {value: 0},
    sunWidth: {value: 0.0047},
    contrast: {value: 1.45},
    model: {value: 0},
    colourOn: {value: true},
    shadowsOn: {value: true},
    inventedOn: {value: true},
    levelsOn: {value: false},
    groundLevel: {value: 0},
    craft: {value: new Vector3()},
    craftSize: {value: 0},
    blobs: {value: Array.from({length: 8}, () => new Vector4())},
    blobsOn: {value: 0},
    craftGlow: {value: 0},
    dustPower: {value: 0},
    dustTime: {value: 0},
  };
  const geometry = gridGeometry(),
    material = new ShaderMaterial({uniforms, vertexShader, fragmentShader, glslVersion: GLSL3, depthFunc: LessDepth}),
    mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  const a = Object.fromEntries(Object.keys(PER_TILE).map((k) => [k, geometry.attributes[k]]));
  // Every tile of the picture is filled in once. Each pass then shows the ones it needs.
  const staged = Object.fromEntries(Object.entries(PER_TILE).map(([k, size]) => [k, new Float32Array(MAX_DRAWN * size)]));
  const put = (name, i, ...values) => staged[name].set(values, i * PER_TILE[name]);
  return {
    mesh,
    uniforms,
    update(drawn, eye, now) {
      relief.assign(drawn, now, (t, i, own, parent, fade, entry) => {
        put('place', i, t.centre.x - eye.x, t.centre.y - eye.y, t.centre.z - eye.z, t.f);
        put('flatCentre', i, t.flat.x, t.flat.y, t.flat.z, t.half);
        put('own', i, ...own);
        put('parentData', i, ...parent);
        put('timing', i, fade, Math.min(t.ease, 1e9), t.x, t.y);
        put('levels', i, t.z, entry.at[1]);
      });
    },
    show(drawn, wanted = () => true) {
      let count = 0;
      drawn.forEach((t, i) => {
        if (!wanted(t)) return;
        for (const name in a) {
          const size = PER_TILE[name],
            from = staged[name],
            to = a[name].array;
          for (let k = 0; k < size; k++) to[count * size + k] = from[i * size + k];
        }
        count++;
      });
      for (const attribute of Object.values(a)) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, count * attribute.itemSize);
        attribute.needsUpdate = true;
      }
      geometry.instanceCount = count;
      return count;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
