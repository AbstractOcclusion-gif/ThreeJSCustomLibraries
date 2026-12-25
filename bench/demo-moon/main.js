import {MathUtils, Vector3, WebGLRenderer} from 'three';
import {onLeave} from '../kit/page-lifecycle.js';
import {flightBudget} from '../demo-flyby/performance.js';
import {createFlightPost} from '../demo-flyby/post.js';
import {CRATERS, toInside, toOutside, turnInside, turnOutside, UNIT_KM} from '../demo-core/layout.js';
import {createLift} from '../demo-core/lift.js';
import {createInside} from '../demo-core/part.js';
import {RIDE} from '../demo-core/ride.js';
import {LAYERS} from '../demo-core/well.js';
import {createControls} from './controls.js';
import {createFlight, headingOf} from './flight.js';
import {overHatch, PAD} from './pad.js';
import {SAUCER_VIEW} from './saucer.js';
import {createSpeedTest} from './speed-test.js';
import {createView, GPU_MB} from './view.js';
import {createWorlds, DOOR, mountInside} from './worlds.js';
import {openPack} from './pack.js';
import {MOON, PLACES, whenSunAt} from './body.js';
import makeWorker from './relief.worker.js?worker&inline';
import './style.css';

const $ = (id) => document.getElementById(id);
const LEAVE = {km: 0.5, tilt: 1.15};
const PAGE_LENS = 50; // degrees, of cameraFrame() in demo-earth/navigation.js
const CATCH = {over: 250, under: 1500}; // m from the lift's hatch, over the pad and under the plate inside, where it takes a craft that comes to it
const PREPARE_KM = 100; // from the pad: the inside of the Moon is made ready while the eye is nearer
const READOUT_MS = 250,
  START = Date.UTC(2020, 5, 28, 8, 16);
