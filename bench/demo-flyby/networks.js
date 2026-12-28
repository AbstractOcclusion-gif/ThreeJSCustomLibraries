import * as T from 'three';
import pack from './assets/networks.json' with {type: 'json'};
import {loadPacked, BAY, SOUTH} from './coast.js';
import {createBridges} from './bridges.js';
import {gradeRoads} from './road-grade.js';
import {createWalls} from './walls.js';
import {PAINT, LEVEL, LUMA, float, roadSurfaceGLSL} from './road-surface.js';
import {GROUND_LAYER} from './ground-detail.js';

// Layout written by scripts/bake-flyby-networks.py: for every texel of the
// bay, the nearest BD TOPO centreline segment as endpoint offsets from the
// texel centre, then two bytes: its kind, and how far along its road the
// kept piece starts, as a share of the centre-line dash period. The shader
// measures the real distance to that segment, so edges stay sharp at any height.
export const FIELD = {size: 2048, step: 0.25, zero: 128, segment: 4, kind: 2};
const FAR = 1e6, // m, further than any edge the field can hold
  VISIBLE = 0.003; // coverage below which the photo is left untouched
// surveySurface is the terrain shader's own hook, called with the lit
// photo albedo, the world position, the bay UV and metres per pixel. It
// needs groundNear and groundGrain declared first (ground-detail.js).
const glsl = (kinds) => `
${roadSurfaceGLSL}
uniform highp sampler2D roadSegments,roadKinds;
uniform vec3 roadKind[${kinds}];
uniform float roadPaint;
vec3 surveySurface(vec3 albedo,vec2 p,vec2 uv,float footprint){
 if(roadPaint<=0.||footprint>${float(PAINT.fade[1])})return albedo;
 vec2 rim=abs(uv-.5);
 if(max(rim.x,rim.y)>=.5)return albedo;
 vec2 grid=uv*${FIELD.size}.;
 // The bake keeps a segment for every texel within reach of one, so an
 // empty texel here means there is nothing near enough to paint.
 if(texelFetch(roadKinds,ivec2(grid),0).r==0.)return albedo;
 ivec2 corner=ivec2(floor(grid-.5));
 float edge=${float(FAR)},span=0.,along=0.;
 vec3 kind=vec3(0.);
 for(int k=0;k<4;k++){
  ivec2 cell=clamp(corner+ivec2(k&1,k>>1),ivec2(0),ivec2(${FIELD.size - 1}));
  vec2 entry=texelFetch(roadKinds,cell,0).rg*255.;
  int id=int(entry.r+.5);
  if(id==0)continue;
  vec4 ends=(texelFetch(roadSegments,cell,0)*255.-${FIELD.zero}.)*${float(FIELD.step)};
  vec2 centre=((vec2(cell)+.5)/${FIELD.size}.-.5)*${BAY}.+vec2(0.,${SOUTH}.);
  vec2 a=centre+ends.xy,ab=ends.zw-ends.xy,ap=p-a;
  float t=clamp(dot(ap,ab)/max(dot(ab,ab),1e-4),0.,1.);
  float d=length(ap-ab*t);
  vec3 candidate=roadKind[id];
  if(d-candidate.x<edge){
   edge=d-candidate.x;span=d;kind=candidate;
   along=entry.g/256.*${float(PAINT.dash[1])}+t*length(ab);
  }
 }
 float soft=max(footprint,${float(PAINT.softness)});
 float cover=clamp(.5-edge/soft,0.,1.)*min(1.,2.*kind.x/soft);
 cover*=roadPaint*(1.-smoothstep(${float(PAINT.fade[0])},${float(PAINT.fade[1])},footprint));
 if(cover<${float(VISIBLE)})return albedo;
 // Tree shadows and worn patches come from the photograph underneath.
 float shade=clamp(dot(albedo,${LUMA})/${float(PAINT.photoGrey)},${float(PAINT.shade[0])},${float(PAINT.shade[1])});
 vec3 road=roadSurface(albedo,span,kind,shade,soft,footprint,along);
 float near=groundNear(footprint);
 if(near>0.){
  // Loose surfaces take the texture's grain. Asphalt only shows its aggregate.
  vec3 grain;
  if(kind.z<.5&&kind.y>${float((LEVEL.gravel + LEVEL.asphalt) / 2)})
   grain=vec3(mix(1.,dot(groundGrain(${GROUND_LAYER.gravel},p,${float(PAINT.aggregate[0])}),${LUMA}),${float(PAINT.aggregate[1])}));
  else grain=mix(vec3(1.),groundGrain(kind.z<.5&&kind.y<${float((LEVEL.dirt + LEVEL.gravel) / 2)}?${GROUND_LAYER.path}:${GROUND_LAYER.gravel},p,1.),${float(PAINT.grain)});
  road*=mix(vec3(1.),grain,near);
 }
 groundBump*=1.-cover;
 return mix(albedo,road,cover);
}`;

