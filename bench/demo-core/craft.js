// The UFO in the void. Up is away from the core. It flies with the Moon's hover pilot, slower where there is less room, but
// not so soon that it never runs into anything: then it bounces off, and arcs jump. It has a scene of its own in metres; the void is in units of 330 km.
import {DirectionalLight, Euler, HemisphereLight, MathUtils, Matrix4, PerspectiveCamera, Quaternion, Scene, Vector3} from 'three';
import {createReflectionProbe} from '../../src/lighting/reflection-probe.js';
import {makeHoverPilot} from '../demo-flyby/fleet.js';
import {loadCraft} from '../demo-moon/craft-model.js';
import {LIFT_VIEW} from './lift.js';
import {createPlasmaArcs} from '../../src/plasma/index.js';
import {CRADLE, HIT, pullAt, UNIT_KM} from './layout.js';

const METRE = 1 / (UNIT_KM * 1000);
// Speed (m/s) per metre of free space, and its bounds; climb: share of it up and down; how fast it follows more room, and
// less (per second): coming fast to a beam the craft still has its speed when it gets there.
const PACE = {share: 1.6, least: 500, most: 62000, climb: 1, quicken: 4, slow: .8};
// A craft and what it runs into: m from its middle to where it touches; share of its speed it bounces off with; m/s below
// which it only slides along, and at which it is hit hardest; s between two hits.
const TOUCH = {reach: 14, bounce: .5, felt: 60, hard: 9000, rest: .2};
// What shows of a hit: it rocks (rad, how fast it dies out and swings, per second), the eye shakes (m), arcs jump.
const HIT_LOOK = {rock: .5, dies: 2.6, swing: 11, shake: 2.2, shakes: 47, arcs: [2, 6], hull: 5.4, spread: 1.1, seconds: [.25, .7]};
const LONG_AGO = 1e3;   // s: no hit shows any more
const HIT_ARCS = {capacity: 6, width: .05, jaggedness: .3, branches: 2};
const CHASE = {distance: 44, near: 13, far: 400, ease: 1.1, pitch: .45, start: 1.08, least: -1.2, most: 1.35, aim: .13, recentre: 1.1, follow: 5};
const PROBE = {resolution: 64, near: 1e-4, far: 12, cooldown: 2.5};
const LIGHT = {core: 0x9fbcff, strength: [2.5, 6], sky: 0x9fb0cc, ground: 0xa9c0ff, faint: 2.6};
const {clamp, damp, lerp} = MathUtils;

