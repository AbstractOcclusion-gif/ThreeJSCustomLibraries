import {MathUtils, Matrix4, PerspectiveCamera, Quaternion, Scene, Vector3} from 'three';
import {nav} from '../demo-earth/navigation.js';
import {makeHoverPilot} from '../demo-flyby/fleet.js';
import {MOON} from './body.js';
import {createCraftLight} from './craft-light.js';
import {loadCraft} from './craft-model.js';
import {createLunarDust, DUST_LAYER} from './dust.js';
import {HIGHEST} from './flight.js';
import {createWhale} from './whale.js';
import {ZOOM_MOST} from '../demo-core/lift.js';

const {clamp, damp, smoothstep} = MathUtils;
const R = MOON.radius * 1000; // metres
const GAP = 1.88, // the craft's centre above the ground when it rests, as in Flyby's landing.js
  DISC = 5.7; // its radius, m
// The craft goes faster the higher it is, from a careful hover to crossing the Moon in a minute. Up and down: climbShare of
// its height above climbFrom, per second. response: how fast the pilot's wish becomes speed; below 4 x climbShare a craft
// coming down at that pace would reach the ground before it has slowed. liftLeast: leaving the ground asks for no care.
const PACE = {least: 48, perMetre: 9, cruise: 480, cruiseHeight: 250, climbFrom: 15, climbShare: 1, climbLeast: 4.4, liftLeast: 20, careful: 20, response: 4};
const FOLLOW = [200, 1200]; // m: below the first the craft follows the ground, above the second it keeps its altitude
const CHASE = {distance: 21, near: 13, far: 120, pitch: 0.24, least: -0.05, most: 1.35, aim: 0.13, recentre: 1.1, follow: 5, clear: 1.4};
const ARRIVAL = {height: 60, gain: 0.02}; // m: where the craft comes to a stop on its own after boarding

