import * as T from 'three';
import {createTerrainClipmap} from '../../src/terrain/clipmap.js';
import {loadCoast, BAY, REGION, SOUTH} from './coast.js';
import {createVillage} from './village.js';

const RINGS = {levels: 8, cells: 64, cellSize: 6, snapCells: 4, normalDetail: 1, skySamples: 0};
const gridGLSL = `
vec2 detailUV(vec2 p){return (p-vec2(0.,${SOUTH}.))/${BAY}.+.5;}
float detailWeight(vec2 q){
 vec2 edge=abs(q-.5);
 return 1.-smoothstep(.44,.5,max(edge.x,edge.y));
}
vec2 regionUV(vec2 p){return p/${REGION}.+.5;}
`;

// One distance lookup offshore, a second near the bay. The outermost
// texels are open water. No wave simulation or render target is added.
export const shelfGLSL = `
uniform sampler2D wideShelf,bayShelf;
${gridGLSL}
float shoreDistance(vec2 p){
 vec2 q=detailUV(p);
 float farD=texture2D(wideShelf,regionUV(p)).r;
 float t=detailWeight(q);
 if(t>0.)farD=mix(farD,texture2D(bayShelf,q).r,t);
 return farD*320.;
}
`;

const vertexShader = `
attribute float terrainCoarse;
uniform vec4 terrainMorph;
varying vec3 site,slope;
void main(){
 site=(modelMatrix*vec4(position,1.)).xyz;
 vec2 d=abs(site.xz-terrainMorph.xy);
 site.y=mix(site.y,terrainCoarse,smoothstep(terrainMorph.z,terrainMorph.w,max(d.x,d.y)));
 slope=normal;
 gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
}`;

