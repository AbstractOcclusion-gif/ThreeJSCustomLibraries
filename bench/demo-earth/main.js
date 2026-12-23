import {atSite} from './flight/track.js';
import {skyAt} from './sky.js';
import {cloudMeter} from './weather/meter.js';
import {aircraftView} from './aviation/aircraft.js';
import {probePose} from './horizon/route.js';
import {homePose} from './inland/tour.js';
import {guard} from './inland/clearance.js';
import {vermeille, border} from './flight/vermeille.js';
import {WebGLRenderer} from 'three';
import {startFrameLoop, onLeave} from '../kit/page-lifecycle.js';
import {flightBudget} from '../demo-flyby/performance.js';
import {nav, cameraFrame} from './navigation.js';
import {makeFlight} from './flight/bridge.js';
import {controls} from './controls.js';
import {recorder} from './flight/recorder.js';
import {flightMusic} from './music.js';
import {windAudio} from './audio.js';
import {comparison} from './terrain/comparison.js';
import './style.css';
import './terrain/panel.css';
import {instruments} from './weather/instruments.js';
import {weatherPanel} from './weather/weather-panel.js';
import './weather/overlay.css';

const loading = document.getElementById('loading');
function fail(error) {
  loading.hidden = false;
  loading.textContent = 'E43.0b could not start. ' + error.message;
  console.error(error);
}
async function start() {
  const renderer = new WebGLRenderer({
    depth: true,
    stencil: false,
    antialias: false,
    powerPreference: 'high-performance',
  });
  renderer.debug.onShaderError = (gl, p, v, f) => {
    throw Error(gl.getProgramInfoLog(p) + gl.getShaderInfoLog(v) + gl.getShaderInfoLog(f));
  };
  const canvas = renderer.domElement;
  document.body.prepend(canvas);
  const lifetime = new AbortController(),
    {signal} = lifetime;
  const state = nav(),
    budget = flightBudget(),
    view = await makeFlight(renderer, budget, signal);
  const aircraft = aircraftView(renderer, signal, view.living.helicopter),
    ui = controls(canvas, state, budget, signal, view.survey, aircraft),
    audio = windAudio(signal);
  flightMusic(signal);
  view.living.bind(ui,state);
  const bay=nav();
  atSite(bay,208,811,.03,1.35,0);
  state.formations = view.atlas.formations;
  state.sky = view.sky;
  state.formations.choose(document.getElementById('formation').value, state.up);
  const flow = instruments(view.atlas, signal),
    lab29 = weatherPanel(state, view, signal, ui);
  const record = recorder(signal);
  const lab = comparison(state, ui, view.terrain, budget, signal);
  const meter = (state.cloudMeter = cloudMeter(renderer, state, signal));
  // Opt-in deterministic poses and same-frame readbacks for offline regression.
  const probe = location.search.includes('survey-test') ? (window.surveyTest = {}) : null;
  let lastLive = 0;
  let lost = false,
    resized = true,
    level = -1,
    pixelLimit = 0;
  // Two smaller render sizes for sustained overload at the bottom Flyby tier.
  // Only react to completed measurement windows. Keep fixed presets reproducible.
  let overload = 0,
    headroom = 0,
    nextReview = 0;
  const rescue = [520000, 340000, 220000];
  addEventListener(
    'resize',
    () => {
      resized = true;
    },
    {signal},
  );
  canvas.addEventListener(
    'webglcontextlost',
    () => {
      loading.hidden = false;
      lost = true;
      view.living.leave();
      meter.reset();
      lastLive = 0;
      for (const page of state.plane?.stream?.pages.values() ?? []) page.release?.();
      // Drop GPU handles while the old renderer still owns their listeners.
      // Keep validated CPU pages, ImageBitmaps and the current flight.
      view.resetContext();
      loading.textContent = 'Restoring graphics…';
    },
    {signal},
  );
  canvas.addEventListener(
    'webglcontextrestored',
    () => {
      lost = false;
      resized = true;
      budget.reset();
    },
    {signal},
  );
  function reviewBudget(now) {
    if (level === 0 && budget.mode === 'auto' && budget.fps && now >= nextReview) {
      nextReview = now + 1200;
      if (budget.fps < 24) overload = Math.min(overload + 1, rescue.length - 1);
      headroom = budget.fps > 29.5 && budget.p90 < 35 ? headroom + 1 : 0;
      if (headroom >= 6) {
        overload = Math.max(0, overload - 1);
        headroom = 0;
      }
    }
  }
  function frame(_, now) {
    if (lost) return;
    let dt = budget.tick(now);
    if (dt < 0) return;
    if (state.plane?.stream && lastLive && !state.hold) dt = (now - lastLive) / 1000;
    lastLive = state.plane?.stream ? now : 0;
    if (probe?.step) dt = probe.step;
    const frozen = !lab.running && (document.getElementById('freeze22').checked || document.getElementById('sorties').open);
    if (frozen) dt = 0;
    if (budget.level !== 0 || budget.mode !== 'auto') {
      overload = 0;
      headroom = 0;
    }
    const pixels = lab.running ? 520000 : overload ? rescue[overload] : budget.tier.pixels;
    if (resized || budget.level !== level || pixelLimit !== pixels) {
      pixelLimit = pixels;
      level = budget.level;
      resized = false;
      const scale = Math.min(devicePixelRatio, Math.sqrt(pixels / (innerWidth * innerHeight)));
      renderer.setSize(Math.round(innerWidth * scale), Math.round(innerHeight * scale), false);
    }
    // Three normally resets on every render pass. Count the whole frame
    // for both flight monitors, from the first world pass through the aircraft.
    const measuring = view.living.active ? probe || view.living.timing : state.plane?.monitor;
    if (measuring) {
      renderer.info.autoReset = false;
      renderer.info.reset();
    }
    if(view.living.active){
      lastLive=0;
      const t=view.living.step(probe?.bayStep??dt);
      const utc=view.living.utc;
      const world=view.living.world;
      // Practice keeps its existing authored weather until a replay is active.
      bay.sky = view.sky.replaying ? view.sky : undefined;
      bay.decks = view.sky.replaying ? state.decks : undefined;
      if(world){
        const basis=view.living.liveCamera(t);
        if (!basis) return;
        const sky=skyAt(utc,world.up,world.km);
        view.draw(world,basis,sky,utc,level,true,t,false,false);
      }else view.draw(bay,cameraFrame(bay,innerWidth/innerHeight),skyAt(utc,bay.up,bay.km),utc,level,true,t,false,false);
      if (measuring) view.living.sample(now);
      view.living.afterFrame();
      budget.sample(view.banks);
      reviewBudget(now);
      if (!renderer.getContext().isContextLost()) loading.hidden = true;
      if(probe){
        probe.bay={...view.living.snapshot(),weatherGeneration:view.atlas.clock.generation,now,level,pixels,calls:renderer.info.render.calls,
          triangles:renderer.info.render.triangles,textures:renderer.info.memory.textures};
      }
      return;
    }
    const {sky, utc, clouds, motion} = lab.before(now, dt);
    if (Number.isFinite(probe?.time)) (probe.border ? border : vermeille)(state, probe.time);
    if (Number.isFinite(probe?.home)) homePose(state, probe.home);
    if (probe) {
      state.storageDelay = probe.delay;
      state.pauseUploads = probe.pauseUploads;
      if (probe.pose) {
        probePose(state, probe.pose);
        state.relocate = true;
      }
    }
    if (Number.isFinite(probe?.windSeconds)) {
      state.testPhase = probe.windSeconds;
      delete probe.windSeconds;
    }
    state.cloudPass = null;
    view.survey.update(state, dt);
    view.terrain.sync();
    if (state.evacuate) ui.cancel();
    if (state.plane?.stream || state.plane?.contactEnabled) {
      // The exploration camera guard must not raise the valley chase view
      // independently of the aircraft on short final.
      state.clearance = null;
      state.plane.stream?.commit();
    } else guard(state, view.survey, view.clearance(state), dt);
    const basis = cameraFrame(state, innerWidth / innerHeight);
    const {resident: count, stats} = view.draw(
      state,
      basis,
      sky,
      utc,
      lab.running ? 0 : level,
      clouds,
      dt,
      lab.grid,
      lab.running,
    );
    aircraft.draw(state, sky, dt, view.post.settings);
    Object.assign(state.surveyStats, {
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    });
    state.plane?.monitor?.(now, budget, canvas);
    meter.tick(now, budget);
    if (probe) {
      probe.flight = state.plane;
      probe.weather = {
        valid: view.atlas.clock.validUtcMs, generation: view.atlas.clock.generation,
        source: view.sky.source, rain: view.sky.rain, base: view.sky.base,
        amount: view.sky.amount, snowy: view.sky.weights.snowy, blending: view.sky.restoring,
        drift: view.atlas.uniforms.cellPhase.value.toArray(),
      };
      let blank = null;
      if (probe.read) {
        const gl = renderer.getContext(),
          pixel = new Uint8Array(4);
        blank = true;
        for (const y of [0.23, 0.52, 0.79]) {
          gl.readPixels(
            canvas.width >> 1,
            Math.floor(canvas.height * y),
            1,
            1,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            pixel,
          );
          if (pixel[0] + pixel[1] + pixel[2] > 3) blank = false;
        }
      }
      probe.frame = {
        ...view.survey.stats,
        routeTime: state.routeTime,
        plane: state.plane && {
          auto: state.plane.auto,
          xyz: state.plane.sim.pos.toArray(),
          bank: state.plane.bank,
          cam: state.plane.cabin,
          remaining: state.plane.remaining,
          block: state.plane.block,
          finished: state.plane.arrived,
        },
        cloudHistory: state.cloudHistory,
        cloudPass: state.cloudPass,
        cloudReport: state.cloudReport,
        frames: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        programs: renderer.info.programs.length,
        links: renderer.info.programs.filter((p) => p.diagnostics?.runnable === false).length,
        clearance: state.clearance,
        depthWeather: stats.depthWeather,
        weather: state.homeWeather,
        clock: state.homeTime,
        now,
        km: state.eyeKm,
        local: !!stats.local,
        visible: stats.visible,
        level: stats.level,
        blank,
        utc,
        up: state.up.toArray(),
      };
    }
    if (probe?.capture) {
      probe.image = canvas.toDataURL('image/jpeg', 0.94);
      probe.capture = false;
    }
    lab.after(now, stats, count, canvas);
    record(state, now, canvas, level, stats);
    audio(state.km, motion, stats, state.hold ? null : state.plane?.sim);
    ui.hud(now, basis, count, stats);
    flow(state, basis, now, lab.running);
    lab29(now);
    if (!lab.running && !frozen) budget.sample(stats.local ? view.banks : undefined);
    if(!lab.running&&!frozen)reviewBudget(now);
    if(!lab.running&&!frozen&&!state.hold)view.living.cross(state.plane);
    if (!renderer.getContext().isContextLost()) loading.hidden = true;
  }
  onLeave(() => {
    renderer.setAnimationLoop(null);
    lifetime.abort();
    state.plane?.stream?.dispose();
    view.dispose();
    renderer.dispose();
  });
  startFrameLoop(
    renderer,
    (dt, now) => {
      const autoReset = renderer.info.autoReset;
      try {
        frame(dt, now);
      } catch (e) {
        renderer.setAnimationLoop(null);
        fail(e);
      } finally {
        renderer.info.autoReset = autoReset;
      }
    },
    {
      onHidden: () => {
        lastLive = 0;
        budget.reset();
      },
    },
  );
}
start().catch(fail);
