// Private offline option. Opel GT Retopo by systmh, CC BY-NC-SA 4.0.
// See the drive menu for the model source and adaptation credits.
import {gtSignals} from './gt-lamps.js';
import {createWipers} from './gt-windscreen.js';
import {speedometer} from './gt-dial.js';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const wheelNames = ['lWheelGroup', 'rWheelGroup', 'slick1', 'slick2'];
const box = (node) => new T.Box3().setFromObject(node, true);
const centre = (b) => b.getCenter(new T.Vector3());
const dimensions = (b) => b.getSize(new T.Vector3());
const offset = (v) => new T.Matrix4().makeTranslation(-v.x, -v.y, -v.z);
export async function loadOpel(living) {
  return rigOpel(await new GLTFLoader().loadAsync('/flyby/opel-gt.glb'), living);
}

export function rigOpel({scene, animations}, living = true) {
  scene.updateMatrixWorld(true);
  const find = (name) => {
    const part = scene.getObjectByName(name);
    if (!part) throw Error('Missing Opel part ' + name);
    return part;
  };
  const shell = box(find('body'));
  const scale = 4.1 / dimensions(shell).z;
  const axles = wheelNames.map((name) => box(find(name)));
  const [front, , rear] = axles.map(centre);
  // Level the axle centres, then match the shared rolling radius in createVehicle.
  const level = new T.Matrix4().makeRotationX(Math.atan2(front.y - rear.y, front.z - rear.z));
  level.scale(new T.Vector3(scale, scale, scale));
  const radii = axles.map((b) => (dimensions(b).y * scale) / 2);
  const radius = (radii[0] + radii[2]) / 2;
  const origin = centre(shell).applyMatrix4(level);
  origin.y = front.applyMatrix4(level).y - radius;
  const base = offset(origin).multiply(level);
  const hubs = axles.map((b) => centre(b).applyMatrix4(base));
  const buckets = new Map(
    [...wheelNames, 'wheel', 'shell', 'lamps', 'groundPlane'].map((name) => [name, []]),
  );
  const resources = new Set();
  const paint = new Set(),
    glass = new Set();
  scene.traverse((node) => {
    if (!node.isMesh) return;
    const m = node.material;
    resources.add(node.geometry);
    resources.add(m);
    for (const item of Object.values(m)) if (item?.isTexture) resources.add(item);
    let group = 'shell';
    node.traverseAncestors((parent) => {
      if (buckets.has(parent.name)) group = parent.name;
      if (living && parent.name === 'wipers') group = 'groundPlane';
      if (parent.name === 'headlightsTransform') group = 'lamps';
    });
    buckets.get(group).push(node);
    if (m.name === 'glass') {
      m.depthWrite = false;
      m.forceSinglePass = true;
      m.opacity = 0.4;
      m.metalness = 0.15;
      glass.add(m);
    }
    if (m.name === 'bodyMAT') {
      m.metalness = 0.31;
      paint.add(m);
    }
  });
  // Bake each rigid part in its own local frame. Only the two lamp groups
  // retain their exporter hierarchy and animation pivots.
  function bake(key, transform) {
    const holder = new T.Group();
    const batches = new Map();
    for (const node of buckets.get(key)) {
      const g = node.geometry.clone().applyMatrix4(transform.clone().multiply(node.matrixWorld));
      g.deleteAttribute('uv1');
      if (!batches.has(node.material)) batches.set(node.material, []);
      batches.get(node.material).push(g);
      node.removeFromParent();
    }
    for (const [material, list] of batches) {
      const g = list.length === 1 ? list[0] : mergeGeometries(list);
      if (!g) throw Error('Unable to batch ' + key);
      resources.add(g);
      holder.add(new T.Mesh(g, material));
    }
    return holder;
  }
  for (const node of buckets.get('groundPlane')) node.removeFromParent();
  const wheels = wheelNames.map((name, i) => {
    const ratio = radius / radii[i];
    return bake(name, new T.Matrix4().makeScale(1, ratio, ratio).multiply(offset(hubs[i])).multiply(base));
  });
  const pivot = centre(box(find('wheel'))).applyMatrix4(base);
  const steering = bake('wheel', offset(pivot).multiply(base));
  steering.position.copy(pivot);
  const dial = typeof document === 'undefined' ? null : speedometer(pivot.x, resources);
  const axis = new T.Vector3(0, -0.215, 0.977).transformDirection(base);
  const body = bake('shell', base);
  if (dial) body.add(dial.dial);
  const signal = living ? gtSignals(body) : null;
  const wipers = living ? createWipers(body, resources) : null;
  // A soft instrument glow separates the rim from the dark dash at night.
  for (const node of steering.children) {
    node.material = node.material.clone();
    node.material.emissive.setHex(0x282529);
    resources.add(node.material);
  }
  const mount = new T.Group();
  mount.matrixAutoUpdate = false;
  mount.matrix.copy(base);
  mount.add(scene);
  body.add(mount, steering);
  const lamps = new Set();
  for (const node of buckets.get('lamps')) {
    if (node.material.name !== 'bodyMAT') continue;
    const lens = node.material.clone();
    node.material = lens;
    lamps.add(lens);
    resources.add(lens);
  }
  const mixer = new T.AnimationMixer(scene);
  const tracks = animations[0].tracks.filter((t) => /^[lr]Headlight\./.test(t.name));
  mixer.clipAction(new T.AnimationClip('lamps', 13, tracks)).play();
  let opening = -1;
  return {
    body,
    wheels,
    wipers,
    centreZ: 0,
    size: dimensions(shell).multiplyScalar(scale),
    eye: new T.Vector3(2.399, 6.83, -2.36).applyMatrix4(base),
    mass: 1050,
    tune: {fourWheelDrive: 0, engineTorque: 215},
    layout: {
      halfTrack: (hubs[0].x - hubs[1].x) / 2,
      frontAxle: hubs[0].z,
      rearAxle: hubs[2].z,
      wheelRadius: radius,
      wheelWidth: dimensions(axles[0]).x * scale,
    },
    animate(dt, lights, steer, braking, cabin, speed = 0, flash = 0) {
      signal?.(flash);
      dial?.update(speed, cabin);
      steering.setRotationFromAxisAngle(axis, steer * 2.7);
      const target = Number(lights);
      if (opening !== target) {
        opening = opening < 0 ? target : T.MathUtils.clamp(opening + ((lights ? 1 : -1) * dt) / 0.6, 0, 1);
        mixer.setTime(11.94 + 0.6 * opening);
      }
      const power = T.MathUtils.smoothstep(opening, 0.68, 1);
      for (const m of lamps) m.emissiveIntensity = power * 4;
      for (const m of paint) m.emissiveIntensity = braking ? 2.8 : lights ? 0.72 : 0.04;
      for (const m of glass) m.visible = !cabin;
      return power;
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
      for (const resource of resources) resource.dispose();
    },
  };
}