// relief: the relief as the pilots read it (view.js): its `ground` is what they fly over, `soil(up)` whether dust lies there.
// lift: the lift that takes it to the other world (demo-core/lift.js).
export async function createUfo(renderer, flight, relief, rig, lift) {
  const {craft, original} = await loadCraft();
  // The craft's own space: metres, y up, -z ahead at heading 0, its centre at the origin.
  const scene = new Scene(),
    camera = new PerspectiveCamera(),
    light = createCraftLight(renderer, scene, rig),
    dust = await createLunarDust(scene, light.environment);
  scene.add(craft.model);
  lift.lamps(scene);
  const whale = await createWhale(scene, relief, dust);
  const base = nav(), // carried along without turning: the pilot holds the heading
    pilot = makeHoverPilot(),
    still = {vel: new Vector3(), mean: new Vector3()},
    sim = {q: new Quaternion(), pos: new Vector3(), vel: new Vector3(), rate: new Vector3(), rpm: 0.4, time: 0, speed: 0};
  const handling = {...craft, response: PACE.response},
    input = {power: 0.5, pitch: 0, roll: 0, yaw: 0, strafe: false, precision: false};
  const chase = {yaw: 0, pitch: CHASE.pitch, distance: CHASE.distance, heading: 0},
    travelled = new Vector3(),
    frame = new Matrix4(),
    offset = new Vector3(),
    offsetKm = new Vector3(),
    localSun = new Vector3(),
    back = new Vector3();
  let active = false,
    height = 0,
    lastGround = 0,
    lit = 1,
    arriving = 0;
  const ground = () => relief.ground(base.up) * 1000;
  const heading = () => {
    back.set(0, 0, -1).applyQuaternion(sim.q);
    return Math.atan2(-back.x, -back.z);
  };
  // held: in the lift there is no ground to keep the eye above.
  function aimCamera(dt, moving, held = false) {
    if (moving) {
      chase.yaw = damp(chase.yaw, 0, CHASE.recentre, dt);
      chase.pitch = damp(chase.pitch, CHASE.pitch, CHASE.recentre * 0.6, dt);
    }
    // Follow the heading the short way round.
    const turn = heading() - chase.heading;
    chase.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * (dt ? 1 - Math.exp(-CHASE.follow * dt) : 1);
    const yaw = chase.heading + chase.yaw,
      away = chase.distance * Math.cos(chase.pitch);
    // Stand the page's camera behind the craft. Its own basis then draws the Moon from there.
    flight.up.copy(base.up);
    flight.east.copy(base.east);
    flight.north.copy(base.north);
    flight.turn(yaw);
    flight.move(0, -away / R);
    const floor = relief.ground(flight.up) * 1000,
      rise = Math.max(chase.distance * Math.sin(chase.pitch), held ? -Infinity : floor + CHASE.clear - base.km * 1000);
    flight.km = base.km + rise / 1000;
    flight.clearance = flight.km - floor / 1000;
    flight.tilt = Math.PI / 2 - Math.atan2(rise, away) + CHASE.aim * Math.min(1, Math.cos(chase.pitch));
    offset.set(Math.sin(yaw) * away, rise, Math.cos(yaw) * away);
  }
  function lightUp(sun) {
    localSun.set(sun.dot(base.east), sun.dot(base.up), -sun.dot(base.north));
    lit = relief.sunlit(base.up, localSun.y) * relief.daylight(base.up, base.km);
  }
  return {
    original,
    dust,
    whale,
    get active() {
      return active;
    },
    get height() {
      return Math.max(0, height - GAP);
    },
    get speed() {
      return sim.vel.length();
    },
    get landed() {
      return height < GAP + 0.05 && sim.vel.length() < 0.5;
    },
    get lit() {
      return lit;
    },
    // stop: height above ground, m, at which the craft levels out unless the pilot takes over; 0: it stays where it is.
    // velocity: the speed it comes with, m/s in the Moon's axes; none: it starts from rest.
    // seen: how it was seen in the other world (view below); none: from behind.
    enter(stop = ARRIVAL.height, velocity, seen) {
      active = true;
      arriving = stop;
      base.up.copy(flight.up);
      base.north.copy(flight.north);
      base.east.copy(flight.east);
      lastGround = ground();
      height = flight.clearance * 1000;
      base.km = (lastGround + height) / 1000;
      sim.q.identity();
      sim.pos.setScalar(0);
      pilot.reset(sim);
      if (velocity) sim.vel.set(velocity.dot(base.east), velocity.dot(base.up), -velocity.dot(base.north));
      Object.assign(chase, {yaw: 0, pitch: CHASE.pitch, heading: 0}, seen);
      travelled.setScalar(0);
      dust.clear();
      aimCamera(0, false);
    },
    // Its chase view, for whoever takes it over.
    get view() {
      return {yaw: chase.yaw, pitch: chase.pitch, distance: chase.distance, heading: chase.heading - heading()};
    },
    leave() {
      active = false;
      dust.clear();
    },
    look(x, y) {
      chase.yaw += x;
      chase.pitch = clamp(chase.pitch + y, CHASE.least, CHASE.most);
    },
    zoom(change) {
      chase.distance = clamp(chase.distance * Math.exp(change), CHASE.near, CHASE.far);
    },
    // In the lift: it stands level where the lift has it. km: from the mean sphere.
    ride(dt, km, sun) {
      if (!dt) return;
      Object.assign(input, {roll: 0, pitch: 0, power: 0.5, precision: false});
      sim.pos.setScalar(0);
      pilot.advance(sim, dt, input, still, handling);
      base.move(sim.pos.x / R, -sim.pos.z / R);
      sim.vel.y = arriving = 0;
      base.km = km;
      lastGround = ground();
      height = km * 1000 - lastGround;
      chase.distance = damp(chase.distance, Math.min(chase.distance, ZOOM_MOST), CHASE.follow, dt);
      craft.model.quaternion.copy(sim.q);
      craft.update(dt, sim);
      aimCamera(dt, false, true);
      lightUp(sun);
    },
    advance(dt, {x, y, lift}, sun) {
      if (!dt) return;
      if (lift || (arriving && height - arriving < 0.5)) arriving = 0;
      if (arriving) lift = -clamp((height - arriving) * ARRIVAL.gain, 0.08, 1);
      // Finer relief may have arrived under the craft since the last frame: move with it.
      const settled = ground();
      base.km += (settled - lastGround) / 1000;
      input.roll = x;
      input.pitch = y;
      input.power = 0.5 + 0.5 * lift;
      input.precision = height < PACE.careful && lift <= 0;
      handling.speed = clamp(PACE.least + height * PACE.perMetre, PACE.least, PACE.cruise) * Math.max(1, height / PACE.cruiseHeight);
      handling.climb = Math.max(lift > 0 ? PACE.liftLeast : PACE.climbLeast, (height - PACE.climbFrom) * PACE.climbShare);
      sim.pos.setScalar(0);
      pilot.advance(sim, dt, input, still, handling);
      base.move(sim.pos.x / R, -sim.pos.z / R);
      travelled.x += sim.pos.x;
      travelled.z += sim.pos.z;
      const floor = ground(),
        hold = 1 - smoothstep(height, ...FOLLOW);
      let altitude = relief.lid(base.up, base.km, base.km + (sim.pos.y + (floor - settled) * hold) / 1000) * 1000;
      if (altitude < floor + GAP) {
        altitude = floor + GAP;
        sim.vel.y = Math.max(0, sim.vel.y);
      }
      altitude = Math.min(altitude, HIGHEST * 1000);
      base.km = altitude / 1000;
      height = altitude - floor;
      lastGround = floor;
      travelled.y = altitude;
      craft.model.quaternion.copy(sim.q);
      craft.update(dt, sim);
      aimCamera(dt, !!(x || y));
      lightUp(sun);
      dust.update(dt, {origin: travelled, floor, height: height - GAP, thrust: sim.rpm, resting: !relief.soil(base.up) || (height < GAP + 0.05 && lift <= 0), drift: sim.vel});
      whale.update(dt, base, base.km * 1000, sim.vel, dust.power);
    },
    // Uniforms of the ground shader: where the craft is, seen from the camera, in kilometres.
    mark(uniforms, eye) {
      const u = uniforms;
      u.craftSize.value = active ? DISC / 1000 : 0;
      if (!active) {
        u.blobsOn.value = 0;
        return;
      }
      u.craft.value.copy(base.up).multiplyScalar(MOON.radius + base.km).sub(eye);
      // From Moon axes to the craft's, where its lamps are.
      u.craftFrame.value.setFromMatrix4(frame.makeBasis(base.east, base.up, back.copy(base.north).negate())).transpose();
      u.blobsOn.value = +whale.near;
      if (whale.near)
        whale.balls.forEach(({position: p, radius}, i) => {
          offsetKm.copy(base.east).multiplyScalar(p.x).addScaledVector(base.up, p.y).addScaledVector(base.north, -p.z).divideScalar(1000).add(u.craft.value);
          u.blobs.value[i].set(offsetKm.x, offsetKm.y, offsetKm.z, radius);
        });
    },
    // Where the craft is, km from the Moon's centre: the probe of the surroundings stands there.
    position: (out) => out.copy(base.up).multiplyScalar(MOON.radius + base.km),
    // Its speed, m/s, in the Moon's axes.
    velocity: (out) => out.copy(base.east).multiplyScalar(sim.vel.x).addScaledVector(base.up, sim.vel.y).addScaledVector(base.north, -sim.vel.z),
    // Which way it faces, in the Moon's axes.
    forward(out) {
      back.set(0, 0, -1).applyQuaternion(sim.q);
      return out.copy(base.east).multiplyScalar(back.x).addScaledVector(base.up, back.y).addScaledVector(base.north, -back.z);
    },
    surround(texture) {
      light.surround(texture, frame.makeBasis(base.east, base.up, back.copy(base.north).negate()));
    },
    // level: exposure of the ground, so that both are lit by one sun. ambient: light without the sun, as a share of sunlight.
    // Everything that draws into other buffers comes before the picture: a tablet pays for each switch.
    prepare(level, aspect, frameView, air, ambient) {
      if (craft.model.parent !== scene) scene.add(craft.model);
      light.update({direction: localSun, lit, level, ambient, own: 1 - lift.ride.share, floor: lastGround - base.km * 1000, height, dust: dust.power, thrust: sim.rpm, attitude: sim.q});
      camera.fov = (Math.atan(frameView.half) * 360) / Math.PI;
      camera.aspect = aspect;
      camera.near = 1;
      camera.far = 2000;
      camera.position.copy(offset);
      lift.dress(scene, light.around.texture, light.around.rotation);
      // From Moon axes to the craft's: east, up, south.
      frame.makeBasis(base.east, base.up, back.copy(base.north).negate()).invert();
      camera.up.copy(frameView.top).transformDirection(frame);
      camera.lookAt(back.copy(frameView.forward).transformDirection(frame).add(offset));
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      // The ground works out the craft's shadow itself. Only the whale and the lit dust read this one.
      if (whale.near || air) light.shadow(camera);
    },
    // Solid parts first, so that the ground behind them costs nothing. Dust goes over the ground at the end.
    drawSolid() {
      camera.layers.set(0);
      renderer.render(scene, camera);
    },
    drawDust() {
      if (!dust.active) return;
      camera.layers.set(DUST_LAYER);
      renderer.render(scene, camera);
      camera.layers.set(0);
    },
    addAir: (picture) => light.addAir(camera, picture),
    dispose() {
      dust.dispose();
      light.dispose();
      craft.model.traverse((m) => {
        m.geometry?.dispose();
        m.material?.dispose();
      });
    },
  };
}
