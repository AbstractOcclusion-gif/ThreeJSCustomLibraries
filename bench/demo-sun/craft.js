// The UFO over the Sun. It is flown and seen as over the Moon and in its core (demo-moon/saucer.js and Flyby's hover pilot),
// and lit as in the core (demo-core/craft.js): the lamp is the Sun, straight below, and the hull mirrors the real surface and
// arches round it. It has a scene of its own in metres; the Sun is in radii, and the eye is so near the craft that both see
// the Sun from the same place.
import {DirectionalLight, Euler, HemisphereLight, MathUtils, Matrix4, PerspectiveCamera, Quaternion, Scene, Vector3} from 'three';
import {createReflectionProbe} from '../../src/lighting/reflection-probe.js';
import {nav} from '../demo-earth/navigation.js';
import {makeHoverPilot} from '../demo-flyby/fleet.js';
import {loadCraft} from '../demo-moon/craft-model.js';
import {createSaucer} from '../demo-moon/saucer.js';
import {SUN} from './body.js';

// As the page's own flight (demo-moon/flight.js): the higher, the faster. share: of its height a second, along the Sun;
// climb: the same up and down; response: how fast the pilot's wish becomes speed, per second.
export const PACE = {share: .85, climb: .9, response: 6};
// m/s at this many km above the Sun.
export const speedAt = km => PACE.share * Math.min(km, SUN.radius) * 1000;
// What the hull mirrors: a small cube of the Sun's own scene, taken again every `cooldown` s. near, far: radii.
const PROBE = {resolution: 64, near: 1e-4, far: 40, cooldown: 2.5};
// Every light has a source: the Sun below, and what little comes back from the gas above.
const LIGHT = {sun: 0xffa040, strength: 5, sky: 0x1a0803, ground: 0xff7a1a, faint: .8};
const LEVEL = Math.PI / 2;   // rad: how the page's own eye looks at most when it takes over again
const {clamp} = MathUtils;

// flight: the page's createFlight(), which the craft carries along as its eye. around: the Sun's scene, drawn round the eye.
export async function createCraft(renderer, flight, around) {
  const {craft, original} = await loadCraft();
  const scene = new Scene(), camera = new PerspectiveCamera(), key = new DirectionalLight(LIGHT.sun, LIGHT.strength);
  key.position.set(0, -1, 0);   // the Sun is always straight below
  scene.add(craft.model, key, new HemisphereLight(LIGHT.sky, LIGHT.ground, LIGHT.faint));
  const probe = createReflectionProbe({renderer, scene: around, position: new Vector3(), ...PROBE});
  const base = nav(), pilot = makeHoverPilot(), handling = {...craft, response: PACE.response}, still = {vel: new Vector3(), mean: new Vector3()};
  const input = {power: .5, pitch: 0, roll: 0, yaw: 0, strafe: false, precision: false};
  const sim = {q: new Quaternion(), pos: new Vector3(), vel: new Vector3(), rate: new Vector3(), rpm: .4, time: 0, speed: 0};
  const saucer = createSaucer(), {view: chase} = saucer, offset = new Vector3(), back = new Vector3(), frame = new Matrix4(), turn = new Quaternion(), spin = new Euler();
  let active = false;
  // Stands the page's eye behind the craft: its own basis then draws the Sun from there.
  function aim() {
    const away = chase.distance * Math.cos(chase.pitch);
    flight.up.copy(base.up);
    flight.east.copy(base.east);
    flight.north.copy(base.north);
    flight.turn(chase.yaw);
    flight.clearance = base.km;
    flight.settle();
    flight.tilt = Math.PI / 2 - saucer.down;
    offset.set(Math.sin(chase.yaw) * away, chase.distance * Math.sin(chase.pitch), Math.cos(chase.yaw) * away);
  }
  return {
    original,
    get active() { return active; },
    get speed() { return sim.vel.length(); },   // m/s
    // Takes over where the page's eye is.
    enter() {
      active = true;
      base.up.copy(flight.up);
      base.north.copy(flight.north);
      base.east.copy(flight.east);
      base.km = clamp(flight.clearance, SUN.lowest, SUN.highest);
      sim.q.identity();
      sim.pos.setScalar(0);
      pilot.reset(sim);
      saucer.reset();
      probe.invalidate();
      aim();
    },
    leave() {
      active = false;
      flight.tilt = Math.min(flight.tilt, LEVEL);
    },
    look: saucer.look,
    zoom: saucer.zoom,
    // stick: {x, y, lift}.
    advance(dt, stick) {
      if (!dt) return;
      saucer.steer(dt, stick, input, handling.turn);
      handling.speed = speedAt(base.km);
      handling.climb = PACE.climb * base.km * 1000;
      sim.pos.setScalar(0);
      pilot.advance(sim, dt, input, still, handling);
      base.move(sim.pos.x / (SUN.radius * 1000), -sim.pos.z / (SUN.radius * 1000));
      const km = base.km + sim.pos.y / 1000;
      base.km = clamp(km, SUN.lowest, SUN.highest);
      if (base.km !== km) sim.vel.y = 0;
      saucer.pose(dt, sim.q, craft.model.quaternion);
      craft.update(dt, sim);
      aim();
    },
    // Before the picture, into its own buffers: what the hull mirrors.
    mirror(dt) {
      probe.update(dt);
      probe.invalidate();
    },
    // Over the picture of the Sun, whose depth the caller has cleared: nothing there is ever nearer than the craft.
    // frameView: cameraFrame() of the flight.
    draw(frameView, aspect) {
      if (craft.model.parent !== scene) scene.add(craft.model);
      // From the Sun's axes to the craft's: east, up, south.
      frame.makeBasis(base.east, base.up, back.copy(base.north).negate()).invert();
      scene.environment = probe.texture;
      scene.environmentRotation.copy(spin.setFromQuaternion(turn.setFromRotationMatrix(frame)));
      Object.assign(camera, {fov: Math.atan(frameView.half) * 360 / Math.PI, aspect, near: 1, far: 2000});
      camera.position.copy(offset);
      camera.up.copy(frameView.top).transformDirection(frame);
      camera.lookAt(back.copy(frameView.forward).transformDirection(frame).add(offset));
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    },
    dispose() {
      probe.dispose();
      craft.model.traverse(m => { m.geometry?.dispose(); m.material?.dispose(); });
    },
  };
}
