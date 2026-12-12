import * as THREE from 'three';
import {Body, Box, Vec3, World} from 'cannon-es';
import {Buoyancy, SphereInteractor, SurfaceProbes} from '../../src/water/index.js';
import {SprayPump} from '../../src/particles/water/index.js';
import {cannonBody} from '../kit/cannon-body.js';

export function createOceanFloat(scene, ocean, emitSplash) {
 const world = new World({gravity: new Vec3(0, -9.81, 0)});
 const size = new THREE.Vector3(2.1, 1.2, 2.6), half = size.clone().multiplyScalar(.5);
 const body = new Body({mass: 15, shape: new Box(new Vec3(half.x, half.y, half.z))});
 const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z),
  new THREE.MeshStandardMaterial({color: 0xf1a240, roughness: .7}));
 mesh.visible = false;
 scene.add(mesh);
 const adapter = cannonBody(body);
 const buoyancy = new Buoyancy(adapter, new THREE.Vector3(), size, {}, 1,
  count => new SurfaceProbes(ocean.fft, count));
 const interactor = new SphereInteractor(mesh, new THREE.Vector3(0, 0, half.z), half,
  {radius: .55, strength: .8, wakeFadeSpeed: 4});
 const pump = new SprayPump(adapter, [{outwardLocal: new THREE.Vector3(0, 0, 1)}], {continuous: false}, emitSplash);
 const direction = new THREE.Vector3();
 let active = false, accumulator = 0, mode = 'sphere', removeFootprint;
 function syncFootprint() {
  if (active && mode === 'footprint') {
   removeFootprint ??= ocean.obstacles.add(mesh.geometry, mesh, () => {
    const sample = buoyancy.extraSample(0);
    return sample.valid ? sample.height : undefined;
   });
  } else if (removeFootprint) {
   removeFootprint();
   removeFootprint = undefined;
  }
 }
 return {
  get active() { return active; },
  get submergedFraction() { return buoyancy.submergedFraction; },
  setMode(value) {
   mode = value;
   interactor.primed = false;
   syncFootprint();
  },
  drop(camera) {
   camera.getWorldDirection(direction);
   body.position.set(camera.position.x + direction.x * 13, 2.8, camera.position.z + direction.z * 13);
   body.velocity.set(direction.x * 1.5, 0, direction.z * 1.5);
   body.angularVelocity.set(0, .1, 0);
   body.quaternion.setFromEuler(.12, Math.atan2(direction.x, direction.z), -.1);
   if (!active) world.addBody(body);
   active = mesh.visible = true;
   accumulator = 0;
   interactor.primed = false;
   mesh.position.copy(body.position);
   mesh.quaternion.copy(body.quaternion);
   syncFootprint();
  },
  step(dt) {
   if (!active) return;
   buoyancy.probes.collect();
   accumulator += dt;
   const fixed = 1 / 120;
   while (accumulator >= fixed) {
    buoyancy.step();
    world.step(fixed);
    accumulator -= fixed;
   }
   mesh.position.copy(body.position);
   mesh.quaternion.copy(body.quaternion);
   const sample = buoyancy.extraSample(0);
   if (mode === 'sphere') interactor.update(ocean.wake, dt, sample.valid ? sample.height : undefined);
   pump.step(dt, () => sample, (_, out) => mesh.localToWorld(out.copy(interactor.centerOffset)), body.angularVelocity.y * 180 / Math.PI);
  },
  issue(time, cameraPosition) {
   if (!active) return;
   buoyancy.updateProbePoints();
   mesh.localToWorld(buoyancy.extraProbe(0).copy(interactor.centerOffset));
   buoyancy.probes.issue(time, cameraPosition);
  },
  dispose() {
   removeFootprint?.();
   buoyancy.dispose();
   if (active) world.removeBody(body);
   scene.remove(mesh);
   mesh.geometry.dispose();
   mesh.material.dispose();
  },
 };
}
