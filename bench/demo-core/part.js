// The inside of the Moon as a part of a page: its scene, camera, picture and craft. The page owns the renderer, the
// frame budget, the post effects, the screen and the input; it calls draw() while the inside is the world on show.
import {DepthTexture, FloatType, HalfFloatType, MathUtils, PerspectiveCamera, Raycaster, Scene, Sphere, Vector3, WebGLRenderTarget} from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {ORIGINAL} from '../demo-flyby/looks.js';
import {bindBallTouch} from '../kit/ball-touch.js';
import {aimRay, bindSceneTap} from '../kit/input.js';
import {liquidMetalControls} from '../liquid-metal/controls.js';
import {plasmaArcControls, plasmaControls, plasmaCurrentControls, plasmaSparkControls} from '../plasma/controls.js';
import {SAUCER_VIEW} from '../demo-moon/saucer.js';
import {underHatch} from './ceiling.js';
import {createVoidCraft} from './craft.js';
import {ANCHORS, CEILING, CRATERS, HULL, pullAt, TOWER_TIP, UNIT_KM} from './layout.js';
import {RIDE} from './ride.js';
import {createVoid} from './void.js';

// The whole look: a page may show another world with the same post effects, and leave its own settings in them.
export const LOOK = {...ORIGINAL, bloom: .42, threshold: .92, radius: 1.35, vignette: .3, contrast: 1.08, shafts: false};
const VIEW = {fov: 50, near: .0012, liftNear: 2e-5, orbitNear: .01, clear: .3, far: HULL * 2.3, least: .02, most: 4.4};
const SMOOTH = {share: .32, samples: 4};   // quality steps above this share draw smooth edges by multisampling
const PLASMA_STEPS = {least: 6, perShare: 10};   // through the plasma: few, its dither hides them and the halo only grows softer
const TRIP_SECONDS = 2.6, STRING_REACH = .035;

// Places to look from: where the eye is, and what it turns round.
const tycho = CRATERS.tycho.direction, tower = ANCHORS.reduce((a, b) => (b.angleTo(tycho) < a.angleTo(tycho) ? b : a));
const beside = new Vector3().crossVectors(tower, tycho).normalize();
export const PLACES = {
  'The void': {at: new Vector3(2.3, 1.2, 3.5), look: new Vector3()},
  'The core': {at: new Vector3(1.6, 1.1, 2.7), look: new Vector3()},
  'Under a tower': {at: tower.clone().multiplyScalar(TOWER_TIP - .75).addScaledVector(beside, .55), look: tower.clone().multiplyScalar(TOWER_TIP + .25)},
  'Along the strings': {at: tower.clone().multiplyScalar(4.0).addScaledVector(beside, .62), look: tower.clone().multiplyScalar(2.2)},
  'The lift': {at: tycho.clone().multiplyScalar(HULL - .055).addScaledVector(beside, .035), look: tycho.clone().multiplyScalar(CEILING)},
  'In the truss': {at: tower.clone().lerp(ANCHORS.find(a => a !== tower && a.angleTo(tower) < 1.2), .3).normalize().multiplyScalar(4.42), look: tower.clone().multiplyScalar(4.7)},
};
const km = value => (value < 10 ? value.toFixed(1) : Math.round(value).toLocaleString('en'));

