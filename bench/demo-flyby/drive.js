import * as T from 'three';
import initJolt from 'jolt-physics';
import {loadOpel} from './opel.js';
import {loadSuv} from '../vehicle/suv.js';
import {createCameraDirector, createCameraCollision, createThirdPersonRig} from '../../src/camera/index.js';
import {driveConsole} from './drive-console.js';
import {bindDriver} from './drive-input.js';
import {createDrivePhysics, suspension} from './drive-physics.js';
import {createRoadLayer, roadBounds, housesStart, bridgeStart} from './living-road.js';
import {corridor, drawItinerary} from './vermeille.js';
import {showStreets, streetPlan} from './living-streets.js';
import {openPassage} from './street-clearance.js';
import {showRoad} from './road-finish.js';
import {starts, approachHeight, junctionBounds} from './drive-road.js';
let runtime;
const $ = (id) => document.getElementById(id);
export async function prepareCar() {
  const living = $('livingCar').checked;
  runtime ??= initJolt().catch((e) => {
    runtime = null;
    throw e;
  });
  return {
    J: await runtime,
    living,
    suv: $('opel').checked && !$('gtChoice').hidden ? await loadOpel(living) : await loadSuv(),
  };
}
export function startDrive({J, suv, living, scenery, networks, scene, camera, leave, close, say, reset}) {
  const lifetime = new AbortController(),
    {signal} = lifetime;
  const layer = $('livingRoad').checked ? createRoadLayer($('tour').checked) : null;
  const net = layer?.network;
  const plan = net && streetPlan(net);
  const legend = $('plot').querySelector('span');
  const oldLegend = legend.textContent;
  const surface = layer
    ? scenery.roadSurface(
        (original) => layer.filter(approachHeight(original)),
        net ? corridor : roadBounds,
        net,
      )
    : scenery.roadSurface(approachHeight, junctionBounds);
  const height = layer ? layer.surface(surface.height) : surface.height;
  let car, pavement, streets, restoreStrips;
  try {
    if (layer) pavement = showRoad(layer, scene, scenery.roadLighting, plan?.walks);
    if (net) {
      streets = showStreets(net, plan, scene, scenery.roadLighting);
      restoreStrips = openPassage(scene, net);
    }
    car = createDrivePhysics(J, suv, {
      living,
      height,
      layer,
      bed: surface.height,
      sample: layer ? layer.query : networks.sample,
      buildings: scenery.buildings,
      walls: scene.getObjectByName('Walls')?.geometry.attributes.position,
    });
  } catch (e) {
    streets?.dispose();
    restoreStrips?.();
    pavement?.dispose();
    surface.restore();
    suv.dispose();
    throw e;
  }
  scenery.streets.setRoadLayer(layer);
  const {vehicle, position, rotation, host, nose} = car;
  const model = new T.Group(),
    {wheels} = suv;
  suv.body.position.set(0, suspension.mount - suspension.rest - suv.layout.wheelRadius, -suv.centreZ);
  model.add(suv.body);
  if (!suv.eye) {
    // Tint the pale glass swatch of the CC0 kit in the scene only.
    const shell = suv.body.getObjectByName('body');
    const uv = shell.geometry.attributes.uv;
    const colors = new T.BufferAttribute(new Float32Array(uv.count * 3).fill(1), 3);
    for (let i = 0; i < uv.count; i++)
      if (uv.getX(i) < 0.11 && uv.getY(i) > 0.75) colors.setXYZ(i, 0.025, 0.052, 0.082);
    shell.geometry.setAttribute('color', colors);
    shell.material.vertexColors = true;
  }
  const ambient = new T.HemisphereLight(0xfff8e5, 0x8999bd),
    sun = new T.DirectionalLight();
  sun.target = model;
  scene.add(model, ...wheels, ambient, sun);
  const contact = new T.MeshBasicMaterial({
    color: 0x100d0b,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });
  contact.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <alphatest_fragment>',
      'diffuseColor.a*=1.-smoothstep(.42,1.,length((vUv-.5)*2.));',
    );
  };
  contact.defines = {USE_UV: 1};
  const shadow = new T.Mesh(new T.PlaneGeometry(2.94, 5.1), contact);
  scene.add(shadow);
  const target = new T.Vector3(),
    direction = new T.Vector3(),
    aim = new T.Vector3(),
    up = new T.Vector3(0, 1, 0);
  const look = createThirdPersonRig({distance: 6.7, pitch: 0.208, minPitch: 0.025, maxPitch: 1.04, fov: 57});
  const director = createCameraDirector(camera).register('chase', look);
  const collision = createCameraCollision({
    radius: 0.32,
    skin: 0.38,
    raycast: (a, b) => host.raycast(a, b)?.distance ?? Infinity,
  });
  director.setCollision(collision);
  const saved = {fov: camera.fov, near: camera.near, up: camera.up.clone()};
  camera.up.copy(up);
  camera.near = 0.18;
  camera.updateProjectionMatrix();
  let bonnet = false,
    cabin = false,
    drag = false,
    pan = 0,
    tilt = 0;
  const avatar = {pos: position, q: rotation, vel: new T.Vector3(), speed: 0, rpm: 0, buffet: 0};
  if (net) {
    avatar.map = (ctx, x, z, bearing) => drawItinerary(ctx, net, x, z, bearing);
    legend.textContent = 'N ↑ · 50 m rings';
  }
  const dash = driveConsole($, car, signal, say, !!suv.eye);
  const controls = bindDriver(
    $,
    {
      ...dash?.actions,
      KeyR: () => recover(),
      KeyC: swap,
      KeyF: leave,
      Escape: close,
      endLook() {
        drag = false;
      },
    },
    signal,
    living,
  );
  function center() {
    director.reset();
    look.reset();
    look.look(car.heading - look.yaw, 0);
    pan = tilt = 0;
    reset();
  }
  function recover(start) {
    controls.clear();
    car.recover(start);
    dash?.reset();
    if (start === starts.bay) setView(false, false);
    center();
    if (start === starts.bay) look.look(-0.74, -0.085);
    close();
  }
  function setView(hood, inside) {
    bonnet = hood;
    cabin = inside;
    camera.near = cabin ? 0.035 : 0.18;
    camera.updateProjectionMatrix();
  }
  function swap() {
    setView(!bonnet && !cabin, bonnet && !!suv.eye);
    center();
    say(cabin ? 'Driver' : bonnet ? 'Bonnet' : 'Chase');
  }
  const click = (id, fn) => $(id).addEventListener('click', fn, {signal});
  click('roadFly', leave);
  click('recoverCar', () => recover());
  $('tourStops').hidden = !net;
  const stops = layer ? {...starts, ...net?.starts, lane: housesStart, bridge: bridgeStart} : starts;
  $('start-bridge').hidden = !layer;
  $('routeNote').textContent = net
    ? 'Follow the asphalt to Banyuls. Use 15 km/h in town. Select Return to drive back.'
    : layer
      ? 'Stay on the marked road. Cross the bridge after Harbour and stop at the far landing.'
      : 'D01.1 · Stop before the bridge.';
  for (const id of Object.keys(stops)) click('start-' + id, () => recover(stops[id]));
  const rayTop = new T.Vector3(),
    rayBottom = new T.Vector3(),
    local = new T.Vector3(),
    inverse = new T.Quaternion();
  function debug(ms) {
    inverse.copy(rotation).invert();
    const rows = wheels.map(({position: p}, i) => {
      const h = height(p.x, p.z);
      rayTop.set(p.x, h + 0.13, p.z);
      rayBottom.set(p.x, h - 0.15, p.z);
      const hit = host.raycast(rayTop, rayBottom);
      const travel = suspension.mount - local.copy(p).sub(position).applyQuaternion(inverse).y;
      return (
        ['FL', 'FR', 'RL', 'RR'][i] +
        (vehicle.wheels[i].grounded ? ' ● ' : ' ○ ') +
        Math.round(travel * 1000) +
        ' mm  ' +
        (hit
          ? `Δ${((hit.point.y - h) * 1000).toFixed(1)} mm  n ${[hit.normal.x, hit.normal.y, hit.normal.z].map((n) => n.toFixed(2)).join(' ')}`
          : 'no ground')
      );
    });
    $('roadData').textContent =
      rows.join('\n') +
      `\n${ms.toFixed(2)} ms · ${car.road.count + (car.pages?.count ?? 0)} static triangles · ${2 + (car.pages?.size ?? 0)} bodies${pavement ? `\n${pavement.mesh.geometry.drawRange.count / 3} road triangles · 1 draw${streets ? ' + 1 streets' : ''}` : ''}`;
  }
  const progress = {},
    label = $('tripProgress');
  label.hidden = !net;
  const port = net?.nearest(1850, 1260);
  let atFinish = false;
  center();
  return {
    avatar,
    get screen() {
      return cabin ? suv.wipers : null;
    },
    swap,
    controls,
    car,
    beginLook() {
      drag = true;
    },
    orbit(dx, dy) {
      if (bonnet || cabin) {
        pan += dx;
        tilt = T.MathUtils.clamp(tilt - dy, -0.65, 0.65);
      } else look.look(dx, dy);
    },
    endLook() {
      drag = false;
    },
    update(dt, hud, day, rain) {
      const before = performance.now();
      const command = controls.read();
      if (!car.step(dt, command, rain)) {
        controls.clear();
        center();
        dash?.reset();
        say('Survey limit · back on the road');
      }
      const ms = performance.now() - before;
      dash?.update(dt, hud);
      suv.wipers?.advance(dt, rain, dash.wipe);
      const beams = suv.animate?.(
        dt,
        day.daylight < 0.36 || $('gtLights').checked,
        living ? (car.steering * 12) / (12 + Math.abs(vehicle.speed)) : car.steering,
        command.handBrake ||
          (living
            ? command.throttle !== 0 && car.driver.data.brake > 0.07
            : command.throttle * vehicle.speed < -0.1),
        cabin,
        vehicle.speed,
        dash?.flash,
      );
      pavement?.update(position, rain, nose, beams);
      streets?.update(position);
      if (net && hud) {
        if (net.project(position.x, position.z, progress)) {
          const back = nose.x * progress.dx + nose.z * progress.dz < 0;
          const target = back ? 0 : net.length;
          const remaining = Math.abs(target - progress.s);
          const km = (remaining / 1000).toFixed(1);
          const dest = back ? 'Collioure' : 'Banyuls';
          const text = progress.dock
            ? 'Port-Vendres · Quai'
            : remaining < 48
              ? dest + ' · Stop here'
              : dest +
                '  ' +
                km +
                ' km' +
                (Math.abs(net.length - port.s - progress.s) < 470 ? '  · Port-Vendres' : '');
          if (label.textContent !== text) label.textContent = text;
        } else label.textContent = 'Collioure · Junction';
      }

      if (layer) {
        const finish = net ? !progress.dock && progress.s > net.length - 49 : position.x < layer.westEnd + 26;
        if (finish && !atFinish) say('End of route · Slow down and stop');
        atFinish = finish;
      }
      avatar.speed = Math.abs(vehicle.speed);
      avatar.train = car.driver?.data;
      avatar.rpm = living ? Math.min(1, avatar.train.rpm / 6000) : Math.min(1, avatar.speed / 12);
      avatar.vel.copy(nose).multiplyScalar(vehicle.speed);
      model.position.copy(position);
      model.quaternion.copy(rotation);
      for (let i = 0; i < 4; i++) {
        const w = vehicle.wheels[i];
        wheels[i].position.copy(w.position);
        wheels[i].quaternion.copy(w.quaternion);
      }
      shadow.position.copy(position);
      shadow.position.y = height(position.x, position.z) + (layer ? 0.021 : 0.045);
      shadow.quaternion.copy(rotation);
      shadow.rotateX(-Math.PI / 2);
      sun.position.copy(position).addScaledVector(day.lightDir, 50);
      sun.intensity = 2.2 * day.daylight;
      ambient.intensity = 0.6 + 1.55 * day.daylight;
      if (bonnet || cabin) {
        if (!drag) {
          pan *= Math.exp(-5 * dt);
          tilt *= Math.exp(-5 * dt);
        }
        if (cabin) {
          camera.position.copy(suv.eye).add(suv.body.position).applyQuaternion(rotation).add(position);
          camera.quaternion.copy(rotation);
          camera.rotateY(Math.PI + pan);
          camera.rotateX(tilt - 0.135 + (dash?.pitch ?? 0));
          if (dash) camera.translateX(dash.lean);
        } else {
          target.copy(position);
          target.y += 0.92;
          direction.set(Math.sin(car.heading + pan), 0, Math.cos(car.heading + pan));
          aim.copy(target).addScaledVector(nose, 1.12);
          collision(target, aim, camera.position, dt);
          camera.lookAt(
            aim
              .copy(camera.position)
              .add(direction)
              .addScaledVector(up, tilt - 0.06 + 0.55 * nose.y),
          );
        }
        const fov = cabin ? 78 : 68;
        if (camera.fov !== fov) {
          camera.fov = fov;
          camera.updateProjectionMatrix();
        }
      } else {
        const diff = car.heading - look.yaw;
        if (!drag && avatar.speed > 0.15)
          look.look(Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-7 * dt)), 0);
        target.copy(position);
        target.y += 1.02;
        director.update(dt, {target});
      }
      const show = !bonnet && camera.position.distanceToSquared(position) > 5;
      model.visible = cabin || show;
      for (const wheel of wheels) wheel.visible = show;
      if (hud) {
        $('roadSpeed').textContent = (vehicle.speed < -0.4 ? 'R ' : '') + Math.round(avatar.speed * 3.6);
        $('roadData').hidden = !$('wheelDebug').checked;
        if (!$('roadData').hidden) debug(ms);
      }
    },
    dispose() {
      controls.clear();
      lifetime.abort();
      dash?.dispose();
      legend.textContent = oldLegend;
      streets?.dispose();
      restoreStrips?.();
      pavement?.dispose();
      scenery.streets.setRoadLayer(null);
      surface.restore();
      scene.remove(model, ...wheels, ambient, sun, shadow);
      shadow.geometry.dispose();
      shadow.material.dispose();
      suv.dispose();
      car.dispose();
      camera.fov = saved.fov;
      camera.near = saved.near;
      camera.up.copy(saved.up);
      camera.updateProjectionMatrix();
    },
  };
}
