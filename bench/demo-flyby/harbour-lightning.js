import * as T from 'three';
import {createLightning} from '../../src/weather/three/lightning.js';

// Fixed moments and world-space offsets from the helipad, all inside the passing cell.
// The hold on the first stroke keeps a 30 Hz renderer from skipping the flash.
export const strikes = [
  {at: 15, x: -678, z: -460},
  {at: 23, x: -412, z: -150},
  {at: 32, x: -145, z: -234},
  {at: 40, x: 194, z: -103},
];
export function stroke(age) {
  if (age < 0 || age > 0.55) return 0;
  return Math.exp(-Math.max(0, age - 0.065) * 17) + 0.46 * Math.exp(-Math.abs(age - 0.19) * 34);
}
export function strikePoint(event, anchor, scenery) {
  const x = anchor.x + event.x,
    z = anchor.z + event.z;
  const top = scenery.buildings.surface(x, z)?.y ?? 0;
  return new T.Vector3(x, Math.max(0, scenery.ground(x, z), top), z);
}

// Retain the weather tool's branched path. Turn the segment pairs of its crossed
// ribbons into one camera-facing strip batch so subpixel channels still bloom.
function channel(start, hit) {
  const source = new T.Group();
  const path = createLightning(source);
  const positions = source.children.find((o) => o.isMesh).geometry.attributes.position;
  const vertices = [],
    along = [],
    edge = [];
  function add(from, to, scale) {
    path.strike(from, to);
    const main = [];
    const read = (i, j) =>
      new T.Vector3().fromBufferAttribute(positions, i).lerp(new T.Vector3().fromBufferAttribute(positions, j), 0.5);
    for (let i = 0; i < positions.count; i += 12) {
      const a = read(i, i + 5),
        b = read(i + 1, i + 2);
      const trunk = Math.abs(positions.getX(i) - positions.getX(i + 5)) > 0.24;
      if (trunk) main.push(b);
      for (const [p, side] of [
        [a, -1],
        [a, 1],
        [b, 1],
        [b, 1],
        [b, -1],
        [a, -1],
      ]) {
        vertices.push(p.x, p.y, p.z);
        along.push(b.x - a.x, b.y - a.y, b.z - a.z);
        edge.push(side, scale * (trunk ? 1 : 0.36));
      }
    }
    return main;
  }
  const trunk = add(start, hit, 1);
  for (const [index, dx, dz, drop] of [
    [14, -64, 51, 0.65],
    [18, 47, -46, 0.76],
    [21, -27, 34, 0.84],
  ]) {
    const a = trunk[index];
    if (!a) continue;
    add(a, new T.Vector3(a.x + dx, T.MathUtils.lerp(a.y, hit.y, drop), a.z + dz), 0.46);
  }
  path.dispose();
  const geo = new T.BufferGeometry();
  for (const [key, data, size] of [
    ['position', vertices, 3],
    ['along', along, 3],
    ['edge', edge, 2],
  ])
    geo.setAttribute(key, new T.Float32BufferAttribute(data, size));
  return geo;
}
export function harbourLightning(scene, anchor, scenery, uniform) {
  const energy = {value: 0};
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms: {energy},
    vertexShader: `
    attribute vec3 along;
    attribute vec2 edge;
    varying vec2 band;
    void main(){
      vec4 p=modelViewMatrix*vec4(position,1.);
      vec2 axis=(mat3(modelViewMatrix)*along).xy;
      vec2 normal=normalize(vec2(-axis.y,axis.x)+vec2(.0001));
      float width=clamp(-p.z*.033,1.,38.)*sqrt(edge.y);
      p.xy+=normal*edge.x*width;
      band=edge;
      gl_Position=projectionMatrix*p;
    }`,
    fragmentShader: `
    uniform float energy;
    varying vec2 band;
    void main(){
      float r=abs(band.x);
      float halo=exp(-r*4.8);
      float core=1.-smoothstep(.012,.14,r);
      vec3 colour=vec3(.34,.66,1.8)*halo+vec3(6.,7.,9.)*core;
      gl_FragColor=vec4(colour*energy*band.y,1.);
    }`,
  });
  const cache = new Map();
  let current = null,
    previous = -1,
    pending = null;
  const hit = uniform.value;
  function hide() {
    if (current) current.visible = false;
    current = null;
    hit.w = 0;
  }
  return {
    reset() {
      hide();
      previous = -1;
      pending = null;
    },
    update(time, enabled, dt, camera, audio) {
      hide();
      if (!enabled) {
        previous = -1;
        pending = null;
        return;
      }
      if (time < previous) pending = null;
      for (const event of strikes) {
        const age = time - event.at,
          light = stroke(age);
        if (!light) continue;
        if (!cache.has(event)) {
          const point = strikePoint(event, anchor, scenery);
          const top = point.clone().add(new T.Vector3(-62, 710, 38));
          const mesh = new T.Mesh(channel(top, point), mat);
          mesh.frustumCulled = false;
          mesh.renderOrder = 8;
          scene.add(mesh);
          cache.set(event, {mesh, point});
        }
        const {mesh, point} = cache.get(event);
        current = mesh;
        mesh.visible = true;
        energy.value = light;
        hit.set(point.x, point.y, point.z, light);
        // One acoustic event per channel. Seeking through the timeline is silent.
        if (previous >= 0 && previous < event.at && dt > 0 && age <= dt + 0.001)
          pending = {point, delay: camera.distanceTo(point) / 343 - age};
        break;
      }
      if (pending && dt > 0) {
        if (pending.delay <= 0) {
          audio.thunder(pending.point);
          pending = null;
        } else pending.delay -= dt;
      }
      previous = time;
    },
    dispose() {
      for (const {mesh} of cache.values()) {
        scene.remove(mesh);
        mesh.geometry.dispose();
      }
      mat.dispose();
      cache.clear();
    },
  };
}
