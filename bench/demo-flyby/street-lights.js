import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {createLightRig} from '../../src/lighting/index.js';
import {hash2} from '../../src/core/hash.js';
import sites from './assets/streets.json' with {type: 'json'};

const capacity = 12,
  poleRange = 235,
  reach = 158,
  airRange = 55,
  refresh = 18;
const smooth = T.MathUtils.smoothstep;
const warm = new T.Color(0xffad59),
  pearl = new T.Color(0xffdcaf);
const span = 1.35;
const paint = (x, z) => new T.Color().copy(warm).lerp(pearl, hash2(Math.floor(x / 110), Math.floor(z / 110)) ** 2);
const tip = (x, y, z, angle, h) => new T.Vector3(x + span * Math.cos(angle), y + h, z + span * Math.sin(angle));

// One shared head and tapered iron column. The base is buried to cover
// small differences between the inner relief and coarser rings.
function fixture() {
  const parts = [];
  function part(g, x, y, z, glow = false) {
    const b = g.toNonIndexed().translate(x, y, z);
    b.setAttribute('bulb', new T.BufferAttribute(new Float32Array(b.attributes.position.count).fill(+glow), 1));
    parts.push(b);
    g.dispose();
  }
  part(new T.CylinderGeometry(0.047, 0.094, 6.6, 6), 0, 2.95, 0);
  part(new T.CylinderGeometry(0.112, 0.165, 0.92, 6), 0, 0.22, 0);
  part(new T.CylinderGeometry(0.054, 0.054, 1.42, 5).rotateZ(Math.PI / 2), 0.67, 6.2, 0);
  part(new T.CylinderGeometry(0.026, 0.026, 1.27, 5).rotateZ(-0.84), 0.47, 5.75, 0);
  part(new T.CylinderGeometry(0.19, 0.34, 0.19, 8).scale(1.32, 1, 1), span, 6.14, 0);
  part(new T.CylinderGeometry(0.27, 0.18, 0.13, 8).scale(1.32, 1, 1), span, 5.985, 0, true);
  const g = mergeGeometries(parts);
  for (const b of parts) b.dispose();
  return g;
}
const postVertex = `
attribute float bulb;
varying vec3 site,slope,paint;
varying float lamp;
void main(){
 site=(instanceMatrix*vec4(position,1.)).xyz;
 slope=mat3(instanceMatrix)*normal;
 paint=instanceColor;lamp=bulb;
 gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
}`;
// The same depth-tested point is the distant bulb and the small halo
// around a nearby lens. Pull only the lens forward through its own rim.
const pointVertex = `
attribute vec3 hue;
uniform float lampsOn,pixelHeight;
varying vec3 glow;
void main(){
 vec4 p=viewMatrix*vec4(position,1.);
 float d=length(p.xyz);
 glow=hue*lampsOn*(1.-.4*smoothstep(220.,900.,d))*(1.-smoothstep(2150.,3650.,d));
 float size=clamp(4.5+155./max(5.,d),4.5,32.);
 gl_PointSize=size*clamp(pixelHeight/640.,.74,1.65);
 p.xyz*=1.-min(.46/max(d,.01),.2);
 gl_Position=projectionMatrix*p;
 if(d>3650.||p.z>0.)gl_Position=vec4(2.,2.,2.,1.);
}`;
const pointFragment = `
varying vec3 glow;
void main(){
 vec2 uv=2.*gl_PointCoord-1.;
 float r=dot(uv,uv);
 gl_FragColor=vec4(glow*(3.4*exp(-19.*r)+.22*exp(-4.3*r)),1.);
}`;

