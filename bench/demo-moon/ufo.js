import {
  BackSide, Color, DirectionalLight, Group, HemisphereLight, LatheGeometry, MathUtils, Matrix4, Mesh, MeshStandardMaterial,
  PerspectiveCamera, PointLight, Quaternion, Scene, ShaderMaterial, SphereGeometry, Vector2, Vector3,
} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createEnvironment} from '../../src/core/environment.js';
import {createReflectionProbe} from '../../src/lighting/reflection-probe.js';
import {nav} from '../demo-earth/navigation.js';
import {makeHoverPilot, prepareVehicle, sources} from '../demo-flyby/fleet.js';
import {MOON} from './body.js';
import {createLunarDust} from './dust.js';
import {HIGHEST} from './flight.js';
import {createWhale} from './whale.js';

const {clamp, damp, smoothstep} = MathUtils;
const R = MOON.radius * 1000; // metres
const GAP = 1.88, // the craft's centre above the ground when it rests, as in Flyby's landing.js
  DISC = 5.7; // its radius, m
// The craft goes faster the higher it is, from a careful hover to crossing the Moon in a minute.
const PACE = {least: 26, perMetre: 3.6, cruise: 185, cruiseHeight: 250, climbFrom: 30, climbShare: 0.5, climbLeast: 4.4, careful: 40};
const FOLLOW = [200, 1200]; // m: below the first the craft follows the ground, above the second it keeps its altitude
const CHASE = {distance: 21, near: 13, far: 120, pitch: 0.24, least: -0.05, most: 1.35, aim: 0.13, recentre: 1.1, follow: 5, clear: 1.4};
const ARRIVAL = {height: 60, gain: 0.03}; // m: where the craft comes to a stop on its own after boarding

// A plain saucer of the same size, shown when the private model is not on hand.
function standIn() {
  const scene = new Group();
  const outline = [[0, -0.2], [0.34, -0.2], [0.42, -0.16], [0.95, -0.115], [1, -0.088], [0.97, -0.062], [0.5, 0.045], [0.36, 0.1], [0.31, 0.19], [0.2, 0.245], [0, 0.26]];
  scene.add(new Mesh(new LatheGeometry(outline.map(([x, y]) => new Vector2(x, y)), 64), new MeshStandardMaterial({color: 0xcfd3d6})));
  return {scene};
}
async function loadCraft() {
  if (sources.ufo)
    try {
      const response = await fetch(sources.ufo);
      // The development server answers a missing file with a page.
      if (response.ok && !response.headers.get('content-type')?.includes('html'))
        return {craft: prepareVehicle('ufo', await new GLTFLoader().parseAsync(await response.arrayBuffer(), '')), original: true};
    } catch (error) {
      console.warn('UFO model: ' + error.message);
    }
  return {craft: prepareVehicle('ufo', standIn()), original: false};
}
// What the hull mirrors: black sky, sunlit ground below.
function mirror(renderer, model) {
  const scene = new Scene(),
    shell = new Mesh(
      new SphereGeometry(8, 24, 16),
      new ShaderMaterial({
        side: BackSide,
        vertexShader: 'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:
          'varying vec3 v;void main(){float y=normalize(v).y;float ground=smoothstep(.02,-.03,y);gl_FragColor=vec4(vec3(.46,.44,.41)*ground*(1.-.45*smoothstep(-.5,-1.,y))+vec3(.012)*(1.-ground),1.);}',
      }),
    );
  scene.add(shell);
  const probe = createReflectionProbe({renderer, scene, position: new Vector3(), resolution: 64}),
    texture = probe.capture(),
    metals = [];
  model.traverse((m) => {
    if (!m.isMesh || !m.material.isMeshStandardMaterial) return;
    Object.assign(m.material, {envMap: texture, metalness: 0.6, roughness: 0.3, needsUpdate: true});
    metals.push(m.material);
  });
  shell.geometry.dispose();
  shell.material.dispose();
  return {metals, dispose: () => probe.dispose()};
}

