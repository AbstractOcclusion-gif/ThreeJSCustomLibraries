import {gustGLSL} from './gust.js';
import {crownCard} from './crown.js';
import {viewCone} from './visibility.js';
import * as T from 'three';
import {leavedTreeGeometry} from '../../src/trees/index.js';
import {createVegetationAtlas, FREE_ATLAS_RECTS} from '../../src/core/vegetation-atlas.js';
import {hash2} from '../../src/core/hash.js';

// Keep the dense mask on the CPU. Only refresh the small neighbourhood of
// the aircraft, and recycle both instance buffers across the whole region.
const TILE = 120,
  STEP = 12,
  REACH = 1160,
  REFRESH = 32;
// The authored oak shows far more wood than the generated tree, so its
// trunk and boughs take the bark photo's own colour, at this brightness.
const BARK = {light: 0.55};
const crown = {
  trunk: {sides: 5, belowGround: 0.19},
  core: {detail: 0, radiusShare: 0.95, shade: 0.86},
  crown: {depth: 0.74, bottomFlatten: 0.84},
  lobes: {count: [2, 2]},
  cards: {perUnitArea: 3, subcells: 1, scale: 1.28, yCompensation: 0.63},
};
function grow(world, tx, tz) {
  const sites = [];
  for (let i = 0; i < TILE; i += STEP)
    for (let j = 0; j < TILE; j += STEP) {
      const u = tx * TILE + i,
        v = tz * TILE + j;
      const x = u + STEP * hash2(u, v, 1),
        z = v + STEP * hash2(u, v, 2);
      const density = world.canopy(x, z);
      if (!density || density <= hash2(u, v, 3)) continue;
      const y = world.heightAt(x, z);
      if (y < 3) continue;
      const h = 7 + hash2(u, v, 4) * 10;
      sites.push(x, y - 0.8, z, h);
    }
  return new Float32Array(sites);
}

const vertex = `
attribute vec4 plant;
uniform float clock,chop,heading;
varying vec3 site,tint,leafNormal;
varying vec2 tex;
varying float card;
#ifdef CLOSE
attribute float sway,leaf;
attribute vec3 color;
#endif
void main(){
 float seed=fract(dot(plant.xz,vec2(.157,.071)));
 float h=plant.w;
 float r=h*mix(.24,.51,seed);
 tint=mix(vec3(.018,.049,.021),vec3(.074,.112,.040),fract(seed*11.));
 float phase=seed*6.28;
 vec2 wind=vec2(cos(heading),sin(heading))*sin(clock*1.7+phase)*min(3.,chop)*.16;
 #ifdef WIND_FRONT
 vec2 bend=vec2(cos(heading),sin(heading))*windFront(plant.xz)*min(.88,h*.093)*(.75+.25*sin(phase+showerTime*2.7));
 #ifdef CLOSE
 wind+=bend;
 #else
 wind+=bend*(.5+.5*position.y);
 #endif
 #endif
 #ifdef CLOSE
 vec3 local=position*vec3(r,h,r);
 float c=cos(phase),s=sin(phase);
 mat2 rot=mat2(c,s,-s,c);
 site=plant.xyz+local;
 site.xz=plant.xz+rot*local.xz+wind*sway;
 leafNormal=normal;
 leafNormal.xz=rot*normal.xz;
 tex=uv;
 card=leaf;
 tint=color.r!=color.b?vec3(.073,.046,.023):color*tint;
 #else
 float range=distance(cameraPosition,plant.xyz);
 float fade=1.-smoothstep(740.,1140.,range);
 vec3 dir=normalize(cameraPosition-plant.xyz);
 vec3 side=normalize(vec3(dir.z+.00001,0.,-dir.x));
 vec3 top=cross(dir,side);
 vec2 p=position.xy;
 float radius=mix(h*.46,r,abs(dir.y));
 site=plant.xyz+vec3(0.,.47*h*fade,0.)+vec3(wind.x,0.,wind.y)*.65+
      (side*p.x*r+top*p.y*radius)*1.23*fade;
 tex=vec2(seed<.5?1.-uv.x:uv.x,uv.y);
 tint*=.92;
 card=1.;
 leafNormal=dir*.41+side*p.x+top*p.y+vec3(0.,.35,0.);
 #endif
 gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
}`;