export function createStreets(scene, terrain, relief) {
  const rig = createLightRig({capacity});
  const options = {
    lampPosts: {value: true},
    lampPoints: {value: true},
    lampPools: {value: true},
    lampAir: {value: true},
  };
  const uniforms = {...rig.lights.uniforms, lampPools: options.lampPools};
  Object.assign(terrain.shared, uniforms);
  const lampsOn = {value: 0},
    pixelHeight = {value: 640};
  const positions = new T.BufferAttribute(new Float32Array(sites.lamps.length * 3), 3);
  const colours = new T.BufferAttribute(new Float32Array(positions.array.length), 3);
  const points = new T.Points(
    new T.BufferGeometry().setAttribute('position', positions).setAttribute('hue', colours),
    new T.ShaderMaterial({
      uniforms: {lampsOn, pixelHeight},
      vertexShader: pointVertex,
      fragmentShader: pointFragment,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  );
  points.frustumCulled = false;
  const posts = new T.InstancedMesh(
    fixture(),
    new T.ShaderMaterial({
      uniforms: {...terrain.shared, lampsOn},
      vertexShader: postVertex,
      fragmentShader: `
    varying vec3 site,slope,paint;
    varying float lamp;
    uniform float lampsOn;
    ${terrain.illumination}
    void main(){
      vec3 iron=mix(vec3(.032,.061,.056),vec3(.69,.66,.55),lamp);
      gl_FragColor=vec4(illuminate(site,normalize(slope),iron,vec3(0.))+lamp*paint*lampsOn*3.2,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
    }),
    512,
  );
  posts.frustumCulled = false;
  posts.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const pool = Array.from({length: capacity}, () => {
    const spot = new T.SpotLight(0xffffff, 0, 16, 1.11, 0.48, 2);
    rig.add(spot, {keep: true});
    return spot;
  });
  // Static horizontal buckets cover the lamp tips, including the overhang.
  // The range equals the cell width, so only nine cells can intersect it.
  const grid = new Map();
  const key = (i, j) => i * 1024 + j;
  const lamps = sites.lamps.map(([x, z, a, h], i) => {
    const colour = paint(x, z);
    colour.toArray(colours.array, 3 * i);
    const point = tip(x, 0, z, a, h);
    const id = key(Math.floor(point.x / poleRange), Math.floor(point.z / poleRange));
    if (!grid.has(id)) grid.set(id, []);
    const l = {x, z, a, h, colour, point, pose: new T.Matrix4(), score: 0, dist: 0};
    grid.get(id).push(l);
    return l;
  });
  const centre = new T.Vector3(Infinity, 0, 0),
    look = new T.Vector3(),
    to = new T.Vector3(),
    scale = new T.Vector3();
  const nearby = [],
    selected = [];
  let roadLayer;
  const contact = {};
  let version,
    hasAir = false;
  function refreshPosts(camera) {
    const changed = version !== (relief?.version ?? 0);
    if (!changed && centre.distanceToSquared(camera.position) < refresh ** 2) return;
    version = relief?.version ?? 0;
    centre.copy(camera.position);
    nearby.length = 0;
    posts.count = 0;
    if (changed) {
      for (let i = 0; i < lamps.length; i++) {
        const l = lamps[i];
        // The fitted street may shift toward an inferred lamp. Move the
        // pole and its source together, then restore both on return to flight.
        let {x, z} = l;
        if (roadLayer?.query(x, z, contact) && contact.distance < contact.half + 0.25) {
          const offset = contact.half + 0.34 - contact.distance;
          x -= offset * Math.cos(l.a);
          z -= offset * Math.sin(l.a);
        }
        const y = roadLayer?.query(x, z, contact) ? contact.y : terrain.heightAt(x, z);
        l.point.set(x + span * Math.cos(l.a), y + l.h, z + span * Math.sin(l.a));
        l.point.toArray(positions.array, 3 * i);
        l.pose
          .makeRotationY(-l.a)
          .scale(scale.set(1, l.h / 6, 1))
          .setPosition(x, y, z);
      }
      positions.needsUpdate = true;
    }
    const col = Math.floor(centre.x / poleRange),
      row = Math.floor(centre.z / poleRange);
    for (let i = col - 1; i <= col + 1; i++)
      for (let j = row - 1; j <= row + 1; j++) {
        const group = grid.get(key(i, j));
        if (!group) continue;
        for (const l of group) {
          if (l.point.distanceToSquared(centre) > poleRange ** 2) continue;
          nearby.push(l);
          if (posts.count < posts.instanceMatrix.count) {
            posts.setMatrixAt(posts.count, l.pose);
            posts.setColorAt(posts.count++, l.colour);
          }
        }
      }
    if (posts.count) {
      for (const attr of [posts.instanceMatrix, posts.instanceColor]) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, posts.count * attr.itemSize);
        attr.needsUpdate = true;
      }
    }
  }
  scene.add(posts, points);
  return {
    options,
    rig,
    setRoadLayer(layer) {
      roadLayer = layer;
      version = undefined;
    },
    get hasAir() {
      return hasAir;
    },
    update(camera, sun, level, pixels) {
      const power = 1 - smooth(sun, -0.072, 0.075);
      lampsOn.value = power;
      pixelHeight.value = pixels;
      refreshPosts(camera);
      posts.visible = options.lampPosts.value && posts.count > 0;
      points.visible = options.lampPoints.value && power > 0.001;
      hasAir = false;
      const limit = level < 2 ? 6 : capacity;
      selected.length = 0;
      if (power > 0.001 && (options.lampPools.value || options.lampAir.value)) {
        camera.getWorldDirection(look);
        for (const l of nearby) {
          to.subVectors(l.point, camera.position);
          l.dist = to.length();
          if (l.dist > reach || to.dot(look) < -16) continue;
          // Bias toward the view, with a margin for a cone entering the frame.
          l.score = l.dist + 0.9 * Math.max(0, l.dist - to.dot(look) - 12);
          if (l.score < reach) selected.push(l);
        }
        selected.sort((a, b) => a.score - b.score);
      }
      // Feather the budget boundary so near ties never swap at full power.
      const edge = selected[limit]?.score ?? reach;
      for (let i = 0; i < pool.length; i++) {
        const s = pool[i],
          l = selected[i];
        s.visible = i < limit && !!l;
        if (!s.visible) continue;
        s.position.copy(l.point);
        s.color.copy(l.colour);
        s.target.position.set(l.point.x + Math.cos(l.a) * 1.3, l.point.y - l.h, l.point.z + Math.sin(l.a) * 1.3);
        s.distance = l.h * 2.85;
        s.intensity = l.h * l.h * 2.15 * power * (1 - smooth(l.score, edge * 0.74, edge));
        const air = options.lampAir.value && i < (level < 2 ? 2 : 4) ? 1 - smooth(l.dist, 28, airRange) : 0;
        rig.setAir(s, air);
        if (air > 0 && s.intensity > 0) hasAir = true;
      }
      rig.update();
    },
    dispose() {
      scene.remove(posts, points);
      for (const m of [posts, points]) {
        m.geometry.dispose();
        m.material.dispose();
      }
      posts.dispose();
      rig.dispose();
      for (const s of pool) s.dispose();
    },
  };
}

// Avoid falloff and cone math for the many fragments outside each lamp's reach.
export const streetGLSL = `
uniform bool lampPools;
vec3 lampIrradiance(vec3 p,vec3 n){
 vec3 sum=vec3(0.);
 for(int i=0;i<LIGHT_RIG_CAPACITY;i++){
   if(i>=uRigCount)break;
   vec3 delta=uRigPosition[i]-p;
   if(dot(delta,delta)>uRigShape[i].x*uRigShape[i].x||delta.y<0.)continue;
   vec3 L;
   vec3 energy=lightRigAt(i,p,L);
   sum+=energy*max(0.,dot(n,L));
 }
 return sum;
}`;
export {capacity as streetCapacity};
