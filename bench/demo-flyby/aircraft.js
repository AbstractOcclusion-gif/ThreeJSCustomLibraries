import {makeAlloy} from './alloy.js';
import {prepareVehicle, sources, jetSource} from './fleet.js';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {prepareCessna} from './cessna.js';

const $ = (id) => document.getElementById(id);
async function glb(url, signal) {
  const response = await fetch(url, {signal});
  if (!response.ok || response.headers.get('content-type')?.includes('text/html')) throw Error('Aircraft unavailable');
  return new GLTFLoader().parseAsync(await response.arrayBuffer(), '');
}
function prepareRustborn(craft) {
  const model = craft.scene;
  const mixer = new T.AnimationMixer(model);
  mixer.clipAction(craft.animations[0]).play();
  const prop = model.getObjectByName('Prop');
  const surfaces = [
    ['TopRightWing', 1],
    ['BottomRighWing', 1],
    ['TopLeftWing', -1],
    ['BottomLeftWing', -1],
    ['BackLeftWing', 0],
    ['polySurface385', 0],
  ].map(([name, side]) => [model.getObjectByName(name), side]);
  let spin = 0;
  return {
    model,
    sound: prop.getWorldPosition(new T.Vector3()),
    update(dt, sim) {
      mixer.update(dt * 0.87);
      spin = (spin + dt * (26 + sim.rpm * 46)) % (2 * Math.PI);
      prop.rotation.z = spin;
      for (const [o, side] of surfaces) if (o) o.rotation.x = side ? 0.28 * sim.aileron * side : 0.32 * sim.elevator;
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
    },
  };
}
export async function loadAircraft(signal, renderer, host = null) {
  const [original, cessna] = await Promise.all([
    glb(new URL('./assets/plane.glb', import.meta.url), signal).then(prepareRustborn),
    glb(new URL('./assets/cessna.glb', import.meta.url), signal)
      .then((g) => prepareCessna(g.scene))
      .catch((error) => {
        if (signal.aborted) throw error;
        console.warn('Using Rustborn.', error.message);
        return null;
      }),
  ]);
  const prop = new T.Object3D();
  const rig = new T.Group();
  rig.add(prop, original.model);
  if (cessna) rig.add(cessna.model);
  const hangar = {cessna, rustborn: original};
  const jet = jetSource.startsWith('data:') ? jetSource : host?.jet ?? jetSource;
  await Promise.all(
    Object.entries({...sources, jet}).map(async ([id, url]) => {
      try {
        if (!url.startsWith('data:') && !import.meta.env?.DEV && url !== host?.jet) return;
        const craft = prepareVehicle(id, await glb(url, signal));
        hangar[id] = craft;
        rig.add(craft.model);
        if (!host) $(id).hidden = false;
      } catch (e) {
        if (signal.aborted) throw e;
        console.warn('Aircraft unavailable', id, e.message);
      }
    }),
  );
  const alloy = makeAlloy(renderer, hangar);
  let current;
  const aim = {aileron: 0, elevator: 0, rudder: 0, rpm: 0.65};
  const choose = (next) => {
    current = next;
    prop.position.copy(current.sound);
    for (const [id, craft] of Object.entries(hangar)) {
      if (!craft) continue;
      craft.model.visible = current === craft;
      if (!host) $(id).classList.toggle('selected', current === craft);
    }
    if (host) return;
    $('aircraftName').textContent = current.name?.toUpperCase() ?? (current === cessna ? 'CESSNA' : 'RUSTBORN');
    $('aircraftNote').hidden = current !== cessna;

    $('testTitle').textContent = (current.name ?? 'Cessna') + ' · Approaches';
    const vertical = current.id && current.id !== 'jet';
    $('wingStrike').textContent = vertical ? 'Edge strike' : 'Wing strike';
    $('noseDive').textContent = vertical ? 'Hard impact' : 'Nose dive';
    $('throttle').setAttribute('aria-label', vertical ? 'Lift' : 'Throttle');
    $('rainFlight').hidden = !!current.id;
    $('flightTests').hidden = current === original;
    $('attitude').hidden = !!vertical || !$('gauge').checked;
    $('hover').hidden = !vertical;
  };
  choose(cessna ?? original);
  if (!host) $('aircraftControls').hidden = $('cessnaCredit').hidden = !cessna;
  if (!host) $('loadingPlane').textContent = $('aircraftName').textContent;
  return {
    rig,
    prop,
    available: Object.keys(hangar).filter(id=>hangar[id]),
    select(id) {
      if (!hangar[id]) throw Error('Aircraft unavailable: '+id);
      choose(hangar[id]);
    },
    get helicopter() {
      return hangar.helicopter;
    },
    get craft() {
      return current?.id ? current : null;
    },
    get jet() {
      return current?.id === 'jet';
    },
    get vehicle() {
      if (current?.id === 'jet') return null;
      return current?.id ? current : null;
    },
    get cessna() {
      return !!cessna && current === cessna;
    },
    bind(onChange, onRain) {
      if (!cessna) return;
      $('rainFlight').onclick = () => {
        choose(cessna);
        onChange();
        onRain();
      };
      for (const [id, craft] of Object.entries(hangar))
        if (craft)
          $(id).onclick = () => {
            choose(craft);
            onChange();
          };
    },
    update(dt, sim, input, preview, daylight, cockpit) {
      alloy.update(current.id, daylight);
      if (cessna) cessna.glass.opacity = cockpit ? 0.085 : 0.62;
      if (preview && current === cessna) {
        const smooth = (x, y) => T.MathUtils.damp(x, y, 9, dt);
        aim.elevator = smooth(aim.elevator, input.pitch);
        aim.rudder = smooth(aim.rudder, input.yaw);
        aim.aileron = smooth(aim.aileron, input.roll);
        aim.rpm = smooth(aim.rpm, input.power);
        current.update(dt, aim, daylight);
      } else current.update(dt, sim, daylight);
    },
    dispose() {
      alloy.dispose();
      original.dispose();
      const resources = new Set();
      rig.traverse((o) => {
        if (!o.isMesh) return;
        resources.add(o.geometry);
        for (const material of [o.material].flat()) {
          resources.add(material);
          for (const v of Object.values(material)) if (v?.isTexture) resources.add(v);
        }
      });
      for (const resource of resources) resource.dispose();
    },
  };
}
