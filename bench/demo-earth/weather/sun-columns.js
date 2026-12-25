import {lightCache} from './light-cache.js';
import {flybyDensity, localCut, localWeight} from './flyby-field.js';
import {detail22} from './volume.js';
import {COLUMN_ZOOM, GRID_SUN, SIDE_KM, lightBasis, visibilityGLSL} from './transmission.js';
import {Mesh, PlaneGeometry, Scene, ShaderMaterial, WebGLRenderTarget} from 'three';
import {RADIUS} from '../navigation.js';
import {cubeSampling} from './sampling.js';
import {weatherVariation} from './variation.js';
import {profileGLSL} from './profile.js';

// The air that makes shafts visible: Flyby 17's medium (demo-flyby/light.js), in
// kilometres. It is even up to its base and thins out above.
export const AIR = {reachKm: '9.'};
export const AIR_TWEAKS = Object.freeze({
  terrainAir: true,
  density: 0.049,
  baseKm: 0.49,
  scaleKm: 0.9,
  anisotropy: 0.51,
  day: 4.7, // strength of the sun in the air, by day and at dusk
  dusk: 7,
  shade: 0.8, // how much shaded air darkens what is behind it
  forward: 0.08, // share of the glow in a narrow beam straight towards the sun
  lowSunRays: 0.8, // screen rays once the sun is too low for the shafts in the air
});
// Haze and dust throw most of their light forward: the lobe that makes a shaft blaze
// when the eye looks up it.
const FORWARD_G = 0.85;

// Shared by the globe and by both detailed terrain materials.
export const airGLSL = `
uniform vec4 airMedium;
uniform vec4 airSun; // strength, shade, dusk, forward share
// What the air along the ray takes from the light behind it.
float sunAir(vec3 ray,float km){
 float end=heightKm+km*dot(vertical,ray);
 float path=km*layerMean((airMedium.y-heightKm)/airMedium.z,(airMedium.y-end)/airMedium.z);
 float weight=(1.-smoothstep(16.,27.,heightKm))*smoothstep(.004,.012,abs(vertical.z));
 return weight*(1.-exp(-airMedium.x*path));
}
// Shafts need both parts: sunlit air glows, mostly towards the sun, and
// shaded air only dims what is behind it.
float airPhase(float g,float cosine){
 return (1.-g*g)/(12.566*pow(1.+g*g-2.*g*cosine,1.5));
}
vec3 litAir(vec3 color,vec3 ray,float mu,float air,float open,vec3 beam){
 air*=smoothstep(${GRID_SUN.gone},${GRID_SUN.full},mu);
 float cosine=dot(ray,sun);
 float phase=mix(airPhase(airMedium.w,cosine),airPhase(${FORWARD_G},cosine),airSun.w);
 color*=1.-airSun.y*air*(1.-open);
 // One direction of light has one phase, so the lit share is the whole integral.
 // Flyby's gold at dusk, the light that its fog banks catch as well.
 vec3 tint=mix(vec3(1.),vec3(1.,.66,.36),airSun.z);
 return color+beam*tint*(airSun.x*phase*air*open);
}
`;

