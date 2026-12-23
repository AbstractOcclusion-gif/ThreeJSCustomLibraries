import {WebGLRenderer} from 'three';
import {onLeave} from '../kit/page-lifecycle.js';
import {flightBudget} from '../demo-flyby/performance.js';
import {createControls} from './controls.js';
import {createFlight} from './flight.js';
import {createSpeedTest} from './speed-test.js';
import {createView, GPU_MB} from './view.js';
import {openPack} from './pack.js';
import {PLACES, whenSunAt} from './body.js';
import makeWorker from './relief.worker.js?worker&inline';
import './style.css';

const $ = (id) => document.getElementById(id);
const READOUT_MS = 250,
  START = Date.UTC(2020, 5, 28, 8, 16);
function fail(error) {
  $('loading').hidden = false;
  $('progress').textContent = 'The Moon could not start. ' + error.message;
  console.error(error);
}
async function start() {
  const renderer = new WebGLRenderer({antialias: true, stencil: false, powerPreference: 'high-performance'});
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
    view = await createView(renderer, pack, () => new makeWorker(), START);
  const flight = createFlight(view.relief.ground),
    controls = createControls(canvas, flight, view, budget, signal, START),
    test = createSpeedTest(flight, view);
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
      view.relief.reset().then(() => {
        lost = false;
        resized = true;
        budget.reset();
      }, fail),
    {signal},
  );
  $('test').addEventListener(
    'click',
    () => {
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
  const probe = location.search.includes('moon-test') ? (window.moonTest = {flight, view, controls, renderer, PLACES, sunAt: whenSunAt, hold: false}) : null;
  function resize() {
    const shape = innerWidth / innerHeight,
      pixels = Math.min(innerWidth * innerHeight * devicePixelRatio ** 2, probe?.pixels ?? budget.tier.pixels);
    renderer.setPixelRatio(1);
    renderer.setSize(Math.round(Math.sqrt(pixels * shape)), Math.round(Math.sqrt(pixels / shape)), false);
    controls.lens(Math.tan((25 * Math.PI) / 180) / Math.min(1, shape));
    resized = false;
  }
  function draw(now, dt) {
    if (resized || level !== budget.level) {
      level = budget.level;
      resize();
    }
    if (test.active) test.step(dt, now);
    else flight.advance(dt, controls.read());
    const stats = view.draw(flight, now, dt);
    if (test.active) test.record(stats);
    if (now - read > READOUT_MS) {
      read = now;
      controls.label();
      $('stats').textContent = `${budget.fps ? budget.fps.toFixed(0) : '–'} FPS · ${stats.tiles} tiles · ${Math.round(stats.triangles / 1000)}k tris · ${GPU_MB.toFixed(0)} MB`;
    }
    return stats;
  }
  if (probe) probe.draw = draw;
  function frame(now) {
    if (lost || document.hidden || probe?.hold) return;
    const dt = budget.tick(now);
    if (dt < 0) return;
    draw(now, dt);
    budget.sample(null, test.active);
  }
  draw(performance.now(), 0);
  renderer.setAnimationLoop(frame);
  $('loading').hidden = true;
  onLeave(() => {
    renderer.setAnimationLoop(null);
    life.abort();
    controls.dispose();
    view.dispose();
    renderer.dispose();
  });
}
start().catch(fail);
