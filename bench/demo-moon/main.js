import {WebGLRenderer} from 'three';
import {onLeave} from '../kit/page-lifecycle.js';
import {flightBudget} from '../demo-flyby/performance.js';
import {createFlightPost} from '../demo-flyby/post.js';
import {createInside} from '../demo-core/part.js';
import {createControls} from './controls.js';
import {createFlight} from './flight.js';
import {createSpeedTest} from './speed-test.js';
import {createView, GPU_MB} from './view.js';
import {createWorlds, DOOR, mountInside} from './worlds.js';
import {openPack} from './pack.js';
import {PLACES, whenSunAt} from './body.js';
import makeWorker from './relief.worker.js?worker&inline';
import './style.css';

const $ = (id) => document.getElementById(id);
const LEAVE = {km: 0.5, tilt: 1.15};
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
  const view = await createView(renderer, pack, () => new makeWorker(), START, post),
    inside = createInside({renderer, budget, post});
  let ufo = null,
    stop, // height at which the UFO levels out, when a place asks for one
    boarding = false; // on the way to the spot where the UFO waits
  const flight = createFlight(view.relief.ground, view.coverage),
    // What the controls steer inside: the inside's own craft, whose chase view turns the other way.
    pilot = {get active() { return inside.flying; }, look: (x, y) => inside.look(-x, y), zoom: inside.zoom},
    worlds = createWorlds({veil: $('veil'), enter, leave}),
    controls = createControls(canvas, flight, view, budget, signal, START, {craft: () => (worlds.inside ? pilot : ufo), travel, toggle, away: () => worlds.inside, doors: [DOOR]}),
    shown = mountInside({inside, controls, budget, signal, visit, leave: () => worlds.leave().catch(fail)}),
    test = createSpeedTest(flight, view);
  // Under the veil: the other world takes the canvas, the panels and the craft button.
  function enter() {
    inside.enter();
    arrive(true);
  }
  function leave() {
    inside.leave();
    flown();
    arrive(false);
  }
  function arrive(on) {
    shown.show(on);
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
    if (inside.flying) inside.land();
    flown();
    inside.visit(place);
  }
  async function summon() {
    if (ufo) return;
    ufo = await view.ufo(flight);
    $('ufoCredit').hidden = !ufo.original;
  }
  async function board() {
    const target = flight.ahead();
    boarding = true;
    stop = undefined;
    await summon();
    if (boarding) flight.travel(target);
  }
  function toggle() {
    if (worlds.busy) return;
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
    if (worlds.busy) return;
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
      if (worlds.inside || worlds.busy) return;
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
  const probe = location.search.includes('moon-test') ? (window.moonTest = {flight, view, controls, toggle, inside, worlds, budget, post, craft: () => ufo, renderer, PLACES, sunAt: whenSunAt, hold: false}) : null;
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
    if (now - read > READOUT_MS) {
      read = now;
      if (worlds.inside) shown.label();
      else {
        controls.label();
        $('stats').textContent = `${budget.fps ? budget.fps.toFixed(0) : '–'} FPS · ${stats.tiles} tiles · ${Math.round(stats.triangles / 1000)}k tris · ${GPU_MB.toFixed(0)} MB`;
      }
    }
    return stats;
  }
  function drawOutside(now, dt) {
    view.relief.advance(now, flight.travelling);
    if (test.active) test.step(dt, now);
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
    budget.sample(null, test.active || worlds.busy);
  }
  draw(performance.now(), 0);
  renderer.setAnimationLoop(frame);
  $('loading').hidden = true;
  onLeave(() => {
    renderer.setAnimationLoop(null);
    life.abort();
    controls.dispose();
    shown.dispose();
    view.dispose();
    inside.dispose();
    post.dispose();
    renderer.dispose();
  });
}
start().catch(fail);