function batch(template, limit, near, uniforms, lighting) {
  const geo = new T.InstancedBufferGeometry();
  geo.setIndex(template.index);
  for (const [k, v] of Object.entries(template.attributes)) geo.setAttribute(k, v);
  const plants = new T.InstancedBufferAttribute(new Float32Array(limit * 4), 4).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('plant', plants);
  const material = new T.ShaderMaterial({
    uniforms,
    defines: {...(near ? {CLOSE: 1} : {}), ...(uniforms.shower ? {WIND_FRONT: 1} : {}), ...(uniforms.bark ? {BARK: 1} : {})},
    side: T.DoubleSide,
    vertexShader: uniforms.shower ? gustGLSL + vertex : vertex,
    fragmentShader: `
 uniform sampler2D leaves;
 #ifdef BARK
 uniform sampler2D bark;
 #endif
 varying vec3 site,tint,leafNormal;
 varying vec2 tex;
 varying float card;
 ${lighting}
 void main(){
  vec4 part=texture2D(leaves,tex);
  #ifndef CLOSE
  if(part.a<.42 && abs(tex.x-.5)<.024 && tex.y<.46){
   part.a=1.;part.g=.02;
  }
  #endif
  if(card>.5 && part.a<.42)discard;
  #ifdef CLOSE
  float shade=card>.5?.54+2.25*part.g:1.;
  #else
  float shade=.29+1.79*part.g;
  #endif
  vec3 colour=tint*shade;
  #ifdef BARK
  if(card<=.5)colour=texture2D(bark,tex).rgb*${BARK.light.toFixed(2)};
  #endif
  gl_FragColor=vec4(illuminate(site,normalize(leafNormal),colour,vec3(0.)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`,
  });
  const mesh = new T.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -3;
  return {
    mesh,
    plants,
    limit,
    count: 0,
    upload() {
      mesh.visible = this.count > 0;
      geo.instanceCount = this.count;
      if (this.count) {
        plants.clearUpdateRanges();
        plants.addUpdateRange(0, this.count * 4);
        plants.needsUpdate = true;
      }
    },
    dispose() {
      geo.dispose();
      material.dispose();
      template.dispose();
    },
  };
}

// oak: the authored near tree of ez-tree.js. Without it, or while it is
// switched off, the near trees are the kit's generated leaved tree.
export function createForest(world, shared, lighting, water, oak) {
  const atlas = createVegetationAtlas(),
    canopy = crownCard(atlas);
  const uniforms = {...shared, leaves: {value: atlas}, clock: water.clock, chop: water.chop, heading: water.heading};
  const generated = batch(leavedTreeGeometry(crown, 1, FREE_ATLAS_RECTS.leaf), 112, true, uniforms, lighting);
  const authored =
    oak &&
    batch(oak.template, 112, true, {...uniforms, leaves: {value: oak.foliage}, bark: {value: oak.bark}}, lighting);
  const far = batch(new T.PlaneGeometry(2, 2), 9600, false, {...uniforms, leaves: {value: canopy}}, lighting);
  const group = new T.Group();
  group.add(generated.mesh, far.mesh);
  if (authored) group.add(authored.mesh);
  const cache = new Map(),
    prev = new T.Vector3(Infinity, 0, 0),
    look = new T.Vector3(),
    forward = new T.Vector3();
  let lastCone,
    near = generated;
  return {
    group,
    update(camera) {
      const p = camera.position,
        cone = viewCone(camera);
      camera.getWorldDirection(forward);
      const wanted = authored && oak.enabled ? authored : generated;
      if (wanted === near && cone === lastCone && prev.distanceToSquared(p) < REFRESH ** 2 && forward.dot(look) > 0.993)
        return;
      if (wanted !== near) {
        near.count = 0;
        near.upload();
        near = wanted;
      }
      prev.copy(p);
      look.copy(forward);
      lastCone = cone;
      const x0 = Math.floor(p.x / TILE),
        z0 = Math.floor(p.z / TILE),
        radius = Math.ceil((REACH + REFRESH) / TILE);
      for (const [key, tile] of cache)
        if (Math.abs(tile.x - x0) > radius || Math.abs(tile.z - z0) > radius) cache.delete(key);
      near.count = far.count = 0;
      if (p.y < 2500)
        for (let z = z0 - radius; z <= z0 + radius; z++)
          for (let x = x0 - radius; x <= x0 + radius; x++) {
            const dx = (x + 0.5) * TILE - p.x,
              dz = (z + 0.5) * TILE - p.z;
            if (dx * dx + dz * dz > (REACH + TILE) ** 2) continue;
            // Conservative rejection for tiles behind the aircraft, even at full bank.
            const vertical = Math.max(-p.y * forward.y, (1300 - p.y) * forward.y);
            if (dx * forward.x + dz * forward.z + vertical < -TILE - 65) continue;
            const key = x * 65536 + z;
            let tile = cache.get(key);
            if (!tile) {
              tile = {x, z, sites: grow(world, x, z)};
              cache.set(key, tile);
            }
            const a = tile.sites;
            for (let i = 0; i < a.length; i += 4) {
              const u = a[i] - p.x,
                v = a[i + 1] - p.y,
                w = a[i + 2] - p.z;
              const d = u * u + v * v + w * w;
              if (d > REACH ** 2 || u * forward.x + v * forward.y + w * forward.z < cone * Math.sqrt(d) - 65) continue;
              const dst = d < 100 ** 2 && near.count < near.limit ? near : far;
              if (dst.count >= dst.limit) continue;
              dst.plants.setXYZW(dst.count++, a[i], a[i + 1], a[i + 2], a[i + 3]);
            }
          }
      near.upload();
      far.upload();
    },
    dispose() {
      generated.dispose();
      authored?.dispose();
      oak?.dispose();
      far.dispose();
      atlas.dispose();
      canopy.dispose();
      cache.clear();
    },
  };
}