// paceAt(position, lift): the pace of a place that has its own, or null: PACE, with `dive`, its speed up and down in m/s,
// in place of `climb`, and the pilot's `response` there.
// lift: the lift that takes it to the other world, or null where there is none.
// onHit(hit, point, strength): it ran into something: nearest.hit, where, and how hard, 0 to 1.
export async function createVoidCraft({renderer, scene: around, nearest, paceAt = () => null, lift = null, onHit = () => {}}) {
  const {craft} = await loadCraft();
  const scene = new Scene(), camera = new PerspectiveCamera(), key = new DirectionalLight(LIGHT.core);
  key.position.set(0, -1, 0);   // the core is always straight below
  const fill = new HemisphereLight(LIGHT.sky, LIGHT.ground, LIGHT.faint);
  scene.add(craft.model, key, fill);
  lift?.lamps(scene);
  const arcs = createPlasmaArcs(HIT_ARCS);
  scene.add(arcs.mesh);
  const position = new Vector3(0, 3, 0), up = new Vector3(0, 1, 0), east = new Vector3(1, 0, 0), south = new Vector3(0, 0, 1);
  const probe = createReflectionProbe({renderer, scene: around, position, ...PROBE});
  const pilot = makeHoverPilot(), handling = {...craft}, still = {vel: new Vector3(), mean: new Vector3()};
  const input = {power: .5, pitch: 0, roll: 0, yaw: 0, strafe: false, precision: false};
  const sim = {q: new Quaternion(), pos: new Vector3(), vel: new Vector3(), rate: new Vector3(), rpm: .4, time: 0, speed: 0};
  const chase = {yaw: 0, pitch: CHASE.pitch, distance: CHASE.distance, heading: 0};
  const before = new Vector3(), wall = new Vector3(), away = new Vector3(), aim = new Vector3(), basis = new Matrix4(), turn = new Quaternion(), spin = new Euler();
  const tilt = new Quaternion(), rockAxis = new Vector3(1, 0, 0), arcFrom = new Vector3(), arcTo = new Vector3();
  let gap = 1, room = PACE.least, since = LONG_AGO, hard = 0, easing = true;   // room: the pace it has; since: s since the last hit, hard: how hard it was; easing: the eye goes to its own distance until the pilot sets one
  // It touches something, `away` from it. push: units it has to go to be clear.
  function touch(push, dt) {
    position.addScaledVector(away, push);
    gap = TOUCH.reach * METRE;
    const into = -(sim.vel.x * away.dot(east) + sim.vel.y * away.dot(up) + sim.vel.z * away.dot(south));
    // What moves by itself, as a turning ring, throws it off as fast as it came.
    const thrown = Math.min(PACE.most, Math.max(into > TOUCH.felt ? into * TOUCH.bounce : 0, nearest.hit === HIT.ring ? push / METRE / dt : 0));
    aim.set(away.dot(east), away.dot(up), away.dot(south));
    sim.vel.addScaledVector(aim, Math.max(0, into) + thrown);
    const blow = Math.max(into, thrown);
    if (blow < TOUCH.felt || since < TOUCH.rest) return;
    since = 0;
    hard = Math.sqrt(Math.min(1, blow / TOUCH.hard));
    room = Math.min(room, Math.max(PACE.least, thrown));
    rockAxis.set(aim.z, 0, -aim.x);
    if (rockAxis.lengthSq() < .01) rockAxis.set(1, 0, 0);
    rockAxis.normalize();
    for (let i = MathUtils.randInt(...HIT_LOOK.arcs); i > 0; i--) {
      arcTo.set(MathUtils.randFloatSpread(HIT_LOOK.spread), MathUtils.randFloatSpread(HIT_LOOK.spread), MathUtils.randFloatSpread(HIT_LOOK.spread)).sub(aim).normalize();
      arcs.strike(arcFrom.copy(arcTo).setY(0).setLength(HIT_LOOK.hull), arcTo.multiplyScalar(TOUCH.reach), MathUtils.randFloat(...HIT_LOOK.seconds));
    }
    onHit(nearest.hit, wall, hard);
  }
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
    // As the surface has it (demo-moon/ufo.js): a little over the craft.
    const down = chase.pitch - CHASE.aim * Math.min(1, Math.cos(chase.pitch));
    camera.lookAt(aim.set(-Math.sin(yaw) * Math.cos(down), -Math.sin(down), -Math.cos(yaw) * Math.cos(down)).add(camera.position));
    basis.makeBasis(east, up, south);
    turn.setFromRotationMatrix(basis);
    const shake = HIT_LOOK.shake * hard * Math.exp(-since * HIT_LOOK.dies * 2);
    if (shake > .01) camera.position.add(aim.set(Math.sin(since * HIT_LOOK.shakes), Math.sin(since * HIT_LOOK.shakes * 1.31 + 1), Math.sin(since * HIT_LOOK.shakes * .83 + 2)).multiplyScalar(shake));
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
    compile() { scene.add(craft.model); scene.environment = probe.texture; return renderer.compileAsync(scene, camera); },
    // velocity: the speed it comes with, m/s in the axes of the void; none: it starts from rest.
    // seen: how it was seen in the other world (view below); none: from above, looking down at the core.
    enter(at, towards, view, velocity, seen) {
      position.copy(at);
      level();
      // Face along `towards`, as far as it is level.
      away.copy(towards).addScaledVector(up, -towards.dot(up));
      if (away.lengthSq() > 1e-9) { south.copy(away).normalize().negate(); east.crossVectors(up, south); }
      sim.q.identity();
      pilot.reset(sim);
      since = LONG_AGO;
      hard = 0;
      easing = true;
      if (velocity) sim.vel.set(velocity.dot(east), velocity.dot(up), velocity.dot(south));
      Object.assign(chase, {yaw: 0, pitch: CHASE.start, distance: CHASE.distance, heading: 0}, seen);
      gap = nearest(position, wall);
      room = clamp(gap / METRE * PACE.share, PACE.least, PACE.most);
      place(view, 0, false);
      probe.invalidate();
    },
    // Its chase view, for whoever takes it over.
    get view() { return {yaw: chase.yaw, pitch: chase.pitch, distance: chase.distance, heading: chase.heading - heading()}; },
    look(x, y) { chase.yaw += x; chase.pitch = clamp(chase.pitch + y, CHASE.least, CHASE.most); },
    zoom(change) { easing = false; chase.distance = clamp(chase.distance * Math.exp(change), CHASE.near, CHASE.far); },
    // In the lift: it stands level where the lift has it. high: units from the centre.
    ride(dt, high, view) {
      if (!dt) return;
      Object.assign(input, {roll: 0, pitch: 0, power: .5});
      sim.pos.setScalar(0);
      pilot.advance(sim, dt, input, still, handling);
      position.addScaledVector(east, sim.pos.x * METRE).addScaledVector(south, sim.pos.z * METRE).setLength(high);
      sim.vel.y = 0;
      arcs.update(dt);
      chase.distance = damp(chase.distance, LIFT_VIEW, CHASE.follow, dt);
      easing = true;
      gap = nearest(position, wall);
      level();
      craft.model.quaternion.copy(sim.q);
      craft.update(dt, sim);
      place(view, dt, false);
    },
    advance(dt, {x, y, lift}, view) {
      if (!dt) return;
      const own = paceAt(position, lift), {share, least, most, climb, dive, response} = own ?? PACE, wanted = clamp(gap / METRE * share, least, most);
      room = own ? wanted : damp(room, wanted, wanted > room ? PACE.quicken : PACE.slow, dt);
      const pace = room;
      since += dt;
      if (easing) chase.distance = damp(chase.distance, CHASE.distance, CHASE.ease, dt);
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
      if (gap < TOUCH.reach * METRE) {
        // Out from the axis of a rod; from a face it went through, back.
        away.subVectors(position, wall).normalize();
        if (gap < 0 && nearest.hit < 0 && nearest.hit !== HIT.ring) away.negate();
        touch(TOUCH.reach * METRE - gap, dt);
      }
      level();
      craft.model.quaternion.copy(sim.q).premultiply(tilt.setFromAxisAngle(rockAxis, HIT_LOOK.rock * hard * Math.exp(-since * HIT_LOOK.dies) * Math.sin(since * HIT_LOOK.swing)));
      craft.update(dt, sim);
      arcs.update(dt);
      place(view, dt, !!(x || y));
    },
    // Drawn over the void: nothing there is ever nearer than the craft. power: of the core, 0 to 1.
    draw(view, dt, power) {
      const own = 1 - (lift?.ride.share ?? 0);
      if (craft.model.parent !== scene) scene.add(craft.model);
      if (own > 0) { probe.update(dt); probe.invalidate(); }
      spin.setFromQuaternion(turn.setFromRotationMatrix(basis).invert());
      if (lift) lift.dress(scene, probe.texture, spin);
      else { scene.environment = probe.texture; scene.environmentRotation.copy(spin); }
      fill.intensity = LIGHT.faint * own;
      key.intensity = own * lerp(...LIGHT.strength, power) * Math.min(2, CRADLE.radius / position.length());
      Object.assign(camera, {fov: view.fov, aspect: view.aspect, near: 1, far: 2000});
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    },
    dispose() {
      probe.dispose();
      arcs.dispose();
      craft.model.traverse(m => { m.geometry?.dispose(); m.material?.dispose(); });
    },
  };
}