function fail(error) {
  $('loading').hidden = false;
  $('progress').textContent = 'The Moon could not start. ' + error.message;
  console.error(error);
}
async function start() {
  const renderer = new WebGLRenderer({antialias: false, stencil: false, powerPreference: 'high-performance'});
  renderer.debug.onShaderError = (gl, p, v, f) => {
    fail(Error([gl.getProgramInfoLog(p), gl.getShaderInfoLog(v), gl.getShaderInfoLog(f)].join('\n')));
  };
  const canvas = renderer.domElement;
  document.body.prepend(canvas);
  const pack = await openPack(new URL('./maps/moon.moonpack', import.meta.url));
  $('progress').textContent = 'Shaping the ground…';
  const life = new AbortController(),
    {signal} = life,
    budget = flightBudget(),
    post = createFlightPost(renderer);
  // One set of post effects for both worlds, their edges smoothed on the finished frame (FXAA).
  post.antialias = true;
  post.softGlow = {strength: 1, threshold: 1, spread: 1};
  for (const name of Object.keys(post.softGlow)) $('glow-' + name).addEventListener('input', (e) => (post.softGlow[name] = e.target.valueAsNumber), {signal});
  const lift = createLift(renderer),
    {ride} = lift;
  const view = await createView(renderer, pack, () => new makeWorker(), START, post, lift),
    inside = createInside({renderer, budget, post, lift});
  let ufo = null,
    summoned = null,
    stop, // height at which the UFO levels out, when a place asks for one
    boarding = false, // on the way to the spot where the UFO waits
    held = false, // the lift has the craft
    lens = PAGE_LENS, // degrees: it opens for the UFO
    asked = false; // the inside was asked to make itself ready
  const mouth = PAD.axis.clone().multiplyScalar(MOON.radius + PAD.floor),
    at = new Vector3(),
    way = new Vector3(),
    speed = new Vector3();
  const flight = createFlight(view.ground, view.coverage),
    // What the controls steer inside: the inside's own craft.
    pilot = {get active() { return inside.flying; }, look: inside.look, zoom: inside.zoom},
    worlds = createWorlds({veil: $('veil'), enter, leave}),
    controls = createControls(canvas, flight, view, budget, signal, START, {craft: () => (worlds.inside ? pilot : ufo), travel, toggle, away: () => worlds.inside, doors: [DOOR]}),
    shown = mountInside({inside, controls, budget, signal, visit, leave: () => ride.active || worlds.leave().catch(fail)}),
    test = createSpeedTest(flight, view);
  // Under the veil: the other world takes the canvas, the panels and the craft button.
  function enter() {
    inside.enter();
    // In the lift: the inside's craft takes over where the UFO is, facing the same way and seen from the same side.
    if (ride.active) {
      const {view: seen} = ufo;
      toInside(ufo.position(at), at);
      turnInside(ufo.forward(way), way);
      ufo.leave();
      inside.fly(at.clone(), way.clone(), seen).then(flown, fail);
    }
    arrive(true);
  }
  function leave() {
    // In the lift: the UFO takes over.
    const up = ride.active && inside.flying,
      seen = up && inside.craft.view;
    if (up) {
      toOutside(inside.craft.position, at);
      turnOutside(inside.craft.forward(way), way);
    }
    inside.leave();
    flown();
    arrive(false);
    if (!up) return;
    const km = at.length();
    at.divideScalar(km);
    flight.put({up: at, km: km - MOON.radius - view.ground(at), tilt: flight.tilt, heading: headingOf(at, way)});
    ufo.enter(0, null, seen);
    lens = SAUCER_VIEW.lens;
    controls.flew(true);
  }
  // The real way between the two worlds, each frame. The lift comes for a craft that sinks to its
  // pad on Tycho's floor, or that climbs to its plate in the ceiling of the inside. The page changes world
  // in the middle of the ride, where neither is in sight, once the other world is ready.
  function passage(dt) {
    const within = !worlds.inside && ufo?.active,
      apart = worlds.inside ? Infinity : at.copy(flight.up).multiplyScalar(MOON.radius + flight.km).distanceTo(mouth);
    if (!asked && apart < PREPARE_KM) {
      asked = true;
      prepare().catch(fail);
    }
    if (held !== ride.active) release();
    if (ride.active) {
      if (ride.between && !worlds.busy && (worlds.inside ? ufo : inside.ready)) {
        ride.crossed();
        (worlds.inside ? worlds.leave : worlds.enter)(null).catch(fail);
      }
    } else if (within && ufo.lifting < 0) {
      const over = overHatch(ufo.position(at));
      if (over < CATCH.over) caught(true, over, ufo.position(at).multiplyScalar(1000), ufo.velocity(speed), PAD.axis);
    } else if (worlds.inside && inside.flying && inside.craft.lifting > 0 && !worlds.busy) {
      const {under} = inside;
      if (under < CATCH.under) {
        if (!summoned) summon().catch(fail);
        caught(false, under, at.copy(inside.craft.position).multiplyScalar(UNIT_KM * 1000), inside.craft.velocity(speed), CRATERS.tycho.direction);
      }
    }
    lift.update(dt);
  }
  // away: m to where the lift takes it. from, going: where the craft is and its speed, in m from the middle of the Moon.
  function caught(down, away, from, going, axis) {
    lift.prepare();
    const rises = going.dot(way.copy(from).normalize()), aside = way.copy(from).addScaledVector(axis, -from.dot(axis)).length();
    ride.start(down, away, down ? -rises : rises, aside, aside > 0 ? -going.dot(way) / aside : 0);
    held = true;
  }
  // The lift has let go of the craft: the page shows the panels of the world it is in.
  function release() {
    held = ride.active;
    if (!held) shown.show(worlds.inside);
  }
  async function prepare() {
    lift.prepare();
    await inside.prepare();
  }
  function arrive(on) {
    if (!ride.active) shown.show(on);
    budget.reset();
    resized = true;
  }
  // The craft button and the stick follow the inside's craft.
  function flown() {
    controls.flew(inside.flying);
    document.body.classList.toggle('flying', inside.flying);
  }
  async function flyInside() {
    if (inside.flying) inside.land();
    else await inside.fly();
    flown();
  }
  function visit(place) {
    if (ride.active) return;
    if (inside.flying) inside.land();
    flown();
    inside.visit(place);
  }
  // One UFO, however often it is asked for while its model loads.
  const summon = () =>
    (summoned ??= view.ufo(flight).then(
      (craft) => {
        ufo = craft;
        $('ufoCredit').hidden = !ufo.original;
      },
      (error) => {
        summoned = null;
        throw error;
      },
    ));
  async function board() {
    const target = flight.ahead();
    boarding = true;
    stop = undefined;
    await summon();
    if (boarding) flight.travel(target);
  }
  function toggle() {
    if (worlds.busy || ride.active) return;
    if (worlds.inside) return flyInside().catch(fail);
    if (!boarding && !ufo?.active) {
      controls.flew(true);
      return board().catch(fail);
    }
    controls.flew((boarding = false));
    flight.stop();
    if (!ufo?.active) return;
    ufo.leave();
    flight.clearance = Math.max(LEAVE.km, flight.clearance);
    flight.tilt = Math.min(LEAVE.tilt, flight.tilt);
    flight.settle();
  }
  // With the UFO out, a chosen place is reached near the ground, in front of its view.
  function travel(place) {
    if (worlds.busy || ride.active) return;
    if (place.door) {
      test.stop();
      if (boarding || ufo?.active) toggle();
      return worlds.enter().catch(fail);
    }
    if (place.whale) return meetWhale(place).catch(fail);
    const flying = boarding || ufo?.active;
    stop = undefined;
    if (ufo?.active) ufo.leave();
    boarding = !!flying;
    flight.travel(flying ? flight.ahead(place) : place);
  }
  // The whale is only met from the UFO.
  async function meetWhale(place) {
    ufo?.leave();
    boarding = true;
    controls.flew(true);
    stop = place.stop;
    await summon();
    ufo.whale.again();
    if (boarding) flight.travel(place);
  }
  flight.put(PLACES[0]);
  let resized = true,
    lost = false,
    level = -1,
    read = 0;
  addEventListener('resize', () => (resized = true), {signal});
  canvas.addEventListener('webglcontextlost', () => (lost = true), {signal});
  canvas.addEventListener(
    'webglcontextrestored',
    () =>
      view.reset().then(() => {
        lost = false;
        resized = true;
        budget.reset();
      }, fail),
    {signal},
  );
  $('test').addEventListener(
    'click',
    () => {
      if (worlds.inside || worlds.busy || ride.active) return;
      if (boarding || ufo?.active) toggle();
      $('options').hidden = true;
      test.start((r) => {
        $('options').hidden = false;
        $('result').hidden = false;
        $('result').textContent =
          `${r.fps.toFixed(1)} FPS · 95% under ${r.p95.toFixed(0)} ms · worst ${r.worst.toFixed(0)} ms · ${r.stalls} frames over 50 ms of ${r.frames} · ` +
          `up to ${r.tiles} tiles, ${Math.round(r.triangles / 1000)}k triangles · ${r.uploads} tiles loaded · ${canvas.width}×${canvas.height}`;
      });
    },
    {signal},
  );
  canvas.addEventListener('pointerdown', () => test.stop(), {signal});
  // Fixed poses for automated pictures and tests.
  const probe = location.search.includes('moon-test') ? (window.moonTest = {flight, view, controls, toggle, inside, worlds, lift, budget, post, craft: () => ufo, renderer, PLACES, sunAt: whenSunAt, hold: false}) : null;
  function resize() {
    const shape = innerWidth / innerHeight,
      pixels = Math.min(innerWidth * innerHeight * devicePixelRatio ** 2, probe?.pixels ?? budget.tier.pixels);
    renderer.setPixelRatio(1);
    renderer.setSize(Math.round(Math.sqrt(pixels * shape)), Math.round(Math.sqrt(pixels / shape)), false);
    controls.lens(Math.tan((25 * Math.PI) / 180) / Math.min(1, shape));
    if (worlds.inside) inside.resize();
    resized = false;
  }
  function draw(now, dt) {
    if (resized || level !== budget.level) {
      level = budget.level;
      resize();
    }
    const stats = worlds.inside ? inside.draw(dt, controls.read()) : drawOutside(now, dt);
    worlds.drawn();
    passage(dt);
    if (now - read > READOUT_MS) {
      read = now;
      if (worlds.inside) shown.label();
      else {
        controls.label();
        $('stats').textContent = `${budget.fps ? budget.fps.toFixed(0) : '–'} FPS · ${stats.tiles} tiles · ${Math.round(stats.triangles / 1000)}k tris · ${GPU_MB.toFixed(0)} MB`;
      }
      if (ride.active) labelRide();
    }
    return stats;
  }
  // In the lift, the same in both worlds: how far under the pad, and through what.
  function labelRide() {
    $('where').textContent = 'The lift';
    $('coords').textContent = ride.way < LAYERS.rock ? 'Rock of the crust' : 'Armour of the Moon';
    $('height').textContent = ride.depth.toFixed(1) + ' km';
    $('mode').textContent = 'under the pad';
  }
  function drawOutside(now, dt) {
    view.relief.advance(now, flight.travelling);
    const wide = ufo?.active ? SAUCER_VIEW.lens : PAGE_LENS;
    lens += MathUtils.clamp(wide - lens, -SAUCER_VIEW.opens * dt, SAUCER_VIEW.opens * dt);
    flight.magnification = Math.tan(MathUtils.degToRad(PAGE_LENS / 2)) / Math.tan(MathUtils.degToRad(lens / 2));
    if (test.active) test.step(dt, now);
    else if (ufo?.active && ride.active) ufo.ride(dt, PAD.hatch + Math.max(-ride.up, -RIDE.shutAfter) / 1000, ride.aside, PAD.axis, view.sky.sun);
    else if (ufo?.active) ufo.advance(dt, controls.read(), view.sky.sun);
    else {
      flight.advance(dt, controls.read());
      // A touch may have ended the trip on the way down: board wherever that is.
      if (boarding && ufo && !flight.travelling) {
        boarding = false;
        ufo.enter(stop);
      }
    }
    const stats = view.draw(flight, now, dt, budget.tier.share);
    if (test.active) test.record(stats);
    return stats;
  }
  if (probe) probe.draw = draw;
  function frame(now) {
    if (lost || document.hidden || probe?.hold) return;
    const dt = budget.tick(now);
    if (dt < 0) return;
    draw(now, dt);
    // The quality step holds while the page changes world: the first picture of one is no measure of it.
    budget.sample(null, test.active || worlds.busy || ride.active);
  }
  draw(performance.now(), 0);
  // A browser that cannot compile shaders aside would stop the picture for them later, in flight: it does so now.
  if (!inside.load.parallel) {
    asked = true;
    await prepare();
  }
  renderer.setAnimationLoop(frame);
  $('loading').hidden = true;
  onLeave(() => {
    renderer.setAnimationLoop(null);
    life.abort();
    controls.dispose();
    shown.dispose();
    view.dispose();
    inside.dispose();
    lift.dispose();
    post.dispose();
    renderer.dispose();
  });
}
start().catch(fail);