// An orthographic grid of parallel sun paths. Coordinates are kilometres
// on the local tangent plane. Pack transmission at four heights into RGBA.
export const lightSteps = [8, 9, 10, 11, 12, 14, 16];
export function useShafts(enabled, km, cosine, latitudeZ, storm) {
  return Boolean(enabled && !storm && km < 27 && cosine > GRID_SUN.gone && Math.abs(latitudeZ) > 0.004);
}
const fragmentShader = (source) => `
varying vec2 vUv;
uniform float homeCover;
uniform highp sampler3D tower,eddy;
uniform highp sampler2DArray weatherCube;
uniform bool followColumn;
uniform vec3 sun,vertical,site;uniform float heightKm;
uniform vec4 weatherTime,nearCover;
const float radius=${RADIUS}.;
${lightBasis}
${cubeSampling}
${profileGLSL}
${weatherVariation}
${detail22}
${flybyDensity(source)}
void main(){
 vec3 east,north;vec2 slope;
 lightFrame(east,north,slope);
 vec2 grid=vUv-.5;
 if(columnZoom>1.){
   grid.x=fract(2.*vUv.x)-.5;
   if(vUv.x>.5)grid/=columnZoom;
 }
 // Undo the lookup offset once. The fixed marine transect already
 // supplies its own anchor and adjusts the local sample below.
 vec2 p=(grid-(followColumn?vec2(0.):columnShift))*sunSpan;
 float cover=homeCover;
 vec2 centre=vec2(0.),shift=vec2(0.);
 gl_FragColor=vec4(1.);
 // Unified columns read the actual intercept at each height. Only
 // the old single-chart path needs a preliminary sample at 2 km.
 if(!unified22){
   vec3 n=normalize(vertical*radius+east*p.x+north*p.y);
   float pole=sign(vertical.z);
   vec2 speed=flow22(n);
   if(homeCover<0.)cover=mix(blendCloud(n,speed).x,nearCover.x,1.-smoothstep(18.,52.,length(n-site)*radius));
   if(cover<.015)return;
   centre=plane(n,pole)-windAt(n,speed,pole)*clockSeconds*.001;
   shift=windAt(n,slope,pole);
 }
 vec4 path=vec4(0.);
 float opacity=0.;
 float dz=(lowBand.y-lowBand.x)/8.;
 for(int i=0;i<8;i++){
   float h=1.-(float(i)+.5)/8.;
   float z=mix(lowBand.x,lowBand.y,h);
   vec2 q=p+slope*(z-referenceKm);
   float portion=1.;
   if(fly17||followColumn){
     vec2 cameraFrame=q-(followColumn?columnShift*sunSpan:vec2(0.));
     vec3 offset=east*cameraFrame.x+north*cameraFrame.y;
     // Use the range from the centre of the transect at cloud height
     // for the sunlight field. Camera distance only selects view detail.
     float d=followColumn?length(vec3(q,z-referenceKm)):length(vec3(q,z-heightKm));
     portion=mix(1.,smoothstep(8.4,11.9,d),followColumn?1.:${localWeight});
     if(portion<1.)opacity+=(1.-portion)*5.93*flyMass(offset,z*1000.,d*1000.);
   }
   // The overlap still integrates both paths. A fully local sample
   // has no contribution from the distant tower, its wind or its cover.
   vec4 cell;
   float level=1.;
   if(portion>0.){
     if(unified22){
       vec3 axis=normalize(vertical*radius+east*q.x+north*q.y);
       vec2 localFlow=flow22(axis);
       cell=field22(axis,localFlow);
       level=h*crownScale(cell);
       if(level<1.&&homeCover<0.)cover=mix(blendCloud(axis,localFlow).x,nearCover.x,1.-smoothstep(18.,52.,length(axis-site)*radius));
     }else{
       cell=regionalCells(centre+shift*(z-referenceKm));
       level=h*crownScale(cell);
     }
   }
   if(level<1.){
     if(unified22){
       vec3 pos=vec3(cell.xy+.5,level);
       vec4 source=textureLod(tower,pos,0.),detail;
       opacity+=portion*mass22(pos,level,cellCut(cover,cell),0.,source,detail)*smoothstep(.02,.23,cover);
     }else{
       float density=textureLod(tower,vec3(cell.xy+.5,level),0.).r-cellCut(cover,cell);
       opacity+=smoothstep(-.044,.10,density)*(1.-smoothstep(.88,1.,level));
     }
   }
   if((i%2)==1){
     path=vec4(opacity,path.xyz);
     // At tau > 6.25 the RGBA8 transmission rounds to zero. Extinction
     // only increases below this pair. Preserve every higher channel.
     if(unified22&&opacity*dz*2.7>6.25*max(.18,dot(sun,vertical))){
       if(i==1)path=vec4(opacity);
       if(i==3)path=vec4(vec3(opacity),path.y);
       if(i==5)path=vec4(opacity,path.xyz);
       break;
     }
   }
 }
 gl_FragColor=mix(vec4(1.),exp(-path*dz*2.7/max(.18,dot(sun,vertical))),unified22?1.:smoothstep(.02,.23,cover));
}`;

