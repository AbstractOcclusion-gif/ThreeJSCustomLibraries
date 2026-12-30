// The skiff at anchor: it floats on the drawn sea, pulls on a rope to an anchor on the ground, and its exclusion hull keeps it dry.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {createThreeCableView, createVerletCable} from '../../src/cable/index.js';
import {createFixedStep} from '../../src/core/fixed-step.js';
import {applyShoreWetness} from '../../src/terrain/index.js';
import {Buoyancy, Interactable, RigidBody, SurfaceProbes} from '../../src/water/index.js';
import {ANCHOR, SKIFF} from './layout.js';

const MESH_URL = new URL('../../assets/diorama/skiff.glb', import.meta.url).href, HULL = 'ExclusionHull';
const CENTRE = 0;   // extra probe: the water under the middle of the boat

// What the rope does to the bow, m/s2 in the plane: nothing while it is slack, then a damped pull towards the anchor.
export function mooringPull(bow, velocity, anchor, {scope, stiffness, damping}, out) {
  out.set(anchor.x - bow.x, 0, anchor.z - bow.z);
  const away = out.length(), taut = away - scope;
  if (taut <= 0) return out.set(0, 0, 0);
  out.divideScalar(away);
  return out.multiplyScalar(Math.max(0, taut * stiffness - velocity.dot(out) * damping));
}

function anchorGeometry({length, thickness}) {
  const at = (geometry, x, y, z, turn = [0, 0, 0]) => geometry.rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]).translate(x, y, z);
  const bar = (long, thick = thickness) => new THREE.CylinderGeometry(thick, thick, long, 8), arm = length * .38, quarter = Math.PI / 2;
  // Upright: the ring on top, the stock across the arms.
  return mergeGeometries([
    at(bar(length), 0, length / 2, 0),
    at(bar(length * .8, thickness * .8), 0, length * .9, 0, [quarter, 0, 0]),
    at(new THREE.TorusGeometry(thickness * 2.4, thickness * .5, 6, 16), 0, length + thickness * 2.4, 0),
    at(new THREE.TorusGeometry(arm, thickness, 6, 20, Math.PI * .8), 0, arm, 0, [0, 0, Math.PI * 1.1]),
    ...[-1, 1].map(side => at(new THREE.ConeGeometry(thickness * 3.4, thickness * 7, 4).scale(1, 1, .45), side * arm * .95, arm * .75, 0, [0, 0, -side * .35])),
  ].map(geometry => geometry.toNonIndexed()));
}

// ground: (x, z) -> height. bounds: of the drawn sea.
export async function createSkiff({scene, ocean, ground, bounds}) {
  const {scene: model} = await new GLTFLoader().loadAsync(MESH_URL), group = new THREE.Group();
  const hull = model.getObjectByName(HULL);
  if (!hull) throw Error(`The skiff has no ${HULL} mesh`);
  // Its keel on 0, its bow along +Z.
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(hull), size = box.getSize(new THREE.Vector3()), scale = SKIFF.length / size.z;
  model.scale.multiplyScalar(scale);
  model.position.sub(box.getCenter(new THREE.Vector3()).setY(box.min.y).multiplyScalar(scale));
  size.multiplyScalar(scale);
  group.add(model);
  model.traverse(mesh => { if (mesh.isMesh) mesh.castShadow = mesh.receiveShadow = mesh !== hull; });
  hull.visible = false;
  const removeHull = ocean.exclusion.add(hull.geometry, hull);

  const floating = new THREE.Vector3(size.x, size.y * SKIFF.floating, size.z), centre = new THREE.Vector3(0, floating.y / 2, 0);
  const body = new RigidBody({boxSize: floating, centerOfMassLocal: centre});
  const buoyancy = new Buoyancy(body, centre, floating, SKIFF.buoyancy, 1, count => new SurfaceProbes(ocean.fft, count));
  const ripples = new Interactable(group, new THREE.Vector3(0, size.y / 2, 0), size.clone().multiplyScalar(.5), 0, SKIFF.ripples);

  const [anchorX, anchorZ] = ANCHOR.position, drift = new THREE.Vector3(SKIFF.drift[0], 0, SKIFF.drift[1]), way = drift.clone().normalize();
  const bed = ground(anchorX, anchorZ), iron = new THREE.MeshStandardMaterial(ANCHOR.look);
  applyShoreWetness(iron, ocean.shoreBinding, {bounds});
  const anchor = new THREE.Mesh(anchorGeometry(ANCHOR), iron);
  anchor.castShadow = anchor.receiveShadow = true;
  // Fallen towards the boat, one arm in the sand.
  anchor.position.set(anchorX, bed, anchorZ);
  anchor.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().setY(ANCHOR.lean).normalize());
  anchor.updateMatrixWorld(true);
  scene.add(anchor, group);

  // Where the rope holds it: bow towards the anchor.
  const reach = ANCHOR.scope + size.z / 2;
  body.position.set(anchorX + way.x * reach, -floating.y / SKIFF.buoyancy.buoyancy, anchorZ + way.z * reach);
  body.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-way.x, -way.z));
  body.applyTo(group);
  const bowLocal = new THREE.Vector3(0, size.y * SKIFF.ring[0], size.z * SKIFF.ring[1]), bow = body.localToWorldPoint(bowLocal), velocity = new THREE.Vector3(), pull = new THREE.Vector3();
  const eye = anchor.localToWorld(new THREE.Vector3(0, ANCHOR.length, 0));
  const rope = createVerletCable({from: bow, to: eye, preset: 'rope', floor: bed, tear: Infinity, ...ANCHOR.rope});
  const ropeView = createThreeCableView({scene, cable: {links: rope.links, profile: rope.profile}, cullDistance: ANCHOR.seenFrom});
  const clock = createFixedStep();
  let time = 0;

  return {
    group, hull, body, rope, buoyancy,
    // Before ocean.update: the boat answers to the last sea read back, and disturbs the next one.
    step(dt) {
      time += dt;
      buoyancy.probes.collect();
      const water = buoyancy.extraSample(CENTRE);
      if (water.valid) clock.advance(dt, step => {
        buoyancy.step();
        body.localToWorldPoint(bowLocal, bow);
        body.addForceAtPosition(mooringPull(bow, body.getPointVelocity(bow, velocity), eye, ANCHOR, pull), bow);
        body.addForce(drift);
        body.integrate(step);
      });
      body.applyTo(group);
      body.localToWorldPoint(bowLocal, bow);
      rope.step(dt);
      ropeView.update();
      ripples.update(ocean.wake, water.valid ? water.height : undefined);
    },
    // After ocean.update: ask where the sea stands around the boat.
    sample(camera) {
      buoyancy.updateProbePoints();
      buoyancy.extraProbe(CENTRE).copy(body.worldCenterOfMass);
      buoyancy.probes.issue(time, camera.position);
    },
    dispose() {
      removeHull(); buoyancy.dispose(); ropeView.dispose();
      anchor.geometry.dispose(); iron.dispose(); scene.remove(anchor, group);
      model.traverse(mesh => { if (!mesh.isMesh) return; mesh.geometry.dispose(); for (const value of Object.values(mesh.material)) if (value?.isTexture) value.dispose(); mesh.material.dispose(); });
    },
  };
}