function texture(bytes, offset, format, channels) {
  const {size} = FIELD;
  const t = new T.DataTexture(new Uint8Array(bytes, offset, size * size * channels), size, size, format);
  t.minFilter = t.magFilter = T.NearestFilter;
  t.needsUpdate = true;
  return t;
}

// The same lookup on the CPU, for grading the terrain and placing things
// beside roads. sample(x, z, out) writes the road whose edge the point is
// deepest inside, with the nearest point of its centreline, and returns
// false when no centreline is within the field's reach. It allocates nothing.
export function createRoadSampler(bytes) {
  const {size, step, zero} = FIELD;
  const data = new Uint8Array(bytes),
    kinds = size * size * FIELD.segment;
  return function sample(x, z, out) {
    const i0 = Math.floor((x / BAY + 0.5) * size - 0.5),
      j0 = Math.floor(((z - SOUTH) / BAY + 0.5) * size - 0.5);
    let edge = Infinity;
    for (let k = 0; k < 4; k++) {
      const i = i0 + (k & 1),
        j = j0 + (k >> 1);
      if (i < 0 || j < 0 || i >= size || j >= size) continue;
      const id = data[kinds + (j * size + i) * FIELD.kind];
      if (!id) continue;
      const at = (j * size + i) * FIELD.segment;
      const cx = ((i + 0.5) / size - 0.5) * BAY,
        cz = ((j + 0.5) / size - 0.5) * BAY + SOUTH;
      const ax = cx + (data[at] - zero) * step,
        az = cz + (data[at + 1] - zero) * step;
      const dx = cx + (data[at + 2] - zero) * step - ax,
        dz = cz + (data[at + 3] - zero) * step - az;
      const t = T.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / Math.max(dx * dx + dz * dz, 1e-4), 0, 1);
      const px = ax + dx * t,
        pz = az + dz * t,
        distance = Math.hypot(px - x, pz - z);
      const kind = pack.kinds[id];
      if (distance - kind[0] >= edge) continue;
      edge = distance - kind[0];
      out.distance = distance;
      out.half = kind[0];
      out.level = kind[1];
      out.rail = kind[2] === 1;
      out.x = px;
      out.z = pz;
    }
    return edge < Infinity;
  };
}

export async function loadNetworks() {
  const {size} = FIELD;
  const bytes = await loadPacked(new URL('./assets/networks.gz', import.meta.url));
  if (bytes.byteLength !== size * size * (FIELD.segment + FIELD.kind)) throw Error('Invalid road field');
  const segments = texture(bytes, 0, T.RGBAFormat, FIELD.segment),
    kinds = texture(bytes, size * size * FIELD.segment, T.RGFormat, FIELD.kind);
  const sample = createRoadSampler(bytes);
  const paint = {value: 1};
  let wallsOn = true;
  return {
    sample,
    glsl: glsl(pack.kinds.length),
    uniforms: {
      roadSegments: {value: segments},
      roadKinds: {value: kinds},
      roadKind: {value: pack.kinds.map((k) => new T.Vector3(...k))},
      roadPaint: paint,
    },
    set enabled(on) {
      paint.value = on ? 1 : 0;
    },
    set walls(on) {
      wallsOn = on;
    },
    // Called by the terrain once its world, fog and lighting exist.
    attach(scene, world, shared, lighting, buildings) {
      gradeRoads(world, sample);
      const bridges = createBridges(pack.bridges, world, shared, lighting, buildings),
        walls = createWalls(pack.walls, world, shared, lighting);
      scene.add(bridges.mesh, walls.mesh);
      return {
        update(camera) {
          bridges.update(camera, paint.value > 0);
          walls.update(camera, wallsOn);
        },
        dispose() {
          bridges.dispose();
          walls.dispose();
          segments.dispose();
          kinds.dispose();
        },
      };
    },
  };
}