// Retain some near-eye bias while covering several projected gaps farther
// along a low ray. Fade back to quadratic on steep rays through thin air.
const LINEAR_SHARE = .65, SLOPE_FADE = [.25, .65];
export const shaftGLSL = `
${lightBasis}
${visibilityGLSL}
uniform sampler2D sunColumns;
uniform int airSteps;
uniform float terrainAir;
uniform bool shaftsOn;
uniform vec4 airMedium;
// Share of the air along a ray that the sun reaches, weighted by its density.
// A mean between 0 and 1 filters and reprojects better than radiance does.
// globe.js applies the amount of air, the phase and the colour.
float integrateSun(vec3 ray,float limit,float noise){
 vec3 east,north;vec2 slope;
 lightFrame(east,north,slope);
 float mu=dot(ray,vertical);
 limit=min(limit,${AIR.reachKm});
 vec2 slopeRay=vec2(dot(ray,east),dot(ray,north))-slope*mu;
 vec2 uv0=columnShift+slope*(referenceKm-heightKm)/sunSpan;
 float total=0.,openPath=0.;
 float strideMix=${LINEAR_SHARE}*terrainAir*(1.-smoothstep(${SLOPE_FADE.join(',')},abs(mu)));
 for(int i=0;i<16;i++){
   if(i>=airSteps)break;
   // t/limit mixes x² and x. Include half its derivative in the normalised weight.
   float x=(float(i)+noise)/float(airSteps);
   float t=limit*x*mix(x,1.,strideMix);
   float z=max(0.,heightKm+mu*t+(1.-mu*mu)*t*t/(2.*radius));
   float weight=mix(x,.5,strideMix)*exp(-max(0.,z-airMedium.y)/airMedium.z-t*airMedium.x);
   float lit=1.;
   if(z<lowBand.y){
     vec2 uv=uv0+slopeRay*(t/sunSpan);
     float edge=max(abs(uv.x),abs(uv.y));
     lit=mix(1.,transmissionAt(columnPaths(sunColumns,uv,false),z),1.-smoothstep(.38,.5,edge));
   }
   // Inside the flight grid, use the same slanted sun path as the
   // receiver below. The legacy Flyby ranks assume two fixed sun angles.
   // Keep those ranks for the reference switch and the marine transect.
   float near=fly17?(1.-terrainAir)*(1.-smoothstep(8.4,11.9,t))*${localWeight}:0.;
   if(near>0.)lit=mix(lit,localSun(ray*t,z),near);
   total+=lit*weight;
   openPath+=weight;
 }
 return total/max(openPath,1.e-6);
}
`;
const resolution = [152, 168, 184, 200, 224, 240, 256];
export function sunColumns(uniforms, camera, source) {
  const map = new WebGLRenderTarget(1, 1, {depthBuffer: false});
  const scene = new Scene();
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: fragmentShader(source),
    depthTest: false,
    depthWrite: false,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);
  const cache = lightCache(uniforms.columnShift.value);
  // Three consumes these wrappers at draw time. Never replace the live
  // aircraft fields or allocate a new uniform table on every refresh.
  const tracked = {
    ...uniforms,
    vertical: {value: null},
    amount: {value: 0},
    cut: {value: 0},
    regimeNear: {value: uniforms.regimeNear.value.clone()},
  };
  return {
    texture: map.texture,
    invalidate: cache.invalidate,
    draw(renderer, level, replay, dt, scale, atlas, anchor) {
      const size = Math.round(resolution[level] * scale);
      const refresh = cache.refresh(uniforms, size, replay, dt);
      if (uniforms.followColumn.value) {
        // Centre the map on the regional origin even as the camera moves.
        const eye = uniforms.eye17.value;
        uniforms.columnShift.value.set(eye.x, -eye.y).multiplyScalar(1 / (1000 * SIDE_KM));
      }
      if (!refresh) return false;
      if (uniforms.followColumn.value) {
        const cover = atlas.tracedLow(anchor);
        // Keep these four values private to the grid. The flight readout
        // and view samples still belong to the aircraft.
        tracked.vertical.value = anchor;
        tracked.amount.value = cover;
        tracked.cut.value = localCut(cover);
        tracked.regimeNear.value.fromArray(atlas.regime(anchor));
        material.uniforms = tracked;
      } else material.uniforms = uniforms;
      const fine = uniforms.fly17.value && !uniforms.followColumn.value;
      uniforms.columnZoom.value = fine ? COLUMN_ZOOM : 1;
      map.setSize(fine ? 2 * size : size, size);
      const target = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(map);
        renderer.render(scene, camera);
      } catch (error) {
        cache.invalidate();
        throw error;
      } finally {
        renderer.setRenderTarget(target);
      }
      return true;
    },
    dispose() {
      cache.invalidate();
      quad.geometry.dispose();
      material.dispose();
      map.dispose();
    },
  };
}
