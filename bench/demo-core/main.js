// The inside of the Moon on a page of its own: the part (part.js), with this page's renderer, panel and input.
import {MathUtils} from 'three';
import {createFlightPost} from '../demo-flyby/post.js';
import {flightBudget} from '../demo-flyby/performance.js';
import {createBenchPanel} from '../panel.js';
import {benchRenderer, onLeave, STATUS_REFRESH_MS} from '../kit/page.js';
import {createTouchControls} from '../kit/touch-controls.js';
import {createInside, PLACES} from './part.js';
import '../bench.css';
import './style.css';

const LOOK_SPEED = .0042;
const KEYS = {KeyW: [0, 1, 0], ArrowUp: [0, 1, 0], KeyS: [0, -1, 0], ArrowDown: [0, -1, 0], KeyA: [-1, 0, 0], ArrowLeft: [-1, 0, 0], KeyD: [1, 0, 0], ArrowRight: [1, 0, 0], KeyE: [0, 0, 1], KeyQ: [0, 0, -1]};

const $ = id => document.getElementById(id);
const renderer = benchRenderer(), canvas = renderer.domElement;
// The stylesheet keeps the canvas on the window, turned or not: the renderer sizes only its picture (resize()).
canvas.style.width = canvas.style.height = '';
const budget = flightBudget(), post = createFlightPost(renderer);
post.antialias = true;   // thin steel everywhere: edges smoothed on the finished frame, at every quality step
post.softGlow = {strength: 1, threshold: 1, spread: 1};
const part = createInside({renderer, budget, post}), {core, inside, camera, orbit} = part;
part.enter();

const life = new AbortController(), {signal} = life;
let touch = null;
function visit(place) {
  if (part.flying) land();
  part.visit(place);
}
for (const [name, place] of Object.entries(PLACES)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = name;
  button.addEventListener('click', () => visit(place), {signal});
  $('places').append(button);
}
const keys = new Set(), input = {x: 0, y: 0, lift: 0};
async function fly() {
  if (part.flying) return;
  $('fly').disabled = true;
  await part.fly();
  $('fly').disabled = false;
  touch = createTouchControls({
    buttons: [{id: 'up', label: 'Up', code: 'KeyE'}, {id: 'down', label: 'Down', code: 'KeyQ'}, {id: 'leave', label: '✕', code: 'Leave', row: 'top'}],
    onPress: code => (code === 'Leave' ? land() : keys.add(code)), onRelease: code => keys.delete(code),
  });
  document.body.classList.add('flying');
}
function land() {
  part.land();
  keys.clear();
  touch.dispose();
  document.body.classList.remove('flying');
}
const toggle = () => (part.flying ? land() : fly().catch(error => { $('error').hidden = false; $('error').textContent = error.message; }));
$('fly').addEventListener('click', toggle, {signal});
addEventListener('keydown', event => {
  if (event.target.matches?.('input,select')) return;
  if (event.code === 'KeyF' && !event.repeat) toggle();
  else if (KEYS[event.code]) keys.add(event.code);
}, {signal});
addEventListener('keyup', event => keys.delete(event.code), {signal});
const fingers = new Map();
canvas.addEventListener('pointerdown', event => fingers.set(event.pointerId, event), {signal});
canvas.addEventListener('pointermove', event => {
  const old = fingers.get(event.pointerId);
  if (!old) return;
  if (part.flying && fingers.size === 1) part.look((old.clientX - event.clientX) * LOOK_SPEED, (event.clientY - old.clientY) * LOOK_SPEED);
  else if (part.flying) {
    const other = [...fingers.values()].find(p => p.pointerId !== event.pointerId), apart = p => Math.max(20, Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY));
    part.zoom(Math.log(apart(old) / apart(event)));
  }
  fingers.set(event.pointerId, event);
}, {signal});
for (const name of ['pointerup', 'pointercancel']) canvas.addEventListener(name, event => fingers.delete(event.pointerId), {signal});
canvas.addEventListener('wheel', event => { if (part.flying) part.zoom(MathUtils.clamp(event.deltaY * .0016, -.5, .5)); }, {signal, passive: true});
function read() {
  input.x = input.y = input.lift = 0;
  for (const code of keys) if (KEYS[code]) { input.x += KEYS[code][0]; input.y += KEYS[code][1]; input.lift += KEYS[code][2]; }
  input.x = MathUtils.clamp(input.x - touch.move.x, -1, 1);
  input.y = MathUtils.clamp(input.y + touch.move.y, -1, 1);
  return input;
}

const gui = part.controls(createBenchPanel('Inside the Moon'));
if (matchMedia('(max-width: 900px)').matches) gui.close();

let level = -1, resized = true, readout = 0;
addEventListener('resize', () => { resized = true; }, {signal});
function resize() {
  const {pixels} = budget.tier, shape = innerWidth / innerHeight, count = Math.min(innerWidth * innerHeight * devicePixelRatio ** 2, pixels);
  renderer.setPixelRatio(1);
  renderer.setSize(Math.round(Math.sqrt(count * shape)), Math.round(Math.sqrt(count / shape)), false);
  part.resize();
  level = budget.level;
  resized = false;
}
function draw(dt) {
  if (resized || level !== budget.level) resize();
  part.draw(dt, part.flying ? read() : input);
}
function report() {
  $('status').textContent = `${budget.fps ? budget.fps.toFixed(0) : '–'} FPS · quality step ${budget.level + 1} of 7`;
  $('flight').textContent = part.readout();
}
draw(0);
if (!location.search.includes('core-test')) renderer.setAnimationLoop(now => {
  if (document.hidden) return;
  const dt = budget.tick(now);
  if (dt < 0) return;
  draw(dt);
  budget.sample(null);
  if (now - readout > STATUS_REFRESH_MS) { readout = now; report(); }
});
document.body.dataset.ready = 'true';
window.coreTest = {core, inside, camera, orbit, draw, budget, PLACES, fly, land, keys, renderer, report, post, part, craft: () => part.craft};
onLeave(() => {
  renderer.setAnimationLoop(null);
  life.abort();
  part.dispose();
  post.dispose();
  gui.destroy();
  renderer.dispose();
});
