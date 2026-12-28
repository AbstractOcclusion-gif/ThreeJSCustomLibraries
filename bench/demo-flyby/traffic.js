import * as T from 'three';
import {makeRoutes} from './boat-routes.js';
import {hull, hullMaterial, floatingPose} from './moorings.js';
import {makeWakes} from './wakes.js';

export function movingBoats(renderer, scene, terrain, water, field, settings) {
  const boats = makeRoutes();
  const mesh = new T.InstancedMesh(
    hull('launch'),
    hullMaterial(terrain.shared, terrain.illumination),
    boats.length,
  );
  mesh.name = 'Coastal launches';
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const paint = new T.Color(),
    pose = floatingPose(field.height);
  const wakes = makeWakes(renderer, scene, water, field, boats);
  scene.add(mesh);
  let clock = 0;
  return {
    boats,
    advance(dt) {
      clock += dt;
      for (const boat of boats) boat.at(clock);
    },
    follow(camera, height) {
      const {
        body: {position: p},
        direction: f,
      } = boats[0];
      // Elevated rear quarter, with space behind the transom for the wake.
      camera.position.set(p.x - 47 * f.x - 32 * f.z, height, p.z - 47 * f.z + 32 * f.x);
      camera.lookAt(p.x - 14 * f.x, 0, p.z - 14 * f.z);
    },
    update(camera, dt) {
      const active = settings.traffic.value && !terrain.seabed.exposeBed.value;
      wakes.update(clock, dt, camera, active && settings.wakes.value, settings.wakeOpacity.value);
      let count = 0;
      if (active)
        for (const boat of boats) {
          const {
            body: {position: p},
            direction: f,
            length,
          } = boat;
          const eye = camera.position;
          const distanceSq = eye.distanceToSquared(p);
          if (distanceSq > 1250 ** 2) continue;
          const motion = terrain.seabed.boatMotion.value && distanceSq < 550 ** 2;
          mesh.setMatrixAt(count, pose(p.x, p.z, Math.atan2(f.z, f.x), length, eye, motion));
          mesh.setColorAt(count++, paint.set(boat.paint));
        }
      mesh.count = count;
      mesh.visible = count > 0;
      if (count) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
      }
    },
    dispose() {
      wakes.dispose();
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    },
  };
}
