import {MathUtils, Matrix4, PerspectiveCamera, Quaternion, Scene, Vector3} from 'three';
import {nav} from '../demo-earth/navigation.js';
import {makeHoverPilot} from '../demo-flyby/fleet.js';
import {MOON} from './body.js';
import {ARC_LAYER} from '../demo-core/cabin.js';
import {turnInside} from '../demo-core/layout.js';
import {RIDE} from '../demo-core/ride.js';
import {createCraftLight} from './craft-light.js';
import {loadCraft} from './craft-model.js';
import {createLunarDust, DUST_LAYER} from './dust.js';
import {HIGHEST} from './flight.js';
import {createWhale} from './whale.js';
import {createSaucer} from './saucer.js';

const {clamp, smoothstep} = MathUtils;
const R = MOON.radius * 1000; // metres
const GAP = 1.88, // the craft's centre above the ground when it rests, as in Flyby's landing.js
  DISC = 5.7; // its radius, m
// The craft goes faster the higher it is, from a careful hover to crossing the Moon in a minute. Up and down: climbShare of
// its height above climbFrom, per second. response: how fast the pilot's wish becomes speed; below 4 x climbShare a craft
// coming down at that pace would reach the ground before it has slowed. liftLeast: leaving the ground asks for no care.
const PACE = {least: 120, perMetre: 24, cruise: 1500, cruiseHeight: 250, climbFrom: 15, climbShare: 2, climbLeast: 4.4, liftLeast: 60, careful: 20, response: 8};
const FOLLOW = [200, 1200]; // m: below the first the craft follows the ground, above the second it keeps its altitude
const EYE_CLEAR = 1.4; // m: the eye stays this far above the ground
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
  const saucer = createSaucer(),
    {view: chase} = saucer,
    attitude = new Quaternion(),
    travelled = new Vector3(),
    frame = new Matrix4(),
    offset = new Vector3(),
    offsetKm = new Vector3(),
    localSun = new Vector3(),
    back = new Vector3(),
    middle = new Vector3();
  let active = false,
    height = 0,
    lastGround = 0,
    lit = 1,
    lifting = 0, // up or down as the pilot asks for it, -1 to 1
    arriving = 0;
  const ground = () => relief.ground(base.up) * 1000;
  // held: down in the well there is no ground to keep the eye above.
  function aimCamera(held = false) {
    const {yaw} = chase,
      away = chase.distance * Math.cos(chase.pitch);
    // Stand the page's camera behind the craft. Its own basis then draws the Moon from there.
    flight.up.copy(base.up);
    flight.east.copy(base.east);
    flight.north.copy(base.north);
    flight.turn(yaw);
    flight.move(0, -away / R);
    const floor = relief.ground(flight.up) * 1000,
      clear = floor + EYE_CLEAR - base.km * 1000,
      rise = Math.max(chase.distance * Math.sin(chase.pitch), held ? Math.min(clear, EYE_CLEAR - RIDE.rest) : clear);
    flight.km = base.km + rise / 1000;
    flight.clearance = flight.km - floor / 1000;
    flight.tilt = Math.PI / 2 - Math.atan2(rise, away) + chase.pitch - saucer.down;
    offset.set(Math.sin(yaw) * away, rise, Math.cos(yaw) * away);
  }
  function lightUp(sun) {
    localSun.set(sun.dot(base.east), sun.dot(base.up), -sun.dot(base.north));
    lit = relief.sunlit(base.up, localSun.y);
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
      lifting = 0;
      saucer.reset(seen);
      travelled.setScalar(0);
      dust.clear();
      aimCamera();
    },
    // How it is seen, for whoever takes it over.
    get view() {
      return saucer.carry();
    },
    // Up or down, as the pilot asks for it with the buttons: -1 to 1.
    get lifting() {
      return lifting;
    },
    leave() {
      active = false;
      dust.clear();
    },
    look: saucer.look,
    zoom: saucer.zoom,
    // In the lift: it stands level where the lift has it. km: from the mean sphere; aside: m from `axis`, the well's.
    ride(dt, km, aside, axis, sun) {
      turnInside(offsetKm.copy(axis).addScaledVector(base.up, -axis.dot(base.up)), middle);
      lift.face(turnInside(base.east, back), middle);
      if (!dt) return;
      saucer.rest(dt, input);
      input.precision = false;
      sim.pos.setScalar(0);
      pilot.advance(sim, dt, input, still, handling);
      base.move(sim.pos.x / R, -sim.pos.z / R);
      const x = axis.dot(base.east), y = axis.dot(base.north), far = Math.hypot(x, y), step = far > 0 ? 1 - aside / R / far : 0;
      base.move(x * step, y * step);
      sim.vel.y = arriving = 0;
      base.km = km;
      lastGround = ground();
      height = km * 1000 - lastGround;
      saucer.pose(dt, sim.q, craft.model.quaternion);
      craft.update(dt, sim);
      aimCamera(lift.ride.phase === 'ride');
      lightUp(sun);
    },
    // stick: {x, y, lift}.
    advance(dt, stick, sun) {
      if (!dt) return;
      lifting = stick.lift;
      let lift = saucer.steer(dt, stick, input, handling.turn);
      if (lifting || (arriving && height - arriving < 0.5)) arriving = 0;
      if (arriving) lift = -clamp((height - arriving) * ARRIVAL.gain, 0.08, 1);
      // Finer relief may have arrived under the craft since the last frame: move with it.
      const settled = ground();
      base.km += (settled - lastGround) / 1000;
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
      let altitude = base.km * 1000 + sim.pos.y + (floor - settled) * hold;
      if (altitude < floor + GAP) {
        altitude = floor + GAP;
        sim.vel.y = Math.max(0, sim.vel.y);
      }
      altitude = Math.min(altitude, HIGHEST * 1000);
      base.km = altitude / 1000;
      height = altitude - floor;
      lastGround = floor;
      travelled.y = altitude;
      saucer.pose(dt, sim.q, craft.model.quaternion);
      craft.update(dt, sim);
      aimCamera();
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
    // Which way the eye looks, level, in the Moon's axes.
    forward(out) {
      saucer.ahead(back);
      return out.copy(base.east).multiplyScalar(back.x).addScaledVector(base.up, back.y).addScaledVector(base.north, -back.z);
    },
    surround(texture) {
      light.surround(texture, frame.makeBasis(base.east, base.up, back.copy(base.north).negate()));
    },
    // level: exposure of the ground, so that both are lit by one sun. ambient: light without the sun, as a share of sunlight.
    // Everything that draws into other buffers comes before the picture: a tablet pays for each switch.
    prepare(level, aspect, frameView, air, ambient) {
      if (craft.model.parent !== scene) scene.add(craft.model);
      light.update({direction: localSun, lit, level, ambient, own: 1 - lift.ride.share, floor: lastGround - base.km * 1000, height, dust: dust.power, thrust: sim.rpm, attitude: saucer.lamps(attitude)});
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
    // Solid parts first, so that the ground behind them costs nothing. Dust and arcs go over the ground at the end.
    drawSolid() {
      camera.layers.set(0);
      renderer.render(scene, camera);
    },
    drawDust() {
      const {active: riding, sealed} = lift.ride;
      if (!dust.active && !riding) return;
      camera.layers.set(ARC_LAYER);
      if (!sealed) camera.layers.enable(DUST_LAYER);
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