export async function createUfo(renderer, flight, relief) {
  const {craft, original} = await loadCraft();
  // The craft's own space: metres, y up, -z ahead at heading 0, its centre at the origin.
  const scene = new Scene(),
    camera = new PerspectiveCamera(),
    sunLight = new DirectionalLight(0xfffaf0, 3),
    bounce = new HemisphereLight(0x000000, 0xb5aea2, 1),
    environment = createEnvironment(),
    dust = await createLunarDust(scene, environment);
  const glow = new PointLight(0x35c8ff, 60, 34);
  glow.position.y = -2.2;
  scene.add(craft.model, sunLight, sunLight.target, bounce, glow);
  const whale = await createWhale(scene, relief, dust);
  const hull = mirror(renderer, craft.model);
  const base = nav(), // carried along without turning: the pilot holds the heading
    pilot = makeHoverPilot(),
    still = {vel: new Vector3(), mean: new Vector3()},
    sim = {q: new Quaternion(), pos: new Vector3(), vel: new Vector3(), rate: new Vector3(), rpm: 0.4, time: 0, speed: 0};
  const handling = {...craft},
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
  function aimCamera(dt, moving) {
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
      rise = Math.max(chase.distance * Math.sin(chase.pitch), floor + CHASE.clear - base.km * 1000);
    flight.km = base.km + rise / 1000;
    flight.clearance = flight.km - floor / 1000;
    flight.tilt = Math.PI / 2 - Math.atan2(rise, away) + CHASE.aim * Math.min(1, Math.cos(chase.pitch));
    offset.set(Math.sin(yaw) * away, rise, Math.cos(yaw) * away);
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
    // stop: height above ground, m, at which the craft levels out unless the pilot takes over.
    enter(stop = ARRIVAL.height) {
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
      Object.assign(chase, {yaw: 0, pitch: CHASE.pitch, heading: 0});
      travelled.setScalar(0);
      dust.clear();
      aimCamera(0, false);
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
      input.precision = height < PACE.careful;
      handling.speed = clamp(PACE.least + height * PACE.perMetre, PACE.least, PACE.cruise) * Math.max(1, height / PACE.cruiseHeight);
      handling.climb = Math.max(PACE.climbLeast, (height - PACE.climbFrom) * PACE.climbShare);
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
      craft.model.quaternion.copy(sim.q);
      craft.update(dt, sim);
      aimCamera(dt, !!(x || y));
      localSun.set(sun.dot(base.east), sun.dot(base.up), -sun.dot(base.north));
      lit = relief.sunlit(base.up, localSun.y);
      dust.update(dt, {origin: travelled, floor, height: height - GAP, thrust: sim.rpm, resting: height < GAP + 0.05 && lift <= 0, drift: sim.vel});
      whale.update(dt, base, base.km * 1000, sim.vel, dust.power);
    },
    // Uniforms of the ground shader: where the craft is, seen from the camera, in kilometres.
    mark(uniforms, eye) {
      const u = uniforms;
      u.craftSize.value = active ? DISC / 1000 : 0;
      if (!active) {
        u.dustPower.value = u.blobsOn.value = 0;
        return;
      }
      u.craft.value.copy(base.up).multiplyScalar(MOON.radius + base.km).sub(eye);
      u.craftGlow.value = 0.5 + 0.5 * sim.rpm;
      u.dustPower.value = dust.power;
      u.dustTime.value = dust.time;
      u.blobsOn.value = +whale.near;
      if (whale.near)
        whale.balls.forEach(({position: p, radius}, i) => {
          offsetKm.copy(base.east).multiplyScalar(p.x).addScaledVector(base.up, p.y).addScaledVector(base.north, -p.z).divideScalar(1000).add(u.craft.value);
          u.blobs.value[i].set(offsetKm.x, offsetKm.y, offsetKm.z, radius);
        });
    },
    // Drawn over the finished ground with its own depth: nothing on the Moon stands between craft and camera.
    draw(level, aspect, frameView) {
      const shine = lit * level;
      sunLight.position.copy(localSun).multiplyScalar(50);
      sunLight.intensity = 4.6 * shine;
      bounce.intensity = 0.9 * shine + 0.03;
      environment.sun.direction.copy(localSun);
      environment.light.copy(DUST_LIGHT).multiplyScalar(0.02 + shine);
      for (const m of hull.metals) m.envMapIntensity = 0.06 + 1.15 * shine;
      camera.fov = (Math.atan(frameView.half) * 360) / Math.PI;
      camera.aspect = aspect;
      camera.near = 1;
      camera.far = 2000;
      camera.position.copy(offset);
      // From Moon axes to the craft's: east, up, south.
      frame.makeBasis(base.east, base.up, back.copy(base.north).negate()).invert();
      camera.up.copy(frameView.top).transformDirection(frame);
      camera.lookAt(back.copy(frameView.forward).transformDirection(frame).add(offset));
      camera.updateProjectionMatrix();
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(scene, camera);
      renderer.autoClear = true;
    },
    dispose() {
      dust.dispose();
      hull.dispose();
      craft.model.traverse((m) => {
        m.geometry?.dispose();
        m.material?.dispose();
      });
    },
  };
}
const DUST_LIGHT = new Color(0.94, 0.9, 0.84);