// renderer: the page's. budget: flightBudget() of demo-flyby/performance.js. post: createFlightPost() of demo-flyby/post.js.
// Returns the part; `load` holds what it cost to make: {built: ms of creation, first: ms of its first picture (null
// before it), parallel: whether the browser compiles shaders without holding the page, ready: ms that prepare() took}.
// lift: createLift() of lift.js, for a page that takes the craft to another world; none: the ceiling is the end of the way.
export function createInside({renderer, budget, post, lift = null}) {
  const canvas = renderer.domElement, scene = new Scene(), camera = new PerspectiveCamera(VIEW.fov, 1, VIEW.orbitNear, VIEW.far), noSun = new Vector3(0, 1, 0);
  const target = new WebGLRenderTarget(1, 1, {type: HalfFloatType, depthTexture: new DepthTexture(1, 1, FloatType)});
  const picture = {color: target.texture, depth: target.depthTexture};
  const orbit = new OrbitControls(camera, canvas);
  // Off until the inside is on show: the canvas may be another world's.
  Object.assign(orbit, {enableDamping: true, enablePan: false, minDistance: VIEW.least, maxDistance: VIEW.most, autoRotate: true, autoRotateSpeed: .3, enabled: false});
  camera.position.copy(PLACES['The void'].at);
  const started = performance.now(), inside = createVoid({renderer, scene}), {core} = inside;
  const load = {built: performance.now() - started, first: null, parallel: renderer.extensions.has('KHR_parallel_shader_compile'), ready: null};

  let lens = VIEW.fov;   // degrees: it opens for a craft in flight
  function openLens(degrees) {
    lens = degrees;
    // It keeps its width on a tall screen.
    const half = Math.tan(lens * Math.PI / 360) / Math.min(1, camera.aspect);
    camera.fov = 2 * Math.atan(half) * 180 / Math.PI;
    camera.updateProjectionMatrix();
    inside.lens(half, canvas.height);
  }
  let craft = null, loading = null, prepared = null, flying = false, shown = false, trip = null, unbind = [];
  // One craft, however often it is asked for while its model loads.
  const summon = () => (loading ??= createVoidCraft({renderer, scene, nearest: inside.nearest, lift, onHit: inside.struck}).then(made => (craft = made)));
  // The void, and the craft over it, into the part's own picture.
  function paint(dt, withCraft) {
    camera.updateMatrixWorld();
    // Between the worlds only the lift is in sight. Out of it, its own hatch stands for the one in the plate.
    const riding = withCraft && lift?.ride.active, sealed = riding && lift.ride.sealed;
    inside.ceiling.hatch.visible = !riding || lift.ride.phase === 'pull';
    if (!sealed) {
      inside.update(dt, camera, withCraft ? craft.position : null);
      inside.reflect();
    }
    renderer.setRenderTarget(target);
    if (sealed) renderer.clear();
    else renderer.render(scene, camera);
    if (withCraft) {
      renderer.autoClear = false;
      renderer.clearDepth();
      craft.draw(camera, dt, core.options.power);
      renderer.autoClear = true;
    }
    renderer.setRenderTarget(null);
  }
  const ray = new Raycaster(), ball = new Sphere(new Vector3(), 1), hit = new Vector3();
  const part = {
    inside, core, camera, orbit, load,
    get flying() { return flying; },
    get craft() { return craft; },
    // km above the metal.
    get height() { return flying ? craft.height : (camera.position.length() - 1) * UNIT_KM; },
    // m under the hatch of the lift while the craft is under its plate, Infinity elsewhere.
    get under() { return flying ? underHatch(craft.position) : Infinity; },
    // Whether a craft can take over at once, with no wait for a model or a shader.
    get ready() { return load.ready !== null; },
    // Makes everything the first picture needs while another world is on show: the craft, the shaders, the buffers.
    // Where the browser can, the shaders are compiled off the page's thread; the rest holds the page for one frame.
    prepare() {
      return (prepared ??= (async () => {
        const start = performance.now();
        await summon();
        part.resize();
        // Shaders are compiled for the picture they draw into.
        renderer.setRenderTarget(target);
        const compiled = Promise.all([renderer.compileAsync(scene, camera), craft.compile()]);
        renderer.setRenderTarget(null);
        await compiled;
        // One picture nobody sees, from where a craft comes out of the lift. Not while the inside is on show: it has drawn.
        if (!shown) {
          const eye = camera.position.clone(), aim = camera.quaternion.clone();
          craft.enter(hit.copy(tycho).multiplyScalar(CEILING - RIDE.rest / (UNIT_KM * 1000)), tycho, camera);
          paint(0, true);
          camera.position.copy(eye);
          camera.quaternion.copy(aim);
        }
        load.ready = performance.now() - start;
      })());
    },
    // The inside comes on show: its taps and its orbit view take the canvas.
    enter() {
      if (shown) return;
      shown = true;
      orbit.enabled = !flying;
      unbind = [
        bindBallTouch({element: canvas, camera, orbit, radius: 1, onTap: point => core.strikeAt(point)}),
        bindSceneTap(canvas, event => {
          aimRay(ray, event, canvas, camera);
          if (ray.ray.intersectSphere(ball, hit)) return;
          const bundle = inside.strings.pick(ray.ray, STRING_REACH);
          if (bundle >= 0) inside.pluck(bundle);
        }),
      ];
    },
    // It leaves the canvas to another world. Nothing is disposed: it comes back as it was left.
    leave() {
      if (!shown) return;
      shown = false;
      if (flying) part.land();
      orbit.enabled = false;
      for (const off of unbind) off();
      unbind = [];
    },
    // place: one of PLACES. Not while flying: land first.
    visit({at, look}) { trip = {t: 0, from: camera.position.clone(), to: at, lookFrom: orbit.target.clone(), look}; },
    // at, towards: where the craft starts and which way it faces; without them, where the eye is. seen: how it was seen in
    // the world it comes from. It starts from rest.
    async fly(at, towards, seen) {
      // With its craft at hand it takes over at once: the next picture shows it.
      if (!craft) await summon();
      // The page may have left for another world meanwhile.
      if (!shown || flying) return;
      flying = true;
      trip = null;
      orbit.enabled = false;
      camera.near = VIEW.near;
      camera.updateProjectionMatrix();
      // From the other world it is seen through the same lens.
      if (seen) lens = SAUCER_VIEW.lens;
      craft.enter(at ?? camera.position, towards ?? camera.getWorldDirection(hit), camera, null, seen);
    },
    land() {
      flying = false;
      camera.near = VIEW.orbitNear;
      camera.up.set(0, 1, 0);
      camera.updateProjectionMatrix();
      orbit.target.set(0, 0, 0);
      orbit.enabled = shown;
    },
    // Of the craft's chase view, while flying.
    look(x, y) { craft.look(x, y); },
    zoom(change) { craft.zoom(change); },
    // After the page sized the canvas, and when the quality step changed.
    resize() {
      const {share} = budget.tier, shape = innerWidth / innerHeight;
      const samples = share > SMOOTH.share ? SMOOTH.samples : 0;
      if (target.samples !== samples) { target.samples = samples; target.dispose(); }
      target.setSize(canvas.width, canvas.height);
      camera.aspect = shape;
      openLens(lens);
      inside.detail(share);
      core.plasma.setSteps(PLASMA_STEPS.least + Math.round(PLASMA_STEPS.perShare * share));
    },
    // One frame, onto the screen. input: {x, y, lift} of the pilot, read while flying.
    draw(dt, input) {
      const start = load.first === null && performance.now();
      if (trip) {
        trip.t = Math.min(1, trip.t + dt / TRIP_SECONDS);
        const s = MathUtils.smootherstep(trip.t, 0, 1), far = MathUtils.lerp(trip.from.length(), trip.to.length(), s);
        // Round the core, never through it.
        camera.position.lerpVectors(trip.from, trip.to, s);
        camera.position.setLength(Math.max(far, 1.3));
        orbit.target.lerpVectors(trip.lookFrom, trip.look, s);
        if (trip.t === 1) trip = null;
      }
      const riding = flying && lift?.ride.active, wide = flying ? SAUCER_VIEW.lens : VIEW.fov;
      // What the craft is about to touch is in the picture too: the nearer it is, the nearer the picture begins.
      if (flying) camera.near = riding ? VIEW.liftNear : MathUtils.clamp(craft.gap / UNIT_KM * VIEW.clear, VIEW.liftNear, VIEW.near);
      if (flying || lens !== wide) openLens(lens + MathUtils.clamp(wide - lens, -SAUCER_VIEW.opens * dt, SAUCER_VIEW.opens * dt));
      if (riding) craft.ride(dt, CEILING - Math.max(-lift.ride.down, -RIDE.shutAfter) / (UNIT_KM * 1000), lift.ride.aside / (UNIT_KM * 1000), tycho, camera);
      else if (flying) craft.advance(dt, input, camera);
      else orbit.update();
      paint(dt, flying);
      Object.assign(post.settings, LOOK);
      post.draw(picture, camera, noSun, 0, budget.tier.share, 0, 0, target.samples === 0);
      if (start) load.first = performance.now() - start;
    },
    // Where the eye or the craft is, in words.
    readout() {
      const r = camera.position.length();
      return flying
        ? `${km(craft.height)} km above the metal · ${km(craft.speed / 1000)} km/s · nearest thing ${km(craft.gap)} km · pull ${craft.pull.toFixed(2)} g`
        : `${km((r - 1) * UNIT_KM)} km above the metal · pull ${pullAt(r).toFixed(2)} g`;
    },
    // The inside's controls, in a lil-gui panel of the page.
    controls(gui) {
      gui.add(core.options, 'power', 0, 1, .01).name('Core power');
      gui.add(inside, 'beamOn').name('Light beam');
      gui.add(core.options, 'mirror').name('Live reflections');
      gui.add(core.plasma.mesh, 'visible').name('Plasma');
      gui.add(orbit, 'autoRotate').name('Turn slowly');
      gui.add(post, 'antialias').name('Antialiasing (FXAA)');
      liquidMetalControls(gui, core.metal.look).close();
      plasmaControls(gui, core.plasma.look).close();
      plasmaArcControls(gui, core.arcs.look).close();
      plasmaSparkControls(gui, core.sparks.look).close();
      plasmaCurrentControls(gui, inside.strings.current.look).close();
      return gui;
    },
    dispose() {
      part.leave();
      craft?.dispose();
      inside.dispose();
      target.depthTexture.dispose();
      target.dispose();
      orbit.dispose();
    },
  };
  return part;
}
