import {createStreets, streetGLSL, streetCapacity} from './street-lights.js';
import {lightRigGLSL} from '../../src/lighting/index.js';
import {directLightGLSL} from './direct-light.js';
import {makeSeabed, bedBounds, floorInspection} from './seabed.js';
import {beachGLSL} from './beach.js';
import {createOverhead} from './overhead.js';
import {admitLonePlants, rootHeight} from './cover.js';
import {reliefBounds, stoneGLSL} from './relief.js';
import {createUnderstory} from './understory.js';
import {showerSurface} from './shower-shader.js';
import {bankShader} from './bank-shader.js';
import {createLandmarks} from './landmarks.js';
import * as T from 'three';
import {createTerrainClipmap} from '../../src/terrain/clipmap.js';
import {createForest} from './forest.js';
import {createSurf} from './surf.js';
import {loadCoast} from './coast.js';
import {shelfField} from './waterline.js';
import {createBuildings} from './buildings.js';
import {gradeStrip, createMarkings} from './airfield.js';
import {createVillage} from './village.js';
import {noGroundDetailGLSL} from './ground-detail.js';

const RINGS = {levels: 8, cells: 64, cellSize: 6, snapCells: 4, normalDetail: 1, skySamples: 0};
// A road cut needs cells well under a carriageway width, and enough of them
// that the two carved rings reach about 150 m from the aircraft. Two more
// rings keep the same reach, and the small inner rings then move often enough
// at flight speed that several may have to follow the aircraft in one frame.
const ROAD_RINGS = {...RINGS, levels: 10, cells: 96, cellSize: 1.5};
const RING_MOVES = {surveyed: 1, roads: 3};
const vertexShader = `
#ifdef SURVEY_RELIEF
attribute vec3 color;
varying float riser;
#endif
attribute float terrainCoarse;
uniform vec4 terrainMorph;
varying vec3 site,slope;
void main(){
 site=(modelMatrix*vec4(position,1.)).xyz;
 vec2 d=abs(site.xz-terrainMorph.xy);
 site.y=mix(site.y,terrainCoarse,smoothstep(terrainMorph.z,terrainMorph.w,max(d.x,d.y)));
 slope=normal;
 #ifdef SURVEY_RELIEF
 riser=color.r;
 #endif
 gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
}`;

