import {aircraftWeather} from './weather.js';
import {direct} from './free-flight.js';
import {flybyCamera} from './flyby-camera.js';
import {createChase, updateChase, frameTilt} from './chase.js';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {prepareTomcat} from './tomcat.js';
import {prepareCessna} from '../../demo-flyby/cessna.js';
import {ORBIT} from '../navigation.js';
import {basis} from './leg.js';

const {damp} = T.MathUtils;
// three.js's own operators, by the names of the looks.
const TONE = {
  None: T.NoToneMapping,
  AgX: T.AgXToneMapping,
  Neutral: T.NeutralToneMapping,
  ACES: T.ACESFilmicToneMapping,
  Reinhard: T.ReinhardToneMapping,
};
const DAYLIGHT = new T.Color(0xfff5dd),
  DUSK = new T.Color(0xffb26b),
  DAY_FILL = 0.42,
  GLOOM_DIMS = 0.6; // share of the sun a full front takes away
const cabin = new T.Vector3(0, 0.595, -0.895);
const jetCabin = new T.Vector3(0, 1.03, -4.25);
const axes = new T.Euler(0, 0, 0, 'YXZ');
export function setView(s, f, dt) {
  const sim = f.sim,
    local = f.frame ?? basis;
  // Vertical lift in a hover must not swing the chase camera overhead.
  const climb = f.hover ? 0 : Math.atan2(sim.vel.y, Math.hypot(sim.vel.x, sim.vel.z));
  f.climb = damp(f.climb || 0, climb, 3, dt);
  let bearing = f.heading + f.look;
  const chase = updateChase(f.chase ??= createChase(), f.jet ? 'jet' : f.hover ? 'helicopter' : 'cessna',
    sim.vel, dt, !f.cabin && !f.orbit && (!f.stream || f.started), 52, undefined, s.hold && dt === 0);
  if (f.block?.includes('Hold')) chase.blur = 0;
  f.fov = f.cabin ? 76 : chase.fov;
  let tilt = (f.cabin ? f.pitch - (f.jet ? 0.075 : 0.125) : f.climb - (f.jet ? 0.247 : 0.174)) + f.lift;
  let bank = f.cabin ? f.bank : Math.sin(f.bank) * 0.27;
  const offset = f.offset;
  if (f.cabin) offset.copy(f.jet ? jetCabin : cabin).applyQuaternion(sim.q);
  const free = direct(f) && !f.orbit && !f.orbitTarget;
  if (free) {
    flybyCamera(f, dt);
    axes.setFromQuaternion(f.rotation, 'YXZ');
    tilt = axes.x;
    bearing = -axes.y;
    bank = -axes.z;
  } else f.flybyRig = null;
  if (!f.cabin && !free && f.jet) {
    // Leave room beneath the nozzles for both plumes and the touch deck.
    const distance = Math.max(32, Math.min(64, (20 * innerHeight) / innerWidth)) * chase.scale;
    const elevation = (innerHeight < 480 ? 0.16 : 0.191) - f.climb - f.lift;
    tilt = frameTilt(tilt, elevation, f.fov);
    const arm = distance * Math.cos(elevation);
    offset.set(-Math.sin(bearing) * arm, distance * Math.sin(elevation), Math.cos(bearing) * arm);
  } else if (!f.cabin && !free) {
    const trail = Math.max(f.hover ? 26 : 21, (17 * innerHeight) / innerWidth) * chase.scale;
    const rise = (innerHeight < 480 ? 0.216 : 0.255) - f.climb - f.lift;
    tilt = frameTilt(tilt, Math.atan(rise), f.fov);
    offset.set(
      -Math.sin(bearing) * trail,
      trail * rise,
      Math.cos(bearing) * trail,
    );
  }
  f.eye.copy(sim.pos).add(offset);
  s.up.copy(local.normal(f.eye.x, f.eye.z));
  s.east.copy(local.east).multiplyScalar(Math.cos(bearing)).addScaledVector(local.south, Math.sin(bearing));
  s.north.crossVectors(s.up, s.east).normalize();
  s.east.crossVectors(s.north, s.up).normalize();
  s.km = f.eye.y * 0.001;
  s.tilt = Math.PI / 2 + tilt;
  s.roll = bank;
  if (f.orbit) {
    s.km *= Math.pow((f.apex ?? ORBIT) / s.km, f.orbit);
    s.tilt *= Math.pow(1 - f.orbit, 5);
    s.roll *= 1 - f.orbit;
  }
  s.routeTime = f.time;
  s.future = {x: sim.pos.x + sim.vel.x * 6, z: sim.pos.z + sim.vel.z * 6};
  if (!free) f.rotation.setFromEuler(axes.set(tilt, -bearing, -bank));
}
export function aircraftView(renderer, signal, helicopter) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(52, 1, 0.04, 160);
  const sky = new T.HemisphereLight(0xfffaff, 0x939578),
    sun = new T.DirectionalLight(0xfff5dd);
  scene.add(sky, sun);
  const weather=aircraftWeather(scene,signal);
  const fleet = new Map(),
    requests = new Map();
  function release() {
    const mats = new Set(),
      tex = new Set();
    scene.traverse((o) => {
      o.geometry?.dispose();
      for (const m of [o.material].flat()) if (m) mats.add(m);
    });
    for (const m of mats) {
      for (const t of Object.values(m)) if (t?.isTexture) tex.add(t);
      m.dispose();
    }
    for (const t of tex) {
      t.dispose();
      if (signal.aborted) t.image?.close?.();
    }
  }
  signal.addEventListener('abort', release, {once: true});
  renderer.domElement.addEventListener('webglcontextlost', release, {signal});
  async function load(jet) {
    const path = jet
      ? new URL('./tomcat.glb', import.meta.url)
      : new URL('../../demo-flyby/assets/cessna.glb', import.meta.url);
    const response = await fetch(path, {signal});
    if (!response.ok) throw Error('Missing aircraft');
    const gltf = await new GLTFLoader().parseAsync(await response.arrayBuffer(), '');
    const craft = jet ? prepareTomcat(gltf.scene) : prepareCessna(gltf.scene);
    fleet.set(jet, craft);
    craft.model.visible = false;
    scene.add(craft.model);
    if (signal.aborted) release();
  }
  return {
    helicopter,
    load(jet = false) {
      if (!requests.has(jet))
        requests.set(
          jet,
          load(jet).catch((e) => {
            requests.delete(jet);
            throw e;
          }),
        );
      return requests.get(jet);
    },
    // look: the settings of the post pass, which has already run.
    draw(s, light, dt, look, gain = 1, fill = 0) {
      const f = s.plane;
      const craft = f?.helicopter ?? fleet.get(!!f?.jet);
      if (!craft || !f || f.orbit > 0 || (f.stream && !f.started)) return;
      const sim = f.sim,
        local = f.frame ?? basis;
      const day = T.MathUtils.smoothstep(local.up.dot(light.sun), -0.08, 0.37);
      const {front, dusk} = s.sky,
        brightness = day * (1 - GLOOM_DIMS * Math.min(1, front.x));
      sun.color.copy(DAYLIGHT).lerp(DUSK, dusk);
      sun.position
        .set(local.east.dot(light.sun), local.up.dot(light.sun), local.south.dot(light.sun))
        .normalize();
      sun.intensity = 2.3 * brightness;
      sky.intensity = 0.27 + 1.8*(s.sky.pulse||0) + (1.5 + DAY_FILL * fill) * brightness;
      if (!f.hover) craft.model.quaternion.copy(sim.q);
      for (const entry of fleet.values()) entry.model.visible = entry === craft && !(f.jet && f.cabin);
      if (craft.glass) craft.glass.opacity = f.cabin ? 0.08 : 0.55;
      craft.update(s.hold ? 0 : dt, sim, day);
      camera.position.copy(f.offset);
      camera.quaternion.copy(f.rotation);
      camera.aspect = innerWidth / innerHeight;
      camera.fov = f.fov;
      camera.updateProjectionMatrix();
      weather(s,camera,s.hold?0:Math.min(.1,dt),day);
      const clear = renderer.autoClear;
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.toneMapping = TONE[look.toneMap];
      renderer.toneMappingExposure = look.exposure * gain;
      // Borrow the already loaded Flyby model for this pass only. Restore
      // its parent and local transform before contact or a bay transfer.
      const model = f.hover && !f.cabin ? craft.model : null;
      const owner = model?.parent, visible = model?.visible;
      if (model) {
        scene.add(model);
        model.visible = true;
        model.quaternion.copy(sim.q);
      }
      try {
        renderer.render(scene, camera);
      } finally {
        if (model) {
          owner.add(model);
          model.visible = visible;
          model.quaternion.identity();
        }
      }
      renderer.toneMapping = T.NoToneMapping;
      renderer.toneMappingExposure = 1;
      renderer.autoClear = clear;
    },
  };
}