// Land and village see the same cached cloud coverage, solar/lunar direction,
// exposure and storm front as the sea. Use the actual height of each surface.
export const lighting = `
uniform vec3 uSkySun,uMoonDir,seaHorizon;
uniform vec4 flightLight,stormFront;
uniform vec2 flightWind;
uniform float dusk,lightning;
uniform sampler2D seaLight;
vec3 illuminate(vec3 p,vec3 n,vec3 base,vec3 emission){
 float sun=flightLight.w;
 vec3 light= sun>.5?uSkySun:uMoonDir;
 vec2 proj=light.xz*max(0.,520.-p.y)/max(.08,light.y);
 float lit=dot(texture2D(seaLight,(p.xz+proj-flightWind)/8960.+.5).rgb,flightLight.xyz);
 float facing=max(0.,dot(n,light));
 float beam=facing*lit*smoothstep(.01,.13,light.y)*(1.-stormFront.x*.92);
 vec3 gold=mix(vec3(1.42,1.34,1.18),vec3(2.15,1.04,.47),dusk);
 vec3 ambient=mix(vec3(.47,.53,.67),vec3(.40,.35,.37),dusk);
 vec3 day=ambient*(1.-.6*stormFront.x)+gold*beam;
 vec3 night=vec3(.047,.075,.16)*(.5+beam);
 vec3 col=base*mix(night,day,sun)+emission*(1.-sun)+lightning*base;
 float range=distance(p,cameraPosition);
 float haze=1.-exp(-range*(.000063+stormFront.y))*(1.-smoothstep(10000.,19400.,range));
 vec3 mist=mix(seaHorizon,vec3(.044,.075,.137)*mix(.2,1.,sun),stormFront.z);
 return mix(col,mist,haze);
}
`;
const fragmentShader = `
varying vec3 site,slope;
uniform sampler2D regionPhoto,bayPhoto;
${gridGLSL}
${lighting}
void main(){
 vec2 uv=detailUV(site.xz);
 vec3 color=mix(texture2D(regionPhoto,regionUV(site.xz),-1.42).rgb,texture2D(bayPhoto,uv,-1.47).rgb,detailWeight(uv));
 // Remap the aerial haze into warm rock, vine terraces and cooler forest.
 color=max(vec3(.0),(color-vec3(.027,.039,.061))*vec3(1.08,1.1,.98));
 vec3 albedo=color*color;
 float vegetation=1.-smoothstep(.28,.61,color.r);
 albedo*=mix(vec3(1.14,1.02,.92),vec3(.81,1.10,.66),vegetation);
 float urban=smoothstep(.56,.82,color.r)*smoothstep(.018,.1,color.r-color.g);
 gl_FragColor=vec4(illuminate(site,normalize(slope),albedo,urban*vec3(.58,.27,.078)),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

function shelf(bytes, size) {
  const t = new T.DataTexture(bytes, size, size, T.RedFormat);
  t.minFilter = t.magFilter = T.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// Chunks share the ring's vertices. Test only on a buffer move, keeping
// an extra cell for morphing and enough depth for storm troughs.
const TROUGH = -20;
function cullSeabed({meshes}) {
  const attr = meshes[0].geometry.attributes.position;
  const stride = RINGS.cells + 1;
  const across = Math.sqrt(meshes.length);
  const size = RINGS.cells / across;
  for (let k = 0; k < meshes.length; k++) {
    const mesh = meshes[k];
    if (mesh.userData.version !== attr.version) {
      const x = (k % across) * size,
        z = Math.floor(k / across) * size;
      mesh.userData.version = attr.version;
      mesh.userData.land = false;
      for (let j = Math.max(0, z - 1); j <= Math.min(z + size + 1, RINGS.cells) && !mesh.userData.land; j++) {
        for (let i = Math.max(0, x - 1); i <= Math.min(x + size + 1, RINGS.cells); i++) {
          if (attr.getY(j * stride + i) > TROUGH) {
            mesh.userData.land = true;
            break;
          }
        }
      }
    }
    mesh.visible = mesh.userData.land && mesh.geometry.index.count > 0;
  }
}

export async function makeTerrain(scene, water) {
  const loader = new T.TextureLoader();
  const [world, region, bay, roofs] = await Promise.all([
    loadCoast(),
    loader.loadAsync(new URL('./assets/region.webp', import.meta.url).href),
    loader.loadAsync(new URL('./assets/bay.webp', import.meta.url).href),
    fetch(new URL('./assets/roofs.bin', import.meta.url)).then((r) => r.arrayBuffer()),
  ]);
  // The original rasters, heights and UVs all start in the north.
  region.flipY = bay.flipY = false;
  const wideShelf = shelf(world.outer.shelf, world.size),
    bayShelf = shelf(world.inner.shelf, world.size);
  Object.assign(water, {wideShelf: {value: wideShelf}, bayShelf: {value: bayShelf}});
  const shared = {};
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
  const clip = createTerrainClipmap({
    world,
    ...RINGS,
    createMaterial: (field) =>
      new T.ShaderMaterial({
        uniforms: {
          ...shared,
          regionPhoto: {value: region},
          bayPhoto: {value: bay},
          terrainMorph: field.morph ?? {value: new T.Vector4(0, 0, 1e6, 2e6)},
        },
        vertexShader,
        fragmentShader,
      }),
  });
  // Depth-test land first so inland pixels skip expensive water shading.
  for (const ring of clip.rings) for (const mesh of ring.meshes) mesh.renderOrder = -2;
  const village = createVillage(new Int16Array(roofs), world, shared, lighting);
  scene.add(clip.group, village);
  let lastX = Infinity,
    lastZ = Infinity;
  return {
    heightAt: world.heightAt,
    update({x, z}) {
      const jump = Math.max(Math.abs(x - lastX), Math.abs(z - lastZ)) > 80;
      lastX = x;
      lastZ = z;
      if (clip.update(x, z, jump ? clip.levels : 1)) {
        for (const ring of clip.rings) cullSeabed(ring);
      }
      village.visible = Math.max(Math.abs(x), Math.abs(z - SOUTH)) < 8500;
    },
    dispose() {
      scene.remove(clip.group, village);
      clip.dispose();
      village.geometry.dispose();
      village.material.dispose();
      village.dispose();
      for (const tex of [region, bay, wideShelf, bayShelf]) tex.dispose();
    },
  };
}