// Land and village see the same cached cloud coverage, solar/lunar direction,
// exposure and storm front as the sea. Use the actual height of each surface.
const makeLighting = (local) => `
${local ? showerSurface : ''}
${bankShader}
uniform vec3 uSkySun,uMoonDir,seaHorizon;
uniform vec4 flightLight,stormFront;
uniform vec2 flightWind;
uniform float dusk,lightning,moonBeam;
#define seaLight fogLight
${directLightGLSL}
${lightRigGLSL(streetCapacity)}
${streetGLSL}
vec3 illuminate(vec3 p,vec3 n,vec3 base,vec3 emission){
 float sun=flightLight.w;
 vec3 light= sun>.5?uSkySun:uMoonDir;
 vec2 proj=light.xz*max(0.,520.-p.y)/max(.08,light.y);
 float lit=cloudBeam((p.xz+proj-flightWind)/8960.+.5,flightLight.xyz);
 float direct=castLight(p,n);
 lit*=direct;
 float facing=max(0.,dot(n,light));
 float beam=facing*lit*smoothstep(.01,.13,light.y)*(1.-stormFront.x*.92);
 vec3 gold=mix(vec3(1.42,1.34,1.18),vec3(2.15,1.04,.47),dusk);
 vec3 ambient=mix(vec3(.47,.53,.67),vec3(.40,.35,.37),dusk);
 ${
   local
     ? `
 float shade=showerShade(p.xz);
 ambient*=mix(vec3(1.),vec3(.39,.55,.72),shade);
 beam*=1.-.94*shade;`
     : ''
 }
 vec3 day=ambient*(1.-.6*stormFront.x)+gold*beam;
 vec3 night=vec3(.047,.075,.16)*(.5+beam*moonBeam);
 vec3 col=base*mix(night,day,sun)+emission*(1.-sun)+lightning*base;
 ${
   local
     ? `if(stormHit.w>0.) {
   float litSide=max(0.,dot(n,normalize(stormHit.xyz+vec3(0.,135.,0.)-p)));
   col+=vec3(.58,.86,1.35)*base*strikeLight(p)*(.52+1.6*litSide);
 }`
     : ''
 }
 float range=distance(p,cameraPosition);
 if(lampPools && uRigCount>0 && range<185.)col+=base*lampIrradiance(p,n);
 ${
   local
     ? `if(stormFX.z>.5 && range<235.){
    float film=wetAt(p.xz)*(1.-smoothstep(145.,235.,range));
    float face=smoothstep(.15,.94,n.y);
    col*=1.-film*(.13+.14*face);
    if(face*film>.01){
      vec3 V=normalize(cameraPosition-p);
      float rim=1.-clamp(dot(n,V),0.,1.);
      float spark=pow(max(0.,dot(reflect(-V,n),uSkySun)),58.);
      spark*=guardGlints?lit*sun*smoothstep(.01,.13,uSkySun.y)*step(.001,facing)*(1.-stormFront.x*.92):direct;
      vec3 sky=mix(vec3(.012,.024,.056),vec3(.105,.162,.237),sun);
      col+=film*face*(sky*rim*rim+.17*gold*spark*(1.-showerShade(p.xz)));
    }
 }`
     : ''
 }
 float haze=1.-exp(-range*(.000063+stormFront.y))*(1.-smoothstep(10000.,19400.,range));
 vec3 mist=mix(seaHorizon,vec3(.044,.075,.137)*mix(.2,1.,sun),stormFront.z);
 return bankColour(mix(col,mist,haze),cameraPosition,p-cameraPosition);
}
`;
export const lighting = makeLighting(false);
const terrainShader = (networks, colours, lighting, detail) => `
varying vec3 site,slope;
uniform sampler2D regionPhoto,bayPhoto;
${colours ? 'uniform bool trueColours;uniform sampler2D harbourPhoto;' : ''}
${shelfField}
${floorInspection}
${lighting}
${detail?.glsl ?? noGroundDetailGLSL}
${detail?.uniforms?.groundWeights ? beachGLSL : ''}
${networks?.glsl ?? ''}
${detail?.relief ? stoneGLSL : ''}
void main(){
 // The imagery includes the sea. In deep troughs a submerged triangle can
 // otherwise draw the photographed surface above the moving one.
 bool underwater=site.y<=0. && shoreField(site.xz).x>0.;
 if(underwater&&!exposeBed)discard;
 vec2 uv=detailUV(site.xz);
 groundRange=distance(cameraPosition,site);
 groundDx=dFdx(site.xz);
 groundDy=dFdy(site.xz);
 float footprint=max(length(groundDx),length(groundDy));
 float bayWeight=detailWeight(uv);
 ${detail?.insets ? 'if(patchFeather)bayWeight=patchWeight(uv-.5,.394,.5);' : ''}
 vec4 bay=texture2D(bayPhoto,uv,-1.47);
 vec3 color=mix(texture2D(regionPhoto,regionUV(site.xz),-1.42).rgb,bay.rgb,bayWeight);
 ${
   colours
     ? `
 if(trueColours){
   vec2 harbour=site.xz/1600.+vec2(.5,0.);
   float reach=max(abs(harbour.x-.5),abs(harbour.y-.5));
   if(reach<.5){
     float weight=1.-smoothstep(.41,.5,reach);
     ${detail?.insets ? 'if(patchFeather)weight=patchWeight(harbour-.5,.295,.5);' : ''}
     float inset=weight*(1.-smoothstep(1200.,2450.,groundRange));
     vec3 harbourRGB=texture2D(harbourPhoto,harbour,-.55).rgb;
     ${
       detail?.insets
         ? `if(patchTone && weight<1.){
       vec3 coarse=textureLod(harbourPhoto,harbour,4.).rgb;
       harbourRGB+=.65*(1.-weight)*clamp(color-coarse,vec3(-.25),vec3(.25));
     }`
         : ''
     }
     color=mix(color,harbourRGB,inset);
   }
 }`
     : ''
 }
 ${detail?.insets ? 'color=localPhoto(color,site.xz);' : ''}
 ${detail?.uniforms?.groundWeights ? 'color=fadeStray(color,uv,mix(1.,bay.a,bayWeight));' : ''}
 // Remap the aerial haze into warm rock, vine terraces and cooler forest.
 color=max(vec3(.0),(color-vec3(.027,.039,.061))*vec3(1.08,1.1,.98));
 vec3 albedo=color*color;
 float vegetation=1.-smoothstep(.28,.61,color.r);
 albedo*=mix(vec3(1.14,1.02,.92),vec3(.81,1.10,.66),vegetation);
 albedo=groundDetail(albedo,site.xz,footprint,vegetation);
 ${detail?.relief ? 'albedo=stoneSurface(albedo,site,normalize(slope),footprint);' : ''}
 ${networks ? 'albedo=surveySurface(albedo,site.xz,uv,footprint);' : ''}
 ${detail?.insets ? 'albedo*=rootOcclusion(site.xz);' : ''}
 ${detail?.uniforms?.groundWeights ? 'if(!exposeBed)albedo=washSand(albedo,site,groundRange,footprint);' : ''}
 if(underwater)albedo=depthBands(-site.y,slope,footprint);
 // Aerial colours describe reflectance. Only the light rig casts street light onto terrain.
 gl_FragColor=vec4(illuminate(site,normalize(slope+vec3(groundBump.x,0.,groundBump.y)),albedo,vec3(0.)),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

// Chunks share the ring's vertices. Test only on a buffer move, keeping
// an extra cell for morphing and enough depth for storm troughs.
const TROUGH = -20;
function cullSeabed({meshes}, exposed) {
  const attr = meshes[0].geometry.attributes.position;
  // A ring's vertices form a square grid, whatever its ring settings.
  const stride = Math.sqrt(attr.count),
    cells = stride - 1;
  const across = Math.sqrt(meshes.length);
  const size = cells / across;
  for (let k = 0; k < meshes.length; k++) {
    const mesh = meshes[k];
    if (mesh.userData.version !== attr.version) {
      const x = (k % across) * size,
        z = Math.floor(k / across) * size;
      mesh.userData.version = attr.version;
      mesh.userData.land = false;
      for (let j = Math.max(0, z - 1); j <= Math.min(z + size + 1, cells) && !mesh.userData.land; j++) {
        for (let i = Math.max(0, x - 1); i <= Math.min(x + size + 1, cells); i++) {
          if (attr.getY(j * stride + i) > TROUGH) {
            mesh.userData.land = true;
            break;
          }
        }
      }
    }
    mesh.visible = (exposed || mesh.userData.land) && mesh.geometry.index.count > 0;
  }
}

export async function makeTerrain(scene, water, fog, networks, landing = false, colours, detail, oak, sunlight) {
  const loader = new T.TextureLoader();
  const [world, region, bay, seabed, roofs] = await Promise.all([
    loadCoast(networks?.cuts),
    loader.loadAsync(new URL('./assets/region.webp', import.meta.url).href),
    loader.loadAsync(new URL('./assets/bay.webp', import.meta.url).href),
    makeSeabed(),
    fetch(new URL('./assets/buildings.bin', import.meta.url)).then((r) => {
      if (!r.ok) throw Error('Missing buildings');
      return r.arrayBuffer();
    }),
  ]);
  if (detail?.cover) admitLonePlants(world, detail.cover);
  // The original rasters, heights and UVs all start in the north.
  region.flipY = bay.flipY = false;
  Object.assign(water, seabed.uniforms);
  const surf = await createSurf(water, world.size);
  const shared = {surveyOnly: {value: false}, ...fog, ...colours?.uniforms, ...sunlight?.uniforms};
  for (const key of [
    'uSkySun',
    'uMoonDir',
    'flightLight',
    'stormFront',
    'flightWind',
    'dusk',
    'seaHorizon',
    'lightning',
    'seaLight',
  ])
    shared[key] = water[key];
  if (landing) gradeStrip(world);
  const illumination = water.shower ? makeLighting(true) : lighting;
  if (water.shower) for (const key of ['shower', 'showerTime', 'stormHit', 'stormFX']) shared[key] = water[key];
  const ground = (x, z) =>
    world.relief?.active(x, z) ? rootHeight(world, x, z, ROAD_RINGS.cellSize) : world.heightAt(x, z);
  const streets = createStreets(scene, {shared, illumination, heightAt: ground}, detail?.relief);
  const buildings = landing ? createBuildings() : null;
  const extra = networks?.attach(scene, world, shared, illumination, buildings);
  seabed.attach(world);
  const {carvedBed, exposeBed} = seabed.uniforms;
  let previousBed = carvedBed.value;
  const relief = detail?.relief;
  const clip = createTerrainClipmap({
    tint: relief?.tint,
    world,
    ...(networks ? ROAD_RINGS : RINGS),
    createMaterial: (field) =>
      new T.ShaderMaterial({
        defines: relief ? {SURVEY_RELIEF: 1} : {},
        uniforms: {
          exposeBed,
          stoneFaces: relief?.faces ?? {value: false},
          ...shared,
          ...networks?.uniforms,
          ...detail?.uniforms,
          ...surf.beachUniforms,
          wideShelf: water.wideShelf,
          bayShelf: water.bayShelf,
          regionPhoto: {value: region},
          bayPhoto: {value: bay},
          terrainMorph: field.morph ?? {value: new T.Vector4(0, 0, 1e6, 2e6)},
        },
        vertexShader,
        fragmentShader: terrainShader(networks, colours, illumination, detail),
      }),
  });
  // Depth-test land first so inland pixels skip expensive water shading.
  for (const ring of clip.rings) for (const mesh of ring.meshes) mesh.renderOrder = -2;
  const village = createVillage(new Int16Array(roofs), world, shared, illumination, buildings, colours);
  const markings = landing ? createMarkings(scene, buildings.pads, shared, illumination) : null;
  const landmarks = createLandmarks(world, shared, illumination, buildings);
  // Static meshes use the protected N06 datum. Contact and vegetation
  // follow the triangles of the new near ring, including road shoulders.
  sunlight?.attach(clip, village, landmarks);
  world.relief = relief;
  let revision = relief?.version;
  const utilityOptions = {powerPoles: true, overheadLines: true};
  const overhead =
    detail?.district && createOverhead(scene, shared, illumination, ground, buildings, utilityOptions);
  const cover = detail?.cover;
  const forest = createForest(world, shared, illumination, water, oak, cover, buildings);
  const plants =
    cover &&
    networks?.sample &&
    createUnderstory(
      scene,
      world,
      buildings,
      (x, z, out) => world.driveNet?.sample(x, z, out) || networks.sample(x, z, out),
      cover,
      shared,
      water,
      illumination,
      ROAD_RINGS.cellSize,
      colours?.architecture?.budget,
      detail.insets,
    );
  scene.add(clip.group, village.mesh, forest.group, landmarks.mesh);
  let exposed = false;
  let lastX = Infinity,
    lastZ = Infinity;
  return {
    buildings,
    roadSurface(filter, bounds, network) {
      world.driveNet = network;
      const original = world.heightAt;
      world.heightAt = filter(original);
      clip.invalidate(bounds);
      return {
        height: (x, z) => rootHeight(world, x, z, ROAD_RINGS.cellSize),
        restore() {
          world.driveNet = null;
          world.heightAt = original;
          clip.invalidate(bounds);
        },
      };
    },
    streets,
    shared,
    illumination,
    seabed: seabed.uniforms,
    utilityOptions,
    get drains() {
      return village.drains;
    },
    heightAt: ground,
    referenceHeight: world.referenceHeight ?? world.heightAt,
    clearance: extra?.height ?? ground,
    update(camera, heights, foam, dt) {
      extra?.update(camera, dt);
      const {x, z} = camera.position;
      const jump = Math.max(Math.abs(x - lastX), Math.abs(z - lastZ)) > 80;
      lastX = x;
      lastZ = z;
      const inspect = exposeBed.value || (networks?.shelf?.mode.value ?? 0) > 1;
      const bedChanged = previousBed !== carvedBed.value;
      if (bedChanged) {
        clip.invalidate(bedBounds);
        previousBed = carvedBed.value;
      }
      const changed = revision !== relief?.version;
      if (changed) {
        revision = relief.version;
        clip.invalidate(reliefBounds);
      }
      if (
        clip.update(x, z, jump ? clip.levels : RING_MOVES[networks ? 'roads' : 'surveyed']) ||
        changed ||
        bedChanged ||
        inspect !== exposed
      ) {
        exposed = inspect;
        for (const ring of clip.rings) cullSeabed(ring, exposed);
      }
      landmarks.update(camera);
      village.update(camera);
      overhead?.update(camera, changed, detail?.district.footprints);
      markings?.update(camera);
      forest.update(camera);
      plants?.update(camera, forest.roots);
      surf.update(heights, foam);
    },
    dispose() {
      streets.dispose();
      scene.remove(clip.group, village.mesh, forest.group, landmarks.mesh);
      clip.dispose();
      landmarks.dispose();
      village.dispose();
      overhead?.dispose();
      markings?.dispose();
      forest.dispose();
      plants?.dispose();
      cover?.dispose();
      extra?.dispose();
      seabed.dispose();
      surf.dispose();
      region.dispose();
      bay.dispose();
      colours?.dispose();
      detail?.dispose();
    },
  };
}
