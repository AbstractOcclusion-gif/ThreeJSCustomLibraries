import {BufferAttribute, DynamicDrawUsage, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, LessDepth, Matrix3, Mesh, ShaderMaterial, Vector3, Vector4} from 'three';
import {AXES, CELLS, DATA_LEVEL, MAX_DRAWN, MORPH} from './tiles.js';
import {BOUNCE, HORIZON, N, SHADE} from './relief-math.js';
import {MOON} from './body.js';
import {cratersGLSL, createNoiseSlope} from './craters.js';
import {reflectanceGLSL} from './reflectance.js';
import {FILL} from './light.js';

const SKIRT = 0.012; // depth of the hidden border as a share of the tile's width
export const ALBEDO_FACE = 2048,
  TINT_FACE = 256; // pixels across a cube face of the colour maps
export const TRIANGLES = CELLS * CELLS * 2 + CELLS * 8;
// Per tile: centre from the camera and face; flat centre and half width; both data windows; does its data ease, ease distance, column, row; level; share of the own data at the corners.
const PER_TILE = {shares: 4, place: 4, flatCentre: 4, own: 4, parentData: 4, timing: 4, levels: 4};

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
uniform vec3 holeAxis,holeAt;
uniform vec4 holeRim;
in vec4 place,flatCentre,own,parentData,timing,shares;
in vec4 levels;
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
  vec2 within=own.yz+tileUV*own.w;
  blend=mix(mix(shares.x,shares.y,within.x),mix(shares.z,shares.w,within.x),within.y);
  if(timing.x>.5)blend=min(blend,1.-ease);
  float h=heightAt(own,tileUV);
  if(blend<1.&&own!=parentData)h=mix(heightAt(parentData,tileUV),h,blend);
  normalUp=up0+rise;
  ground=place.xyz+rise*${MOON.radius}+normalUp*(h-position.z*flatCentre.w*${(2 * MOON.radius * SKIRT).toFixed(3)});
  // A hole in the ground (hole.js). What lies inside its rim stands aside onto the rim, under the collar, and all of it
  // but the vertices next to the rim goes down under the hole's own floor. Heights and maps are untouched.
  vec3 unit=normalize(normalUp),aside=unit-holeAxis*dot(unit,holeAxis);
  float off=length(aside)*${MOON.radius};
  if(off<holeRim.x&&dot(unit,holeAxis)>0.){
    vec3 way=off>1e-3?normalize(aside):normalize(cross(holeAxis,abs(holeAxis.z)<.9?vec3(0.,0.,1.):vec3(1.,0.,0.)));
    ground=holeAt+way*holeRim.x+holeAxis*(holeRim.y-holeRim.z*step(off+holeRim.w*flatCentre.w,holeRim.x));
  }
  ownUV=vec3(own.yz+tileUV*own.w,own.x);
  parentUV=vec3(parentData.yz+tileUV*parentData.w,parentData.x);
  tile=vec4(timing.zw,levels.x,float(face));
  dataLevel=levels.y;
  gl_Position=projectionMatrix*viewMatrix*vec4(ground,1.);
}`;

// The soil: its colour, its invented craters and its grain, for the ground and for whatever has gathered dust (hole.js).
// Whoever uses it declares `uniform float sunWidth` before.
export const SOIL_GLSL = `
uniform samplerCube albedoMap,tintMap;
uniform sampler2D soilMap,rubbleMap;
uniform vec3 axisU[6],axisV[6];
uniform int model;
uniform bool colourOn,inventedOn;
${reflectanceGLSL}
${cratersGLSL}
// One repeat of a ground texture is a whole share of a cube face, so it meets itself at every tile, whatever the level.
// Returns the slope along both axes and the brightness against the average.
vec3 groundAt(sampler2D map,vec2 at,vec2 dx,vec2 dy,float repeats,float tileLevel){
  float n=exp2(repeats-tileLevel);
  // Gone before its repeats show as a pattern.
  float seen=1.-smoothstep(.015,.09,n*max(length(dx),length(dy)));
  if(seen<=0.)return vec3(0.,0.,1.);
  vec3 t=textureGrad(map,at*n,dx*n,dy*n).rgb;
  return mix(vec3(0.,0.,1.),vec3(1.-2.*t.x,2.*t.y-1.,2.*t.z),seen);
}
// at: the place in its tile; inner: 0 at the edge of a cube face. Adds to the slope, returns the brightness.
float soilGrain(vec2 at,vec2 dx,vec2 dy,float tileLevel,float inner,inout vec2 slope){
  vec3 wide=groundAt(rubbleMap,at,dx,dy,14.,tileLevel),stones=groundAt(rubbleMap,at.yx,dx.yx,dy.yx,17.,tileLevel);
  vec3 soil=groundAt(soilMap,at,dx,dy,18.,tileLevel),fine=groundAt(soilMap,at.yx,dx.yx,dy.yx,20.,tileLevel);
  float patches=smoothstep(.9,1.25,wide.z);
  slope+=inner*(wide.xy*.12+stones.yx*mix(.08,.45,patches)+soil.xy*.28+fine.yx*.4);
  return mix(1.,sqrt(wide.z*mix(1.,stones.z,mix(.35,1.,patches))*soil.z*fine.z),inner);
}
vec3 soilColour(vec3 up,float grain){
  // Chosen by hand: across the join of two cube faces the automatic level jumps and draws a hairline.
  float level=.5*log2(max(1e-12,length(dFdx(up))*length(dFdy(up))))+log2(${ALBEDO_FACE / 2}.);
  float stored=textureLod(albedoMap,up,level).r;
  return clamp(grain,.55,1.6)*(colourOn?stored*stored*.36*textureLod(tintMap,up,level-${Math.log2(ALBEDO_FACE / TINT_FACE)}.).rgb*2.:vec3(.12));
}`;
const fragmentShader = (lampsGLSL) => `
precision highp sampler2DArray;
precision highp samplerCube;
uniform sampler2DArray slopeMap,horizonMap,bounceMap;
uniform vec3 sun,earth;
uniform float exposure,earthLight,sunWidth;
uniform vec3 craft;
uniform vec4 blobs[8];
uniform float blobsOn;
uniform mat3 craftFrame;
uniform float shadowLight,bounceLight;
uniform float craftSize;
uniform bool shadowsOn,levelsOn;
in vec3 ground,normalUp;
in vec2 tileUV;
in vec3 ownUV,parentUV;
in float blend;
flat in vec4 tile;
flat in float dataLevel;
out vec4 paint;
${lampsGLSL}
${SOIL_GLSL}
vec2 slopeAt(vec3 at){return texture(slopeMap,vec3((at.xy*${N}.+.5)/${N + 1}.,at.z)).rg;}
float horizonAt(vec3 at){return texture(horizonMap,vec3((at.xy*${SHADE - 1}.+.5)/${SHADE}.,at.z)).r;}
vec4 bounceAt(vec3 at){return texture(bounceMap,vec3((at.xy*${BOUNCE.side - 1}.+.5)/${BOUNCE.side}.,at.z));}
const float FACE_EDGE=.0002; // of half a face: 350 m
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
  vec4 around=bounceAt(ownUV);
  if(blend<1.&&ownUV!=parentUV){
    slope=mix(slopeAt(parentUV),slope,blend);
    edge=mix(horizonAt(parentUV),edge,blend);
    around=mix(bounceAt(parentUV),around,blend);
  }
  float far=length(ground);
  vec3 view=-ground/far;
  float grain=1.,craterOpen=1.;
  // Invented detail cannot continue onto the next face of the cube. It fades out towards that edge.
  vec2 onFace=abs((tile.xy+tileUV)*exp2(1.-tile.z)-1.);
  float inner=smoothstep(0.,FACE_EDGE,1.-max(onFace.x,onFace.y));
  if(inventedOn){
    // Combined footprint stays invariant as the screen axes rotate.
    // Bias towards the longer axis to filter grazing angles.
    vec3 gx=dFdx(ground),gy=dFdy(ground);
    float pixelKm=.82*sqrt(dot(gx,gx)+dot(gy,gy));
    vec2 dx=dFdx(tileUV),dy=dFdy(tileUV);
    mat2 metric=mat2(dot(stepU,along),dot(stepU,across),dot(stepV,along),dot(stepV,across))*${MOON.radius};
    vec2 tangentSun=vec2(dot(sun,along),dot(sun,across));
    float run=max(.001,length(tangentSun));
    float elevation=(dot(sun,up)-dot(tangentSun,slope))/run;
    slope+=inner*inventedSlope(tile.xyz,tileUV,tile.w,metric,pixelKm,tangentSun/run,elevation,craterOpen);
    // Lunar soil from the library's gravel and rock: 3 and 13 m of fine soil, 26 and 212 m of rubble that comes in patches.
    if(pixelKm<.03)grain=soilGrain(tileUV,dx,dy,tile.z,inner,slope);
  }
  vec3 n=normalize(up-along*slope.x-across*slope.y);
  float height=asin(clamp(dot(up,sun),-1.,1.));
  float light=dot(n,sun);
  if(shadowsOn){
    float skyline=edge*${(HORIZON.high - HORIZON.low).toFixed(3)}+${HORIZON.low.toFixed(3)};
    // The sun is half a degree wide: the edge of a shadow is soft over that angle.
    light*=smoothstep(-sunWidth,sunWidth,height-skyline)*mix(1.,craterOpen,inner);
  }else light*=smoothstep(-.02,.02,height+.02);
  float phase=degrees(acos(clamp(dot(view,sun),-1.,1.)));
  vec3 albedo=soilColour(up,grain);
  float seen=max(dot(n,view),.02);
  float lit=reflectance(model,light,seen,phase);
  // No air. Shadows only receive the light that sunlit ground around them sends back, and Earth's glow on the near side.
  // The map holds what a level patch receives and what a patch gains by leaning towards the lit ground (relief-math.js).
  // That light has already been reflected once, so it carries the colour of the soil.
  vec3 lean=(around.rgb*255.-${BOUNCE.none}.)/${BOUNCE.none - 1}.;
  float returned=max(0.,around.a*around.a*dot(n,up)+dot(lean*abs(lean),n));
  // Invented, for the readable mode only: a fill from the slopes that face the sun, which keeps the relief visible.
  vec3 facing=normalize(up*.8-(sun-up*dot(sun,up)));
  float fill=shadowLight*max(${FILL.night},smoothstep(${FILL.from},${FILL.to},sin(height)))*(.45+.55*max(0.,dot(n,facing)));
  float glow=earthLight*max(0.,dot(n,earth));
  // A local shadow blocks direct sun. Keep earthlight, bounce, lamps and
  // the Readable fill independent of that visibility.
  vec3 indirect=fill+albedo*(returned*bounceLight)+glow*vec3(.8,.92,1.15);
  vec3 colour=vec3(0.);
  if(blobsOn>0.&&length(blobs[3].xyz-ground)<.09){
    // Shadow of the whale, as balls along its body.
    float open=1.;
    for(int i=0;i<8;i++){
      vec3 c=(blobs[i].xyz-ground)*1000.;
      float t=dot(c,sun),soft=.05+abs(t)*sunWidth;
      if(t>0.)open=min(open,smoothstep(blobs[i].w-soft,blobs[i].w+soft,length(c-sun*t)));
    }
    lit*=open;
  }
  if(craftSize>0.){
    // Everything here in metres.
    vec3 toCraft=(craft-ground)*1000.;
    // The craft's lamps are set for the picture, not for the sun's exposure.
    vec3 lamps=lightLocal(craftFrame*n,craftFrame*-toCraft,.15)*.3183;
    float size=craftSize*1000.,high=dot(toCraft,up);
    vec2 p=-vec2(dot(toCraft,along),dot(toCraft,across));
    float r=length(p);
    if(r<220.+high*14.){
      // Shadow of a flat disc. It softens with the length of the ray, as the sun is half a degree wide.
      float ray=high/max(dot(sun,up),.01);
      float miss=length(toCraft-sun*ray),soft=.12+ray*sunWidth;
      float open=mix(1.,smoothstep(size-soft,size+soft,miss),step(0.,ray));
      lit*=open;
    }
    colour+=albedo*lamps;
  }
  colour+=albedo*(lit+indirect)*exposure;
  if(levelsOn){
    vec2 border=min(tileUV,1.-tileUV)/max(fwidth(tileUV),vec2(1e-6));
    float line=1.-smoothstep(.3,1.4,min(border.x,border.y));
    vec3 code=.5+.5*cos(6.2832*(dataLevel/${DATA_LEVEL + 1}.+vec3(0.,.33,.67)));
    colour=mix(colour*mix(vec3(1.),code,.45),code,line*.8);
  }
  // The picture is stored in 32 bits. This noise hides its steps in smooth ground.
  paint=vec4(colour*(1.+(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)*.03),1.);
}`;

// lights: {glsl, uniforms} of the light rig that holds the craft's lamps, in the craft's axes and metres.
export function createSurface(relief, colours, lights) {
  const uniforms = {
    ...lights.uniforms,
    craftFrame: {value: new Matrix3()},
    shadowLight: {value: 0},
    bounceLight: {value: 1},
    heights: {value: relief.textures.heights},
    slopeMap: {value: relief.textures.slopeMap},
    horizonMap: {value: relief.textures.horizonMap},
    bounceMap: {value: relief.textures.bounceMap},
    albedoMap: {value: colours.albedo},
    tintMap: {value: colours.tint},
    soilMap: {value: colours.soil},
    rubbleMap: {value: colours.rubble},
    noiseSlope: {value: createNoiseSlope()},
    axisU: {value: AXES.map((a) => a.u)},
    axisV: {value: AXES.map((a) => a.v)},
    sun: {value: new Vector3(1, 0, 0)},
    earth: {value: new Vector3(1, 0, 0)},
    exposure: {value: 1},
    earthLight: {value: 0},
    sunWidth: {value: 0.0047},
    model: {value: 0},
    colourOn: {value: true},
    shadowsOn: {value: true},
    inventedOn: {value: true},
    levelsOn: {value: false},
    groundLevel: {value: 0},
    // No hole until one is made (hole.js): a rim of no width.
    holeAxis: {value: new Vector3(0, 0, 1)},
    holeAt: {value: new Vector3()},
    holeRim: {value: new Vector4()},
    craft: {value: new Vector3()},
    craftSize: {value: 0},
    blobs: {value: Array.from({length: 8}, () => new Vector4())},
    blobsOn: {value: 0},
  };
  const geometry = gridGeometry(),
    material = new ShaderMaterial({uniforms, vertexShader, fragmentShader: fragmentShader(lights.glsl), glslVersion: GLSL3, depthFunc: LessDepth}),
    mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  const a = Object.fromEntries(Object.keys(PER_TILE).map((k) => [k, geometry.attributes[k]]));
  // Every tile of the picture is filled in once. Each pass then shows the ones it needs.
  const staged = Object.fromEntries(Object.entries(PER_TILE).map(([k, size]) => [k, new Float32Array(MAX_DRAWN * size)]));
  const put = (name, i, a, b, c, d) => {
    const at = i * 4,
      to = staged[name];
    to[at] = a;
    to[at + 1] = b;
    to[at + 2] = c;
    to[at + 3] = d;
  };
  // Which part of a stored tile a drawn tile shows.
  const window = (name, i, t, {layer, at: [, z, x, y]}) => {
    const s = 2 ** (z - t.z);
    put(name, i, layer, t.x * s - x, t.y * s - y, s);
  };
  return {
    mesh,
    uniforms,
    // fades: of a second view, see relief.assign.
    update(drawn, eye, now, fades, support) {
      relief.assign(drawn, now, (t, i, own, parent, corners, eases) => {
        put('place', i, t.centre.x - eye.x, t.centre.y - eye.y, t.centre.z - eye.z, t.f);
        put('flatCentre', i, t.flat.x, t.flat.y, t.flat.z, t.half);
        window('own', i, t, own);
        window('parentData', i, t, parent);
        put('timing', i, +eases, Math.min(t.ease, 1e9), t.x, t.y);
        put('levels', i, t.z, own.at[1], 0, 0);
        if (corners) put('shares', i, corners[0].share, corners[1].share, corners[2].share, corners[3].share);
        else put('shares', i, 1, 1, 1, 1);
      }, fades, support);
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
      uniforms.noiseSlope.value.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
