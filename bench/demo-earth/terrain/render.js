import {maskShader} from '../france/material.js';
import {ramp, morphGLSL} from './morph.js';
import {PerspectiveCamera, ShaderMaterial, Vector2} from 'three';
import {gradeShader} from '../../../src/camera/grade-shader.js';
import {planet} from '../planet-shader.js';
import {ViewMetric, ERROR_PX, LAST_LEVEL} from './projection.js';
import {nasaTree} from './nasa.js';
import {nativeTree} from './native.js';
import {makeProvider} from './provider.js';
import {RADIUS} from '../navigation.js';

const vertexShader = `
${morphGLSL}
varying vec3 relativePosition, surfaceNormal;
varying vec2 tileUV;
void main(){
  relativePosition=position+modelMatrix[3].xyz;
  float level=lod.y>0.?smoothstep(.34,.69,lod.y/max(.0001,length(relativePosition))):1.;
  float factor=min(smoothstep(0.,1.,lod.x),level);
  relativePosition+=coarse.xyz*(1.-factor);
  surfaceNormal=normalize(mix(parentNormal(coarse.w),normal,factor));
  tileUV=uv;
  gl_Position=projectionMatrix*viewMatrix*vec4(relativePosition,1.);
}`;
// Parent triangles span hundreds of kilometres. During low flight their
// chords can put the ocean well behind the analytic globe. Leave that
// colour and depth to the globe until a finer surface reaches sea level.
const COARSE_LEVEL = 7, BELOW_SEA_KM = 0.002;
const surfaceMask = `
${maskShader}


varying vec3 relativePosition, surfaceNormal;
varying vec2 tileUV;
uniform vec2 viewport;
uniform float patchLevel;uniform int valleyTiles[40];
uniform bool gridOn;
bool covered(ivec2 cell){
 if(cell.x<0||cell.x>=48||cell.y<0||cell.y>=20)return false;
 int mask=valleyTiles[2*cell.y+cell.x/24];
 return (mask&(1<<(cell.x%24)))!=0;
}
void clipSurface(){
 if(underFrance(relativePosition))discard;
 if(patchLevel<${COARSE_LEVEL}.&&heightKm<16.){
   vec3 point=vertical*(${RADIUS}.+heightKm)+relativePosition;
   if(dot(point,point)<${((RADIUS - BELOW_SEA_KM) ** 2).toFixed(3)})discard;
 }
 if(coreOn>.5){
   vec3 rel=relativePosition-coreOrigin;
   vec2 p=vec2(dot(rel,coreEast),dot(rel,coreSouth));
   if(coreOn>1.5){
     ivec2 cell=ivec2(floor(p/500.))+ivec2(40,12);
     if(covered(cell)){
       // Retain a narrow overlap only at open edges, never between two
       // resident pages. The local mesh already converges to the parent here.
       vec2 edge=mod(p,500.)-250.;
       ivec2 d=ivec2(sign(edge)*step(vec2(238.),abs(edge)));
       if((d.x==0||covered(cell+ivec2(d.x,0)))&&
          (d.y==0||covered(cell+ivec2(0,d.y)))&&
          (d.x*d.y==0||covered(cell+d)))discard;
     }
   }else if(max(abs(p.x),abs(p.y))<989.)discard;
 }
}
`;
const terrain = surfaceMask + `
vec3 paintTerrain(){
  clipSurface();
  float t=length(relativePosition);
  vec3 ray=relativePosition/t;
  vec3 eye=vertical*(radius+heightKm);
  // The straight edges of a terrain patch are chords. At orbital LOD
  // an ocean triangle can end kilometres below sea level. Clamp the air
  // path to the near sphere intersection, preserving all higher terrain.
  if(heightKm>16.){
    float b=dot(eye,ray);
    vec3 nearest=eye-ray*b;
    float disc=radius*radius-dot(nearest,nearest);
    if(b<0.&&disc>0.){
      float sea=heightKm*(2.*radius+heightKm)/(-b+sqrt(disc));
      t=mix(t,min(t,sea),smoothstep(16.,80.,heightKm));
    }
  }
  vec3 n=normalize(eye+ray*t);

  vec3 geo=normalize(surfaceNormal);
  if(packMix>0.&&dot(n,packUp)>.9998){
    vec2 q=packCoords(n);
    float footprint=max(length(dFdx(q)),length(dFdy(q)))*packRect.z;
    vec3 e=normalize(packEast),s=normalize(packSouth);
    vec3 tn=vec3(dot(geo,e),dot(geo,packUp),dot(geo,s));
    vec3 v=packNormal(q,tn,footprint,packWeight(q));
    geo=normalize(e*v.x+packUp*v.y+s*v.z);
  }
  float illumination=max(.0,dot(geo,sun));
  float radialLight=max(.0,dot(n,sun));
  float relief=clamp((.24+illumination)/(.24+radialLight),.31,1.9);
  float elevation=max(0.,length(eye+relativePosition)-radius);
  vec3 rel=relativePosition-coreOrigin;
  vec3 p=vec3(dot(rel,coreEast),elevation*1000.,dot(rel,coreSouth));
  // Match the root photograph, its normals and the lighting at the edge
  // of a streamed page. Hand off gradually to the full Earth material.
  float mu=dot(vertical,sun);
  vec2 q=valleyWeight>0.?packCoords(n):vec2(0.);
  float inland=valleyWeight>0.?valleyWeight*packWeight(q)*(1.-smoothstep(2.,6.,t)):0.;
  vec3 color=vec3(0.);
  if(inland<1.) color=earth(n,ray,t,elevation,mix(1.,relief,smoothstep(-.02,.16,radialLight)));
  if(inland>0.){
    vec2 root=q*packShape.z+vec2(0.,packBase);
    vec3 photo=packTap(root).rgb*.92;
    if(datedWeather) photo=seasonalPaint(photo,seasonalSurface,smoothstep(.35,.8,dot(n,geo)));
    float shade=1.;
    if(projected&&castShadows&&cloudAmount>0.){
      float w;
      float opening=lightAt(relativePosition,elevation,w);
      shade=mix(shade,.19+.81*opening,w);
    }
    vec3 local=valleySurface(photo,mu,illumination,shade,rainAt(p.x),dot(n,geo));
    color=mix(color,local,inland);
  }
  if(valleyWeight>0.)color+=districtLights(p.xz,t,mu)*valleyWeight;
  float start=0.;
  if(heightKm>atmosphereTop){
    float b=dot(eye,ray);
    vec3 closest=eye-ray*b;
    start=max(0.,-b-sqrt(max(0.,(radius+atmosphereTop)*(radius+atmosphereTop)-dot(closest,closest))));
  }
  if(inland<1.)color=mix(scatter(eye,ray,start,t,true,color),color,inland);
  p=airPoint(p,relativePosition);
  if(valleyWeight>0.)color=mix(color,valleyAir(color,p,t,mu),valleyWeight);
  else if(franceAir>0.)color=mix(color,valleyAir(color,p,t,mu),franceAir);
  else if(coreOn>.5)color=valleyAir(color,p,t,mu);
  color=foreground(color,ray,t);
  if(gridOn){
    vec2 gap=min(tileUV,1.-tileUV)/max(fwidth(tileUV),vec2(.00001));
    float edge=1.-smoothstep(.15,1.35,min(gap.x,gap.y));
    vec3 tint=mix(vec3(.05,.83,.94),vec3(1.,.51,.075),mod(patchLevel,2.));
    color=mix(color,tint,.065+.72*edge);
  }
  return color;
}`;
const fragmentShader =
  planet +
  terrain +
  gradeShader('paintTerrain()', '')
    .replace('varying vec2 vUv;', '')
    .replace('vUv-.5', 'gl_FragCoord.xy/viewport-.5');
