import * as T from 'three';
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {createRocks} from '../../rocks/index.js';
import {hash2} from '../../core/hash.js';
import {createLookup} from './cascades.js';
import {float} from './bed.js';

// Rocks that stand in the rivers, where current.js let the water run around
// them, and boulders at the falls. Shapes come from the rocks module.
const ROCKS = {
  shapes: [3, 8, 21, 34], // seeds
  most: 260, // of each shape
  river: 130, // m from the camera
  fall: 65,
  move: 8, // m the camera travels between two searches
  foot: 0.95, // m under the water where a river rock begins
  proud: 0.5, // share of its radius above the water
  flat: [0.75, 1], // width over length
  tile: 1.3, // m of rock in the photo
  wet: [0.03, 0.2], // m above the water over which it dries
  damp: 0.48, // brightness when wet
};
// Beside a fall: m along it as a share of its run, side in half widths, radius in m.
const FRAME = [
  {along: -0.1, side: -1.15, size: [0.32, 0.55]},
  {along: 0.1, side: 1.2, size: [0.3, 0.6]},
  {along: 1.25, side: -0.85, size: [0.25, 0.42]},
  {along: 1.1, side: 1.05, size: [0.28, 0.5]},
];

const vertexShader = `
attribute float water;
varying vec3 site,slope;
varying float above;
void main(){
 site=(instanceMatrix*vec4(position,1.)).xyz;
 mat3 turn=mat3(instanceMatrix);
 vec3 scale=vec3(dot(turn[0],turn[0]),dot(turn[1],turn[1]),dot(turn[2],turn[2]));
 slope=turn*(normal/scale);
 above=site.y-water;
 gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
}`;
const fragmentShader = (light) => `
varying vec3 site,slope;
varying float above;
uniform sampler2D rockSkin;
${light}
void main(){
 vec3 n=normalize(slope),w=pow(abs(n),vec3(4.)),q=site/${float(ROCKS.tile)};
 w/=w.x+w.y+w.z;
 vec3 base=texture2D(rockSkin,q.zy).rgb*w.x+texture2D(rockSkin,q.xz).rgb*w.y+texture2D(rockSkin,q.xy).rgb*w.z;
 base*=mix(${float(ROCKS.damp)},1.,smoothstep(${ROCKS.wet.map(float).join(',')},above+.12*(base.g-.3)));
 gl_FragColor=vec4(illuminate(site,n,base,vec3(0.)),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

// A library boulder with its edges worn round, one metre of radius and of height, foot at 0.
function wornRock(seed) {
  const {group, dispose} = createRocks({mode: 'boulder', environment: 'coast', seed, material: new T.Material()});
  const hull = group.children[0].geometry.clone();
  dispose();
  hull.deleteAttribute('uv');
  hull.deleteAttribute('normal');
  const geometry = mergeVertices(hull, 0.02);
  hull.dispose();
  geometry.computeBoundingBox();
  const {min, max} = geometry.boundingBox;
  geometry.translate(-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2);
  geometry.scale(2 / (max.x - min.x), 1 / (max.y - min.y), 2 / (max.z - min.z));
  geometry.computeVertexNormals();
  return geometry;
}

// rocks: {x, z, size, level} of river.js. falls: findFalls. free(x, z, radius): whether a rock may stand there.
export function createRiverRocks({rocks, falls, free, skin, light}) {
  const material = new T.ShaderMaterial({
    defines: light.defines,
    uniforms: {...light.uniforms, rockSkin: {value: skin}},
    vertexShader,
    fragmentShader: fragmentShader(light.glsl),
  });
  const group = new T.Group();
  group.name = 'River rocks';
  const batches = ROCKS.shapes.map((seed) => {
    const geometry = wornRock(seed),
      water = new T.InstancedBufferAttribute(new Float32Array(ROCKS.most), 1);
    geometry.setAttribute('water', water);
    const mesh = new T.InstancedMesh(geometry, material, ROCKS.most);
    mesh.frustumCulled = false;
    mesh.count = 0;
    group.add(mesh);
    return {mesh, water};
  });
  const inRiver = createLookup(rocks),
    atFalls = createLookup(falls),
    last = new T.Vector3(Infinity, 0, 0),
    dummy = new T.Object3D();
  function place(x, z, size, water, foot, top) {
    if (!free(x, z, size)) return;
    const pick = hash2(x, z, 1),
      {mesh, water: levels} = batches[Math.floor(pick * batches.length)];
    if (mesh.count === ROCKS.most) return;
    dummy.position.set(x, foot, z);
    dummy.rotation.set(0, hash2(x, z, 2) * 2 * Math.PI, 0);
    dummy.scale.set(size, top - foot, size * T.MathUtils.lerp(...ROCKS.flat, hash2(x, z, 3)));
    dummy.updateMatrix();
    mesh.setMatrixAt(mesh.count, dummy.matrix);
    levels.setX(mesh.count++, water);
  }
  return {
    group,
    update(p) {
      if (!group.visible || last.distanceTo(p) < ROCKS.move) return;
      last.copy(p);
      for (const {mesh} of batches) mesh.count = 0;
      for (const {x, z, size, level: y} of inRiver(p.x, p.z, ROCKS.river)) {
        if (Math.abs(y - p.y) < ROCKS.river) place(x, z, size, y, y - ROCKS.foot, y + ROCKS.proud * size);
      }
      for (const f of atFalls(p.x, p.z, ROCKS.fall)) {
        const {lip: y, foot} = f;
        if (Math.abs(y - p.y) > ROCKS.fall) continue;
        FRAME.forEach(({along, side, size: sizes}, k) => {
          const size = T.MathUtils.lerp(...sizes, hash2(f.x + k, f.z, 4)),
            x = f.x + f.dx * f.run * along - f.dz * side * f.half,
            z = f.z + f.dz * f.run * along + f.dx * side * f.half,
            level = along < 0.5 ? y : foot;
          place(x, z, size, level, foot - size, level + size * 0.55);
        });
      }
      for (const {mesh, water} of batches) mesh.instanceMatrix.needsUpdate = water.needsUpdate = true;
    },
    dispose() {
      group.removeFromParent();
      for (const {mesh} of batches) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      material.dispose();
    },
  };
}
