// The UFO in the void. Up is away from the core. It flies with the Moon's hover pilot, slower the nearer it is to
// something, and never into it. It has a scene of its own in metres; the void is in units of 330 km.
import {DirectionalLight, HemisphereLight, MathUtils, Matrix4, PerspectiveCamera, Quaternion, Scene, Vector3} from 'three';
import {createReflectionProbe} from '../../src/lighting/reflection-probe.js';
import {makeHoverPilot} from '../demo-flyby/fleet.js';
import {loadCraft} from '../demo-moon/craft-model.js';
import {finishHull} from '../demo-moon/hull.js';
import {CLEARANCE_KM, CRADLE, pullAt, UNIT_KM} from './layout.js';

const METRE = 1 / (UNIT_KM * 1000);
const PACE = {share: .8, least: 3000, most: 62000, climb: .8};     // speed (m/s) per metre of free space, and its bounds; climb: share of it up and down
const GAP = {least: CLEARANCE_KM / UNIT_KM, hold: 1.18};                      // units: kept from any beam; and from the metal, from the centre
const CHASE = {distance: 23, near: 13, far: 140, pitch: .45, start: 1.08, least: -1.2, most: 1.35, aim: .13, recentre: 1.1, follow: 5};
const PROBE = {resolution: 64, near: 1e-4, far: 12, cooldown: 2.5};
const LIGHT = {core: 0x9fbcff, strength: [2.5, 6], sky: 0x9fb0cc, ground: 0xa9c0ff, faint: 2.6};
const {clamp, damp, lerp} = MathUtils;