export async function terrainView(scene, uniforms, survey) {
  const camera = new PerspectiveCamera(),
    view = new ViewMetric();
  const provider = await makeProvider(uniforms.weather.value, survey);
  const local = {
    ...uniforms,
    lod: {value: new Vector2(1, 0)},
    gridOn: {value: false},
    patchLevel: {value: 0},
    viewport: {value: new Vector2()},
  };
  const material = new ShaderMaterial({uniforms: local, vertexShader, fragmentShader, toneMapped: false});
  material.userData.depthStart = `uniform vec3 vertical,coreOrigin,coreEast,coreSouth,franceEast,franceSouth;
    uniform float heightKm,coreOn;
    ${surfaceMask}
    void main(){clipSurface();`;
  let engine,
    current = '',
    last = [];
  function choose(name, reset = false) {
    if (name === current && !reset) return;
    for (const mesh of last) mesh.removeFromParent();
    last = [];
    survey.stats.mesh = 0;
    provider.switchEngine();
    engine?.dispose();
    current = name;
    engine = (name === 'NASA' ? nasaTree : nativeTree)(provider, material);
  }
  function step(state, frame, width, height, grid) {
    const {up, km} = state;
    camera.fov = (Math.atan(frame.half) * 360) / Math.PI;
    camera.aspect = innerWidth / innerHeight;
    camera.near = Math.max(0.002, km * 0.00015);
    camera.far = km + RADIUS * 2.1;
    camera.up.copy(frame.top);
    camera.lookAt(frame.forward);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    view.set(camera, up, km, height, frame.half);
    view.inland = !!state.clearance;
    local.viewport.value.set(width, height);
    local.gridOn.value = grid;

    const start = performance.now();
    const report = engine.step(view);
    report.ms = performance.now() - start;
    const active = new Set(report.draw);
    const previous = new Set(Array.from(last, (m) => m.userData.tile.id));
    const morph = document.getElementById('morph').checked;
    let refining = 0;
    for (const mesh of last) if (!active.has(mesh)) mesh.removeFromParent();
    let level = 0,
      coarse = 0;
    for (const mesh of active) {
      const tile = mesh.userData.tile;
      ramp(mesh, previous, view.pixels, start, morph);
      if (mesh.userData.refine < 1) refining++;
      if (!mesh.parent) scene.add(mesh);
      mesh.position.copy(tile.center).sub(view.origin);
      level = Math.max(level, tile.z);
      if (tile.z < LAST_LEVEL && view.measure(tile, {}).error > ERROR_PX) coarse++;
    }
    survey.stats.mesh = report.bytes;
    survey.stats.traversal = {
      engine: current,
      generated: report.generated,
      cached: report.cached,
      queue: report.queue,
      evicted: report.evicted,
      visible: active.size,
      ms: report.ms,
    };
    survey.stats.refining = refining;
    provider.refresh(active);
    last = active;
    return {...report, coarse, level, visible: active.size};
  }
  return {
    choose,
    resetContext() {
      material.dispose();
      choose(current, true);
    },
    sync() {
      provider.sync();
      provider.pump();
    },
    step,
    camera,
    ground: (up) => provider.sample(up) * 1000,
    clearance: (up) => provider.sample(up) + 0.35,
    dispose() {
      engine?.dispose();
      material.dispose();
      provider.dispose();
    },
  };
}
