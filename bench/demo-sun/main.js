import {MathUtils, WebGLRenderer} from 'three';
import {onLeave} from '../kit/page-lifecycle.js';
import {flightBudget} from '../demo-flyby/performance.js';
import {createFlightPost} from '../demo-flyby/post.js';
import {createFlight} from '../demo-moon/flight.js';
import {SAUCER_VIEW} from '../demo-moon/saucer.js';
import {PLACES, SUN} from './body.js';
import {createControls} from './controls.js';
import {createCraft} from './craft.js';
import {createView} from './view.js';
import './style.css';

const $ = id => document.getElementById(id);
const READOUT_MS = 250, PAGE_LENS = 50;   // degrees: the lens of cameraFrame() in demo-earth/navigation.js
const half = lens => Math.tan(MathUtils.degToRad(lens / 2));
function fail(error) {
  $('loading').hidden = false;
  $('progress').textContent = 'The Sun could not start. ' + error.message;
  console.error(error);
}
function start() {
  const renderer = new WebGLRenderer({antialias: false, stencil: false, powerPreference: 'high-performance'}), canvas = renderer.domElement;
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => fail(Error([gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)].join('\n')));
  document.body.prepend(canvas);
  const life = new AbortController(), {signal} = life, budget = flightBudget(), post = createFlightPost(renderer);
  post.antialias = true;
  post.softGlow = {strength: 1, threshold: 1, spread: 1};
  const flight = createFlight(() => 0, undefined, SUN), view = createView(renderer, post);
  // The UFO, as on the Moon page: it is made at its first flight, and boarded where the eye is once the eye is there.
  let craft = null, summoned = null, boarding = false, lens = PAGE_LENS;
  const summon = () => (summoned ??= createCraft(renderer, flight, view.scene).then(made => { craft = made; $('ufoCredit').hidden = !craft.original; }, error => { summoned = null; throw error; }));
  function toggle() {
    const flying = boarding || craft?.active;
    controls.flew(boarding = !flying);
    if (!flying) return summon().catch(fail);
    flight.stop();
    craft?.leave();
  }
  // With the UFO out, it is boarded again at the chosen place.
  function travel(place) {
    boarding ||= !!craft?.active;
    craft?.leave();
    flight.travel(place);
  }
  const controls = createControls(canvas, flight, view, post, budget, signal, {craft: () => craft, toggle, travel});
  flight.put(PLACES[0]);
  const probe = location.search.includes('sun-test') ? (window.sunTest = {flight, view, post, budget, renderer, PLACES, toggle, craft: () => craft, hold: false}) : null;
  let level = -1, resized = true, lost = false, read = 0;
  addEventListener('resize', () => { resized = true; }, {signal});
  canvas.addEventListener('webglcontextlost', () => { lost = true; }, {signal});
  canvas.addEventListener('webglcontextrestored', () => { view.reset(); lost = false; resized = true; budget.reset(); }, {signal});
  function resize() {
    const shape = innerWidth / innerHeight, pixels = Math.min(innerWidth * innerHeight * devicePixelRatio ** 2, probe?.pixels ?? budget.tier.pixels);
    renderer.setPixelRatio(1);
    renderer.setSize(Math.round(Math.sqrt(pixels * shape)), Math.round(Math.sqrt(pixels / shape)), false);
    controls.lens(half(PAGE_LENS) / Math.min(1, shape));
    level = budget.level;
    resized = false;
  }
  function draw(now, dt) {
    if (resized || level !== budget.level) resize();
    const wide = craft?.active ? SAUCER_VIEW.lens : PAGE_LENS;
    lens += MathUtils.clamp(wide - lens, -SAUCER_VIEW.opens * dt, SAUCER_VIEW.opens * dt);
    flight.magnification = half(PAGE_LENS) / half(lens);
    if (craft?.active) craft.advance(dt, controls.read());
    else {
      flight.advance(dt, controls.read());
      if (boarding && craft && !flight.travelling) { boarding = false; craft.enter(); }
    }
    view.draw(flight, dt, budget.tier.share, craft);
    if (now - read < READOUT_MS) return;
    read = now;
    controls.label();
    $('stats').textContent = `${budget.fps ? budget.fps.toFixed(0) : '–'} FPS · quality step ${budget.level + 1} of 7`;
  }
  if (probe) probe.draw = draw;
  draw(performance.now(), 0);
  renderer.setAnimationLoop(now => {
    if (lost || document.hidden || probe?.hold) return;
    const dt = budget.tick(now);
    if (dt < 0) return;
    draw(now, dt);
    budget.sample(null);
  });
  if (!$('progress').textContent.startsWith('The Sun could')) $('loading').hidden = true;
  onLeave(() => {
    renderer.setAnimationLoop(null);
    life.abort();
    controls.dispose();
    craft?.dispose();
    view.dispose();
    post.dispose();
    renderer.dispose();
  });
}
try { start(); } catch (error) { fail(error); }