// paceAt(position, lift): the pace of a place that has its own, or null: PACE, with `dive`, its speed up and down in m/s,
// in place of `climb`, and the pilot's `response` there.
export async function createVoidCraft({renderer, scene: around, nearest, paceAt = () => null}) {
  const {craft} = await loadCraft();
  const scene = new Scene(), camera = new PerspectiveCamera(), key = new DirectionalLight(LIGHT.core);
  finishHull(craft.model);
  key.position.set(0, -1, 0);   // the core is always straight below
  scene.add(craft.model, key, new HemisphereLight(LIGHT.sky, LIGHT.ground, LIGHT.faint));
  const position = new Vector3(0, 3, 0), up = new Vector3(0, 1, 0), east = new Vector3(1, 0, 0), south = new Vector3(0, 0, 1);
  const probe = createReflectionProbe({renderer, scene: around, position, ...PROBE});
  const pilot = makeHoverPilot(), handling = {...craft}, still = {vel: new Vector3(), mean: new Vector3()};
  const input = {power: .5, pitch: 0, roll: 0, yaw: 0, strafe: false, precision: false};
  const sim = {q: new Quaternion(), pos: new Vector3(), vel: new Vector3(), rate: new Vector3(), rpm: .4, time: 0, speed: 0};
  const chase = {yaw: 0, pitch: CHASE.pitch, distance: CHASE.distance, heading: 0};
  const before = new Vector3(), wall = new Vector3(), away = new Vector3(), aim = new Vector3(), basis = new Matrix4(), turn = new Quaternion();
  let gap = 1;
  // Carries the axes along with the craft, so that turning round the core never spins the view.
  function level() {
    turn.setFromUnitVectors(up, away.copy(position).normalize());
    up.copy(away);
    east.applyQuaternion(turn).addScaledVector(up, -east.dot(up)).normalize();
    south.crossVectors(east, up);
  }
  const heading = () => { away.set(0, 0, -1).applyQuaternion(sim.q); return Math.atan2(-away.x, -away.z); };
  function place(view, dt, moving) {
    if (moving) {
      chase.yaw = damp(chase.yaw, 0, CHASE.recentre, dt);
      chase.pitch = damp(chase.pitch, CHASE.pitch, CHASE.recentre * .6, dt);
    }
    const left = heading() - chase.heading;
    chase.heading += Math.atan2(Math.sin(left), Math.cos(left)) * (dt ? 1 - Math.exp(-CHASE.follow * dt) : 1);
    const yaw = chase.heading + chase.yaw, flat = Math.cos(chase.pitch) * chase.distance;
    camera.position.set(Math.sin(yaw) * flat, Math.sin(chase.pitch) * chase.distance, Math.cos(yaw) * flat);
    camera.lookAt(aim.set(0, chase.distance * CHASE.aim, 0));
    basis.makeBasis(east, up, south);
    turn.setFromRotationMatrix(basis);
    view.position.copy(camera.position).applyQuaternion(turn).multiplyScalar(METRE).add(position);
    view.quaternion.copy(turn).multiply(camera.quaternion);
    view.updateMatrixWorld();
  }
  return {
    get position() { return position; },
    get speed() { return sim.vel.length(); },      // m/s
    get gap() { return gap * UNIT_KM; },           // km to the nearest thing
    get height() { return (position.length() - 1) * UNIT_KM; },   // km above the metal
    get pull() { return pullAt(position.length()); },
    // Which way it faces, in the axes of the void.
    forward(out) { away.set(0, 0, -1).applyQuaternion(sim.q); return out.copy(east).multiplyScalar(away.x).addScaledVector(up, away.y).addScaledVector(south, away.z); },
    // Its speed, m/s, in the same axes.
    velocity: out => out.copy(east).multiplyScalar(sim.vel.x).addScaledVector(up, sim.vel.y).addScaledVector(south, sim.vel.z),
    // Its shaders, made ready before its first picture, off the page's thread where the browser can. The caller has set
    // the picture it will be drawn into.
    compile() { scene.environment = probe.texture; return renderer.compileAsync(scene, camera); },
    // velocity: the speed it comes with, m/s in the axes of the void; none: it starts from rest.
    enter(at, towards, view, velocity) {
      position.copy(at);
      level();
      // Face along `towards`, as far as it is level.
      away.copy(towards).addScaledVector(up, -towards.dot(up));
      if (away.lengthSq() > 1e-9) { south.copy(away).normalize().negate(); east.crossVectors(up, south); }
      sim.q.identity();
      pilot.reset(sim);
      if (velocity) sim.vel.set(velocity.dot(east), velocity.dot(up), velocity.dot(south));
      Object.assign(chase, {yaw: 0, pitch: CHASE.start, distance: CHASE.distance, heading: 0});   // looking down at the core
      gap = nearest(position, wall);
      place(view, 0, false);
      probe.invalidate();
    },
    look(x, y) { chase.yaw += x; chase.pitch = clamp(chase.pitch + y, CHASE.least, CHASE.most); },
    zoom(change) { chase.distance = clamp(chase.distance * Math.exp(change), CHASE.near, CHASE.far); },
    advance(dt, {x, y, lift}, view) {
      if (!dt) return;
      const {share, least, most, climb, dive, response} = paceAt(position, lift) ?? PACE, pace = clamp(gap / METRE * share, least, most);
      Object.assign(input, {roll: x, pitch: y, power: .5 + .5 * lift});
      handling.speed = pace;
      handling.climb = dive ?? pace * climb;
      handling.response = response ?? craft.response;
      sim.pos.setScalar(0);
      pilot.advance(sim, dt, input, still, handling);
      before.copy(position);
      position.addScaledVector(east, sim.pos.x * METRE).addScaledVector(south, sim.pos.z * METRE);
      // Level flight keeps its height above the core.
      position.setLength(before.length() + sim.pos.y * METRE);
      gap = nearest(position, wall);
      if (gap < GAP.least) {
        away.subVectors(position, wall).normalize();
        position.addScaledVector(away, GAP.least - gap);
        gap = GAP.least;
        // It slides along what it touches: only the speed into it is lost.
        wall.set(away.dot(east), away.dot(up), away.dot(south));
        sim.vel.addScaledVector(wall, Math.max(0, -sim.vel.dot(wall)));
      }
      if (position.length() < GAP.hold) position.setLength(GAP.hold);
      level();
      craft.model.quaternion.copy(sim.q);
      craft.update(dt, sim);
      place(view, dt, !!(x || y));
    },
    // Drawn over the void: nothing there is ever nearer than the craft. power: of the core, 0 to 1.
    draw(view, dt, power) {
      if (probe.update(dt)) scene.environment = probe.texture;
      probe.invalidate();
      scene.environmentRotation.setFromQuaternion(turn.setFromRotationMatrix(basis).invert());
      key.intensity = lerp(...LIGHT.strength, power) * Math.min(2, CRADLE.radius / position.length());
      Object.assign(camera, {fov: view.fov, aspect: view.aspect, near: 1, far: 1000});
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    },
    dispose() {
      probe.dispose();
      craft.model.traverse(m => { m.geometry?.dispose(); m.material?.dispose(); });
    },
  };
}
