import * as T from 'three';
import {makeDetector} from './airframe.js';
import {splitSkin} from './skin.js';
import {simulateWreck} from './dynamics.js';
import {makeShadows} from './shadows.js';
import {profileFor} from './vehicle.js';
import {makeEffects} from './effects.js';

const labels = {
  port: 'Left wing',
  starboard: 'Right wing',
  engine: 'Nose',
  tail: 'Tail',
  gear: 'Landing gear',
  cabin: 'Cabin',
};
export async function createCrash({scene, camera, scenery, rig, sim, sound, renderer, volumeEnabled}) {
  let detect = makeDetector(scenery, camera.position);
  const layer = new T.Group();
  scene.add(layer);
  layer.visible = false;
  // Render in the world pass so hills and the sea occlude the wreckage.
  layer.add(new T.HemisphereLight(0xfffaf3, 0x8491a8, 1.5));
  const model = rig.getObjectByName('plane');
  const stock = model ? splitSkin(model) : null;
  let skin = stock,
    profile,
    vehicle;
  const skins = new Map();
  if (skin) layer.add(...Object.values(skin.groups));
  const shadows = makeShadows(layer, (x, z) => scenery.buildings?.surface(x, z)?.y ?? scenery.clearance(x, z));
  const fx = await makeEffects(layer, scenery, renderer, volumeEnabled);
  let wreck, first, heading;
  const target = new T.Vector3(),
    behind = new T.Vector3(),
    up = new T.Vector3(0, 1, 0);
  function reset() {
    layer.visible = false;
    wreck = first = null;
    fx.clear();
  }
  return {
    reset,
    select(craft) {
      vehicle = craft;
      profile = craft ? profileFor(craft) : null;
      detect = makeDetector(scenery, camera.position, profile?.probes);
      if (skin) for (const m of Object.values(skin.groups)) m.removeFromParent();
      if (craft && !skins.has(craft.id)) skins.set(craft.id, splitSkin(craft.model, profile));
      skin = craft ? skins.get(craft.id) : stock;
      if (skin) layer.add(...Object.values(skin.groups));
    },
    get active() {
      return !!wreck;
    },
    get slow() {
      return wreck && wreck.age < 1.6;
    },
    get report() {
      const n = wreck.free.size;
      const label =
        wreck.soft && !n
          ? 'Touchdown'
          : first.wall
            ? 'Wall strike'
            : first.building
              ? 'Roof strike'
              : (first.wet
                  ? 'Water'
                  : (profile?.labels[Object.keys(profile.parts).indexOf(first.key) - 1] ?? labels[first.key])) +
                ' impact';
      return (
        label +
        ' · ' +
        Math.round(first.speed * 3.6) +
        ' km/h · ' +
        (n ? n + (n === 1 ? ' part' : ' parts') + ' detached' : 'Intact')
      );
    },
    check(landing, contact) {
      if (landing?.grounded && sim.speed === 0) return false;
      const hit = contact ?? detect(sim, landing?.grounded);
      if (!hit) return false;
      if (landing?.accept(hit)) {
        sound(hit, true);
        return false;
      }
      if (landing) hit.rejected = true;
      first = hit;
      heading = Math.atan2(-sim.vel.x, -sim.vel.z);
      layer.visible = true;
      wreck = simulateWreck(
        sim,
        hit,
        scenery,
        camera.position,
        (...args) => {
          fx.hit(...args, vehicle?.id);
          sound(args[0], args[3]);
        },
        profile,
      );
      return true;
    },
    step(dt) {
      wreck.advance(dt);
    },
    draw(dt, orbit, lift) {
      wreck.pose(skin.groups);
      shadows.update(skin.groups, profile?.parts);
      const blend = T.MathUtils.smoothstep(wreck.age, 0, 2.5);
      const distance =
        (profile?.radius ?? 1) *
        Math.max(15.8 / camera.aspect, (wreck.free.size > 2 ? 23 : 19) * (1 - blend) + 14 * blend);
      const elevation = T.MathUtils.clamp(lift + 0.1 * blend, 0.09, 1.34);
      behind.set(
        Math.sin(heading + orbit) * Math.cos(elevation),
        Math.sin(elevation),
        Math.cos(heading + orbit) * Math.cos(elevation),
      );
      target.copy(sim.pos).lerp(first.point, 0.4 * (1 - T.MathUtils.smoothstep(wreck.age, 0.35, 1.35)));
      target.y += 0.45 * (profile?.radius ?? 1);
      camera.position.copy(target).addScaledVector(behind, distance);
      camera.position.y = Math.max(
        camera.position.y,
        Math.max(
          scenery.height(camera.position),
          scenery.buildings?.surface(camera.position.x, camera.position.z)?.y ?? 0,
        ) + 1.8,
      );
      camera.up.copy(up);
      camera.lookAt(target);
      camera.rotateZ(0.023 * Math.exp(-wreck.age * 5) * Math.sin(48 * wreck.age));
      fx.advance(dt, sim, wreck, first.wet, camera);
    },
    dispose() {
      shadows.dispose();
      fx.dispose();
      stock?.dispose();
      for (const cache of skins.values()) cache.dispose();
      layer.removeFromParent();
    },
  };
}
