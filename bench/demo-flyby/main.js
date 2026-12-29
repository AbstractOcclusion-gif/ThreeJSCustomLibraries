import {loadDistrict} from './district.js';
import {loadRelief} from './relief.js';
import {bindFullscreen} from './fullscreen.js';
import {createRotor} from './rotor.js';
import {createHarbourWeather} from './shower-panel.js';
import {harbourView} from './architecture-views.js';
import {loadColours} from './true-colours.js';
import {loadNetworks} from './networks.js';
import {loadGroundDetail} from './ground-detail.js';
import {loadCover} from './cover.js';
import {bindLandscape, landscapeViews} from './landscape-panel.js';
import {loadEzTree} from './ez-tree.js';
import {makeLanding, makeContactShadow} from './landing.js';
import {createFog} from './fog.js';
import {place, DURATION} from './fog-route.js';
import {createLab} from './fog-lab.js';
import {bindFog} from './fog-panel.js';
import {bindWeather} from './weather-panel.js';
import {bindSky} from './sky-panel.js';
import {sunlight} from './light.js';
import {makeWeather, setFront} from './weather.js';
import {bindAudio} from './audio-panel.js';
import {bindWavePanel} from './wave-panel.js';
import {CAPS, flightBudget, flightViewport} from './performance.js';
import {createFlightPost} from './post.js';
import {bindPostPanel} from './post-panel.js';
import {Biplane, STEP} from './physics.mjs';
import {Atmosphere} from './air.mjs';
import {createMap} from './radar.js';
import * as T from 'three';
import {createGlassRain} from './glass-rain.js';
import {makeHoverPilot} from './fleet.js';
import {descent} from './crash/vehicle.js';
import {loadAircraft} from './aircraft.js';
import {loadCumulus} from '../../src/weather/three/cumulus.js';
import {createScenery} from './scenery.js';
import {makePowerStick, soften} from './twin.js';
import {createTouchControls} from '../kit/touch-controls.js';
import {startFrameLoop, onLeave} from '../kit/page-lifecycle.js';
import {createCrash} from './crash/index.js';
import {approach, approaches} from './crash/approaches.js';
import './style.css';
const $ = (id) => document.getElementById(id),
  {clamp, lerp, damp} = T.MathUtils,
  V = T.Vector3;
const chase = {label: 'Chase', orbit: 0, lift: 0.19};
const cockpit = {label: 'Cockpit', orbit: 0, lift: 0};
const tail = {label: 'Tail view', orbit: 0.49, lift: 0.26};
const wing = {label: 'Wing view', orbit: 1.22, lift: 0.19};
const nose = {label: 'Nose', orbit: 0, lift: 0};
const flyBy = {label: 'Fly-by', orbit: 2.62, lift: 0.06};
const rustbornViews = [chase, wing, nose, flyBy];
const cessnaViews = [chase, cockpit, tail, wing, nose, flyBy];
// Camera distances in metres. Back off in narrow viewports to keep the wings in frame.
const tailFrame = {preview: 12.4, flight: 12.4, width: 13};
const cessnaFrame = {preview: 15.9, flight: 22.5, width: 16.5};
const rustbornFrame = {preview: 17.3, flight: 26, width: 18.5};
const exteriorFov = 59,
  cockpitFov = 76;
const splash = $('splash');
let renderer, noticeTimer;
function fail(e) {
  console.error(e);
  renderer?.setAnimationLoop(null);
  splash.hidden = false;
  splash.textContent = 'Flight could not start. ' + (e.message || e);
}
function say(t) {
  clearTimeout(noticeTimer);
  $('msg').textContent = t;
  $('msg').style.opacity = 1;
  noticeTimer = setTimeout(() => ($('msg').style.opacity = 0), 2300);
}
async function start() {
  renderer = new T.WebGLRenderer({antialias: true, powerPreference: 'high-performance'});
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.debug.onShaderError = (gl, p, v, f) => {
    throw Error(gl.getProgramInfoLog(p) + gl.getShaderInfoLog(v) + gl.getShaderInfoLog(f));
  };
  const canvas = renderer.domElement;
  document.body.prepend(canvas);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(exteriorFov, innerWidth / innerHeight, 0.65, 22000);
  const lifetime = new AbortController(),
    {signal} = lifetime;
  onLeave(() => lifetime.abort());
  const [aircraft, colours, volume, networks, detail, oak, cover, relief, district] = await Promise.all([
    loadAircraft(signal, renderer),
    loadColours(
      new URL('./assets/colours.bin', import.meta.url),
      new URL('./assets/harbour.webp', import.meta.url).href,
    ),
    loadCumulus({fieldUrl: new URL('./assets/ranks.gz', import.meta.url), signal}),
    loadNetworks(),
    loadGroundDetail(),
    loadEzTree(),
    loadCover(),
    loadRelief(),
    loadDistrict(),
  ]);
  detail.district = colours.district = district;
  detail.cover = cover;
  detail.relief = relief;
  const budget = flightBudget();
  volume.budget = budget;
  colours.architecture = {enabled: true, budget};
  const foreground = new T.Scene();
  const {rig, prop} = aircraft;
  const cabinCamera = new T.PerspectiveCamera(cockpitFov, 1, 0.04, 45);
  foreground.add(rig);
  const hemi = new T.HemisphereLight(0xfffcf8, 0x8097b8, 1.9),
    sun = new T.DirectionalLight();
  foreground.fog = new T.FogExp2(0xc9d9ed, 0.001);
  sun.target = rig;
  foreground.add(hemi, sun);
  const dayExposure = renderer.toneMappingExposure;
  const warmFill = new T.Color(0xffba8b),
    nightFill = new T.Color(0x99baff),
    warmFog = new T.Color(0xf9aa8a);
  const fill = new T.DirectionalLight(0xffedcd, 1.55);
  fill.target = rig;
  foreground.add(fill);
  const shower = createHarbourWeather(foreground);
  const {view, system, weather, front, flash, shadows} = await makeWeather({
    scene,
    camera,
    renderer,
    volume,
    signal,
    localWeather: shower,
  });
  // Separate the razor-thin struts and near rain from the low-resolution volume.
  const nearWeather = shower.meshes;
  const glassRain = createGlassRain(foreground, nearWeather);
  const wind = view.sky.cloudUniforms.uCloudOffset.value;
  const banks = createFog(view, volume, wind, weather);
  shower.attachSky(volume);
  const scenery = await createScenery(
    scene,
    view,
    volume,
    wind,
    weather,
    banks,
    networks,
    true,
    colours,
    detail,
    oak,
    renderer,
  );
  const rays = sunlight(renderer, view, volume, undefined, scenery.streets);
  shower.connect(scene, scenery, camera, renderer);
  $('colourCheck').onchange = () => {
    colours.architecture.enabled = $('colourCheck').checked;
  };
  $('roadCheck').onchange = () => {
    networks.enabled = $('roadCheck').checked;
  };
  $('wallCheck').onchange = () => {
    networks.walls = $('wallCheck').checked;
  };
  $('oakCheck').onchange = () => {
    oak.enabled = $('oakCheck').checked;
  };
  $('detailCheck').onchange = () => {
    detail.enabled = $('detailCheck').checked;
  };
  shower.bind(() => {
    volume.resetHistory();
    rays.reset();
    glassRain.clear();
    air.last = -1;
  });
  const post = createFlightPost(renderer);
  const fx = bindPostPanel(post);
  const syncWaves = bindWavePanel($('waveControls'), scenery);
  $('seaDetail').ontoggle = syncWaves;
  for (const id of ['glint', 'foam'])
    $(id).oninput = () => {
      scenery.controls[id] = +$(id).value / 100;
      $(id + 'Val').textContent = $(id).value + '%';
    };
  for (const b of $('seaState').children)
    b.onclick = () => {
      scenery.setMode(b.dataset.mode);
      choose('seaState', (x) => x === b);
    };
  const touch = createTouchControls({force: true, onPress() {}, onRelease() {}, deadZone: 0.11});
  // The kit captures an independent pointer for each stick, including
  // drags that move beyond the drawn ring.
  const second = createTouchControls({force: true, onPress() {}, onRelease() {}, deadZone: 0.11});
  const rightRoot = document.querySelector('body > .touch-controls ~ .touch-controls');
  rightRoot.classList.add('rightControls');
  const powerStick = makePowerStick();
  const keys = new Set();
  const sim = new Biplane(),
    pos = sim.pos,
    orientation = sim.q;
  const up = new V(0, 1, 0),
    look = new V(),
    offset = new V(),
    forward = new V(),
    prevForward = new V(0, 0, -1);
  const chaseUp = new V(0, 1, 0),
    skyUp = new V(),
    right = new V(),
    turn = new T.Quaternion(),
    actualUp = new V();
  const warning = $('warning');
  let running = false,
    started = false,
    t = 0,
    yaw = 0,
    speed = 92,
    cam = chase,
    orbit = 0.53,
    lift = 0.21,
    drag = null,
    nextBolt = 3,
    lastFlash = 0,
    exposure = 1;
  let air,
    drawMap,
    accumulator = 0,
    recovering = false,
    down = false,
    stallUntil = 0,
    entryUntil = 0,
    settled = 0,
    gLoad = 1,
    bump = 0,
    screenRoll = 0;
  const controls = {power: 0.65, roll: 0, pitch: 0, yaw: 0, shear: 0};
  const env = {ground: scenery.ground, time: 0, detail: 1, storm: 0, rain: 0, enabled: true};
  const landing = makeLanding(sim, scenery);
  const contactShadow = makeContactShadow(scene, scenery);
  const hoverPilot = makeHoverPilot();
  const canLand = () => !!(aircraft.cessna || aircraft.craft);
  function safeCamera() {
    const p = camera.position;
    const floor = Math.max(scenery.height(p, camera.position), scenery.buildings.surface(p.x, p.z)?.y ?? -Infinity);
    p.y = Math.max(p.y, floor + (aircraft.vehicle?.id === 'drone' ? 0.45 : 2.4));
  }
  let approachHold = null;
  function hoverStart() {
    if (!aircraft.vehicle) return;
    takeOver();
    recovery(false);
    approachHold = null;
    hoverPilot.reset(sim);
    power(50);
    prevForward.set(0, 0, -1).applyQuaternion(sim.q);
    chaseUp.copy(up);
  }
  const rotor = createRotor();
  const parkedHeli = () => landing.grounded && aircraft.vehicle?.id === 'helicopter' && !crash.active;
  $('motor').onclick = () => {
    if (!parkedHeli() || inspecting) return;
    if (!running) run(true);
    if (landing.assist) landing.command();
    power(50);
    rotor.toggle();
  };
  $('landAction').onclick = () => {
    if (crash.active || !canLand()) return;
    if (!running) run(true);
    approachHold = null;
    if (aircraft.vehicle) power(50);
    const cancel = !!landing.assist;
    landing.command();
    if (!aircraft.vehicle && landing.grounded) power(cancel ? 0 : 100);
  };
  $('hover').onclick = () => {
    if (landing.assist) landing.command();
    hoverStart();
    say('Hover · Lift 50%');
  };
  const crash = await createCrash({
    scene,
    camera,
    scenery,
    rig,
    sim,
    renderer,
    volumeEnabled: () => $('fireVolume').checked,
    sound: (hit, soft) => audio.impact(hit, soft),
  });
  let trial = null;
  function refreshMean(extra = 0) {
    const ang = (weather.windHeading * Math.PI) / 180;
    air.mean.set(Math.cos(ang) * (weather.wind + extra), 0, Math.sin(ang) * (weather.wind + extra));
  }
  let tour = null;
  function takeOver() {
    tour = null;
    $('takeOver').hidden = true;
  }
  $('takeOver').onclick = takeOver;
  $('dive').onclick = () => {
    if (aircraft.craft) $('cessna').click();
    teleport('reset');
    close();
    tour = 0;
    place(sim, 0);
    run(true);
    prevForward.set(0, 0, -1).applyQuaternion(sim.q);
    $('takeOver').hidden = false;
    say('Guided pass · 30 seconds');
  };
  function recovery(on) {
    if (on && (crash.active || aircraft.vehicle || landing.grounded)) return;
    if (on) takeOver();
    recovering = on;
    settled = 0;
    $('level').classList.toggle('on', on);
    $('level').textContent = on ? 'Cancel' : 'Recover';
    if (on) {
      power(100);
      if (!running) run(true);
    }
  }
  $('gauge').onchange = () => ($('attitude').hidden = !!aircraft.vehicle || !$('gauge').checked);
  $('level').onclick = () => {
    if (!crash.active) return recovery(!recovering);
    if (trial) return launch(trial);
    route('bay');
    run(true);
  };
  $('mapKey').onclick = () => {
    $('plot').hidden = !$('plot').hidden;
    $('mapKey').classList.toggle('on', !$('plot').hidden);
    close();
  };
  function levelControls(dt) {
    actualUp.set(0, 1, 0).applyQuaternion(sim.q);
    right.set(1, 0, 0).applyQuaternion(sim.q);
    forward.set(0, 0, -1).applyQuaternion(sim.q);
    const bankAngle = Math.atan2(right.y, actualUp.y);
    const pitchAngle = Math.asin(clamp(forward.y, -1, 1));
    const needSpeed = clamp((68 - sim.speed) / 38, 0, 1);
    const target = -0.42 * needSpeed;
    controls.roll = clamp(bankAngle * 1.14 + sim.rate.z * 0.18, -1, 1);
    controls.pitch = clamp(
      (target - pitchAngle) * 1.75 - sim.rate.x * 0.48 + 0.035 * (92 / sim.speed - 1),
      -0.72,
      0.84,
    );
    if (actualUp.y < -0.15) controls.pitch = 0.02;
    if (sim.stall) controls.pitch = -0.1 * Math.sign(sim.alpha);
    if (Math.abs(bankAngle) < 0.055 && Math.abs(pitchAngle) < 0.055 && sim.speed > 72) settled += dt;
    else settled = 0;
    if (settled > 0.42) {
      recovery(false);
      power(65);
      say('Wings level');
    }
  }
  const harbour = scenery.buildings.pads.find((b) => b.site.code === '01');
  let inspecting = false,
    watching = false;
  function watch(on) {
    watching = on;
    $('watch').textContent = on ? 'Pause weather' : 'Watch weather';
    audio.sync();
  }
  $('watch').onclick = () => watch(!watching);
  let drive = null,
    loadingDrive = false;
  const roadOverrides = [];
  function restoreRoadOptions() {
    for (const input of roadOverrides) if (input.checked) input.click();
    roadOverrides.length = 0;
  }
  function evidenceKey() {
    $('evidenceKey').hidden =
      !scenery.surveyOnly.value && inspecting !== 'quay' && inspecting !== 'canal' && !drive;
    $('legend').hidden = !scenery.surveyOnly.value;
    $('flipSurvey').textContent = scenery.surveyOnly.value ? 'N14 interpretation' : 'Survey only';
  }
  $('surveySwitch').onchange = () => {
    scenery.surveyOnly.value = $('surveySwitch').checked;
    evidenceKey();
    volume.resetHistory();
    rays.reset();
  };
  $('flipSurvey').onclick = () => $('surveySwitch').click();
  $('surveyStop').onclick = () => {
    inspect('canal');
    close();
  };
  $('roadDay').onclick = () => {
    $('daylight').click();
    close();
  };
  $('roadNight').onclick = () => {
    clock.select(22);
    close();
  };
  $('roadBlue').onclick = () => {
    $('sunset').click();
    clock.select((system.day.hour + 0.42) % 24);
    close();
  };
  function leaveRoad() {
    if (!drive) return;
    drive.dispose();
    drive = null;
    restoreRoadOptions();
    document.body.classList.remove('driving');
    evidenceKey();
    drag = null;
    keys.clear();
    close();
    rays.reset();
    run(true);
  }
  $('driveStart').onclick = async () => {
    if (loadingDrive || drive) return;
    for (const id of ['footprints', 'roadCheck', 'wallCheck']) {
      const input = $(id);
      if (!input.checked) {
        roadOverrides.push(input);
        input.click();
      }
    }
    if (crash.active || down) teleport('reset');
    if (inspecting) inspect(false);
    const resume = running;
    run(false);
    close();
    keys.clear();
    drag = null;
    loadingDrive = true;
    audio.sync();
    $('driveStart').disabled = true;
    say('Preparing the coast road…');
    try {
      const {prepareCar, startDrive} = await import('./drive.js');
      const car = await prepareCar();
      if (roadOverrides.includes($('footprints'))) await new Promise((resolve) => requestAnimationFrame(resolve));
      if (signal.aborted) {
        car.suv.dispose();
        return;
      }
      if (inspecting) inspect(false);
      if (running) run(false);
      drive = startDrive({
        ...car,
        scene,
        scenery,
        networks,
        camera,
        leave: leaveRoad,
        close,
        say,
        reset() {
          rays.reset();
          volume.resetHistory();
        },
      });
      document.body.classList.add('driving');
      evidenceKey();
      audio.sync();
      say(drive.car.pages?'Collioure → Port-Vendres → Banyuls · Hold Go':'Coast road · Hold Go and follow the bend left');
    } catch (error) {
      restoreRoadOptions();
      console.error(error);
      say('Drive unavailable · ' + error.message);
      run(resume);
    } finally {
      loadingDrive = false;
      audio.sync();
      $('driveStart').disabled = false;
    }
  };
  function inspect(view) {
    if (drive) leaveRoad();
    if (view) run(false);
    inspecting = view;
    evidenceKey();
    scenery.seabed.exposeBed.value = view === 'bottom';
    $('watch').hidden = !view;
    const glowView = view === 'bayGlow' || view === 'portGlow';
    $('compareGlow').hidden = !glowView;
    $('swapLand').hidden = glowView || !landscapeViews[view];
    $('liftBar').hidden = ![
      'lanterns',
      'townLights',
      'seaCliff',
      'rockShelf',
      'alleys',
      'wake',
      'dock',
      'lagoon',
      'bottom',
      'fleet',
      'moorings',
      'soil',
      'furrow',
      'edge',
      'join',
      'vine',
      'slope',
      'terrace',
      'rows',
      'verge',
    ].includes(view);
    if (watching) watch(false);
    if (
      [
        'seaCliff',
        'rockShelf',
        'stars',
        'wake',
        'dock',
        'breakers',
        'headland',
        'lagoon',
        'moorings',
        'fleet',
      ].includes(view)
    )
      watch(true);
    document.body.classList.toggle('inspecting', !!view);
    for (const [id, label] of [
      ['facade', 'Façade'],
      ['roofs', 'Roofs'],
      ['pad', 'Pad'],
      ['bay', 'Bay'],
    ]) {
      const button = $(id + 'View');
      button.textContent = view === id ? 'Back' : label;
      button.setAttribute('aria-pressed', String(view === id));
    }
    volume.resetHistory();
    rays.reset();
  }
  $('saveSupports').onclick = scenery.saveSupports;
  const inspectionHeight = bindLandscape(
    $,
    detail,
    scenery,
    (view) => {
      if (view === 'bayGlow' || view === 'portGlow') {
        inspect(view);
        clock.select(22);
        if ($('cycle').checked) $('cycle').click();
        document.querySelector('[data-w="cloudy 3"]').click();
        $('coverage').value = '84';
        $('coverage').dispatchEvent(new Event('input'));
        close();
        return;
      }
      if (view === 'lanterns' || view === 'townLights') clock.select(22);
      if (view === 'seaCliff' || view === 'rockShelf') $('daylight').click();
      inspect(view);
      close();
    },
    () => {
      volume.resetHistory();
      rays.reset();
    },
  );
  for (const id of ['facade', 'roofs', 'pad', 'bay'])
    $(id + 'View').onclick = () => inspect(inspecting === id ? false : id);
  function cameraFrame(dt, realDt) {
    if (inspecting) return;
    forward.set(0, 0, -1).applyQuaternion(orientation);
    if (Math.hypot(forward.x, forward.z) > 0.03) yaw = Math.atan2(-forward.x, -forward.z);
    // Transport the chase frame through vertical flight, including inverted loops.
    turn.setFromUnitVectors(prevForward, forward);
    chaseUp.applyQuaternion(turn).normalize();
    prevForward.copy(forward);
    actualUp.set(0, 1, 0).applyQuaternion(orientation);
    skyUp.copy(up).addScaledVector(forward, -forward.y);
    if (skyUp.lengthSq() > 0.38 && actualUp.y > 0.35 && Math.abs(sim.rate.x) < 0.38) {
      skyUp.normalize();
      right.crossVectors(chaseUp, skyUp);
      const diff = Math.atan2(right.dot(forward), chaseUp.dot(skyUp));
      chaseUp.applyAxisAngle(forward, diff * (1 - Math.exp(-dt * 2)));
    }
    right.crossVectors(forward, chaseUp).normalize();
    screenRoll = damp(screenRoll, clamp(sim.rate.z * 0.075, -0.18, 0.18), 6, dt);
    if ($('gauge').checked) {
      const wingY = sim.q.x * sim.q.y * 2 + sim.q.z * sim.q.w * 2;
      $('gyro').style.transform = 'rotate(' + Math.atan2(wingY, actualUp.y) + 'rad)';
      $('line').style.transform = 'translateY(' + Math.round(Math.asin(clamp(forward.y, -1, 1)) * 28) + 'px)';
    }
    const shake = sim.buffet * 0.012 + Math.min(air.rough, 2) * 0.005;
    if (dt) bump = shake * (Math.sin(t * 37) + 0.5 * Math.sin(t * 54));
    const fov = cam === cockpit ? cockpitFov : exteriorFov;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    if (cam === cockpit) {
      camera.position.copy(pos).add(offset.set(0, 0.595, -0.895).applyQuaternion(orientation));
      camera.quaternion.copy(orientation);
      // Turning the pilot's head changes the view without rotating the glass.
      if (!drag) {
        orbit = damp(orbit, 0, 7, realDt);
        lift = damp(lift, 0, 7, realDt);
      }
      camera.rotateY(orbit);
      camera.rotateX(lift - 0.125 + bump * 0.75);
      cabinCamera.position.copy(camera.position);
      cabinCamera.quaternion.copy(camera.quaternion);
      if (cabinCamera.aspect !== camera.aspect) {
        cabinCamera.aspect = camera.aspect;
        cabinCamera.updateProjectionMatrix();
      }
      return;
    }
    if (cam === nose) {
      camera.position.copy(pos).add(offset.set(0, 1.6, -5.7).applyQuaternion(orientation));
      safeCamera();
      camera.quaternion.copy(orientation);
      camera.rotateX(bump * 0.75);
      return;
    }
    const framing =
      aircraft.craft?.frame ?? (cam === tail ? tailFrame : aircraft.cessna ? cessnaFrame : rustbornFrame);
    const dist = Math.max(started ? framing.flight : framing.preview, framing.width / camera.aspect);
    offset
      .copy(forward)
      .multiplyScalar(-Math.cos(orbit) * Math.cos(lift))
      .addScaledVector(right, Math.sin(orbit) * Math.cos(lift))
      .addScaledVector(chaseUp, Math.sin(lift));
    camera.position.copy(pos).addScaledVector(offset, dist);
    safeCamera();
    look.copy(pos).addScaledVector(chaseUp, dist * ((started ? 0.061 : 0.045) + bump));
    camera.up.copy(chaseUp);
    camera.lookAt(look);
    camera.rotateZ(screenRoll + bump * 0.34);
  }
  const viewport = flightViewport(renderer, camera, budget, () => {
    volume.resetHistory();
    rays.reset();
  });
  const resize = viewport.request;
  addEventListener('resize', resize, {signal});
  bindFullscreen($('fullscreen'), resize, say, signal);
  function stickLayout() {
    const twin = $('twin').checked,
      vertical = !!aircraft.vehicle;
    powerStick.reset();
    rightRoot.hidden = !twin;
    document.body.classList.toggle('twin', twin);
    $('verticalNote').hidden = !vertical || twin;
    $('stickGuide').hidden = !twin;
    $('stickGuide').textContent = vertical
      ? 'Left moves in any direction. Right turns and changes lift. Release to hold altitude.'
      : 'Left controls pitch and roll. Right steers the rudder and adjusts throttle. Release to keep power.';
    $('leftHint').textContent = vertical ? 'MOVE' : 'PITCH · ROLL';
    $('thrLabel').textContent = (twin ? 'YAW · ' : '') + (vertical ? 'LIFT' : 'THR');
    if (vertical && !crash.active) power(50);
  }
  $('twin').onchange = stickLayout;
  $('feel').oninput = () => {
    $('feelVal').textContent = $('feel').value + '%';
  };
  stickLayout();
  function power(value) {
    $('throttle').value = clamp(value, 0, 100);
    $('pct').textContent = $('throttle').value + '%';
  }
  $('throttle').oninput = (e) => {
    approachHold = null;
    power(+e.target.value);
  };
  function run(on) {
    if (on && inspecting) inspect(false);
    if (down && on) route('bay');
    running = on;
    audio.sync();
    started = true;
    $('play').classList.toggle('pause', on);
    $('play').textContent = running ? 'Ⅱ Pause' : crash.active ? 'Resume' : 'Fly';
    if (on && $('comparison').hidden && !crash.active && cam === chase && lift >= 0) {
      orbit = chase.orbit;
      lift = chase.lift;
    }
    volume.resetHistory();
  }
  function teleport(zone) {
    if (inspecting) inspect(false);
    shower.leave();
    $('comparison').hidden = true;
    trial = null;
    rotor.reset();
    landing.reset(aircraft.craft?.id ?? 'cessna');
    powerStick.reset();
    crash.reset();
    document.body.classList.remove('wreck');
    warning.hidden = true;
    warning.textContent = '';
    $('level').title = 'Roll upright and recover speed';
    takeOver();
    pos.set(
      wind.x,
      zone === 'top' ? 3100 : zone === 'core' ? 1510 : 1460,
      wind.y + (zone === 'core' ? 0 : zone === 'edge' ? 1300 : 3060),
    );
    air.reset();
    rays.reset();
    refreshMean();
    sim.reset(pos, air.mean);
    recovery(false);
    down = false;
    stallUntil = entryUntil = accumulator = bump = screenRoll = 0;
    gLoad = 1;
    chaseUp.copy(up);
    prevForward.set(0, 0, -1);
    yaw = 0;
    cam = chase;
    orbit = zone === 'reset' && !running ? 0.78 : 0;
    lift = zone === 'top' ? 0.49 : started ? 0.21 : 0.27;
    speed = 92;
    power(65);
    volume.resetHistory();
    $('play').textContent = running ? 'Ⅱ Pause' : 'Fly';
    $('opts').hidden = true;
    if (zone === 'reset') started = running;
    hoverStart();
  }
  for (const id of ['reset', 'top', 'core', 'edge']) $(id).onclick = () => teleport(id);
  $('play').onclick = () => {
    run(!running);
    if (running && !crash.active)
      say(
        $('twin').checked
          ? aircraft.vehicle
            ? 'Left moves · Right turns and lifts'
            : 'Left pitches and rolls · Right controls yaw and power'
          : aircraft.vehicle
            ? 'Stick forward to travel · Lift 50% to hold altitude'
            : 'Stick up to pitch · Left or right to roll',
      );
  };
  function switchCam() {
    if (drive) return drive.swap();
    if (crash.active) {
      orbit += Math.PI / 2;
      return;
    }
    const views = aircraft.cessna ? cessnaViews : rustbornViews;
    setCam(views[(views.indexOf(cam) + 1) % views.length]);
  }
  function setCam(next) {
    if (inspecting) inspect(false);
    rays.reset();
    cam = next;
    orbit = cam.orbit;
    lift = cam.lift;
    volume.resetHistory();
    say(cam.label);
  }
  $('camera').onclick = switchCam;
  aircraft.bind(
    () => {
      if (crash.active || down || landing.grounded) route('bay');
      takeOver();
      recovery(false);
      crash.select(aircraft.craft);
      rotor.reset();
      landing.reset(aircraft.craft?.id ?? 'cessna');
      stickLayout();
      if (aircraft.vehicle) {
        hoverStart();
        cam = chase;
        orbit = 0.69;
        lift = 0.27;
      } else if (sim.speed < 15) route('bay');
      trial = null;
      if (!rustbornViews.includes(cam)) {
        cam = chase;
        orbit = 0.36;
        lift = 0.24;
      }
      close();
      rays.reset();
      volume.resetHistory();
      say(aircraft.craft?.name ?? (aircraft.cessna ? 'Cessna' : 'Rustborn'));
    },
    () => {
      $('lens').checked = true;
      document.querySelector('[data-w="rainy"]').click();
      setCam(cockpit);
    },
  );
  function close() {
    fx.endCompare();
    for (const id of ['sky', 'opts']) $(id).hidden = true;
  }
  for (const [id, menu] of [
    ['weather', 'sky'],
    ['options', 'opts'],
  ])
    $(id).onclick = () => {
      const show = $(menu).hidden;
      close();
      $(menu).hidden = !show;
    };
  function choose(group, pick) {
    for (const b of $(group).children) b.classList.toggle('selected', pick(b));
  }
  const routes = {
    basin: [-3010, 365, 1800, -2.56],
    valleys: [-2600, 420, 3560, -0.095],
    overlook: [-325, 320, -625, -2.63],
    dawn: [-640, 185, -540, -2.44],
    bay: [990, 222, -135, 1.9],
    cape: [4960, 158, 910, 1.94],
    ridge: [-5340, 1130, 6140, -0.69],
    town: [305, 83, 480, 1.39],
    woods: [-1380, 141, 424, -0.18],
    surf: [-344, 49, -250, 1.2],
  };
  function route(id, intro = false) {
    const [x, y, z, heading] = routes[id];
    const held = started && !running;
    teleport('reset');
    if (held) started = true;
    close();
    pos.set(x, y, z);
    sim.reset(pos, air.mean);
    sim.q.setFromAxisAngle(up, heading);
    prevForward.set(0, 0, -1).applyQuaternion(sim.q);
    sim.vel.copy(prevForward).multiplyScalar(92).add(air.mean);
    hoverStart();
    orbit = intro ? 0.23 : 0;
    lift =
      id === 'basin'
        ? 0.285
        : id === 'valleys'
          ? 0.44
          : id === 'overlook'
            ? 0.37
            : intro
              ? 0.235
              : id === 'town' || id === 'woods' || id === 'surf'
                ? 0.38
                : 0.265;
    rays.reset();
    volume.resetHistory();
    if (!intro) say($(id).textContent + ' · ' + y + ' m');
  }
  for (const id of Object.keys(routes)) $(id).onclick = () => route(id, id === 'dawn' || id === 'basin');
  function practice(code) {
    if (code) {
      if (!aircraft.vehicle) {
        const id = ['helicopter', 'ufo', 'drone'].find((k) => !$(k).hidden);
        if (!id) return;
        $(id).click();
      }
    } else if (!aircraft.jet && !aircraft.cessna) $('cessna').click();
    teleport('reset');
    close();
    sim.reset(pos, air.mean, 0);
    run(true);
    if (code) {
      const pad = scenery.buildings.pads.find((b) => b.site.code === code);
      pos.set(pad.x, pad.top + landing.height + (aircraft.vehicle.id === 'drone' ? 3 : 8), pad.z);
      sim.q.setFromAxisAngle(up, code === '01' ? 0.14 : -1.88);
      hoverStart();
      $('comparison').hidden = false;
      shower.start();
      $('viewStrip').hidden = code !== '01';
      orbit = code === '01' ? 0.92 : 0.7;
      lift = code === '01' ? 0.215 : 0.54;
      say(pad.site.name + ' · Ease down or tap Land');
    } else {
      power(0);
      landing.startRunway();
      orbit = 0.24;
      lift = 0.21;
      say('Runway 36 · Power up and pitch up at rotation speed');
    }
    prevForward.set(0, 0, -1).applyQuaternion(sim.q);
  }
  $('showerStart').onclick = $('roofStart').onclick = () => practice('01');
  $('roofNext').onclick = () => practice('02');
  $('roofThird').onclick = () => practice('03');
  $('stripStart').onclick = () => practice(null);
  if (['helicopter', 'ufo', 'drone'].every((k) => $(k).hidden)) {
    $('showerStart').hidden = $('roofStart').hidden = $('roofNext').hidden = $('roofThird').hidden = true;
    $('practiceHint').textContent = 'Take off with full throttle and pitch up at rotation speed.';
  }
  function launch(key) {
    if (!canLand()) $('cessna').click();
    teleport('reset');
    close();
    trial = key;
    approach(sim, key, scenery, air.mean);
    prevForward.set(0, 0, -1).applyQuaternion(sim.q);
    if (aircraft.vehicle) {
      const params = descent(key, aircraft.vehicle);
      sim.q.setFromEuler(new T.Euler(params.tilt, 0, params.lean, 'YXZ'));
      sim.pos.y =
        Math.max(0, scenery.ground(pos.x, pos.z)) + (key === 'wheelTest' ? 3.3 : Math.abs(params.drop) * 1.12 + 3);
      hoverStart();
      approachHold = params;
      sim.vel.set(0, params.drop, -params.forward * aircraft.vehicle.speed);
    } else {
      if (key === 'wheelTest') {
        sim.pos.y = scenery.clearance(pos.x, pos.z) + landing.height + 0.47;
        sim.vel.set(0, -1.15, aircraft.jet ? -56 : -39);
        sim.q.setFromEuler(new T.Euler(0.054, 0, 0, 'YXZ'));
        power(0);
      } else power(18);
    }
    run(true);
    orbit = key === 'wingStrike' ? -0.5 : 0.39;
    lift = 0.26;
    $('msg').style.opacity = 0;
  }
  for (const key of Object.keys(approaches)) $(key).onclick = () => launch(key);
  $('beamRun').onclick = () => lowPass(335);
  $('skim').onclick = () => lowPass(32);
  $('coast').onclick = () => lowPass(180);
  function lowPass(height) {
    const held = started && !running;
    teleport('reset');
    if (held) started = true;
    close();
    cam = chase;
    const dir = system.day.isNight ? system.day.moonDir : system.day.sunDir;
    const dusk = volume.uniforms.dusk.value > 0.5;
    const heading = Math.atan2(-dir.x, -dir.z) + (dusk ? 0.32 : 0.21);
    pos.set(8200, height, dusk ? -2480 : 80);
    sim.reset(pos, air.mean);
    sim.q.setFromAxisAngle(up, heading);
    sim.vel.set(0, 0, -92).applyQuaternion(sim.q).add(air.mean);
    prevForward.set(0, 0, -1).applyQuaternion(sim.q);
    orbit = 0;
    hoverStart();
    lift = height === 335 ? -0.065 : 0.24;

    rays.reset();
    volume.resetHistory();
    say('Low pass · ' + height + ' m');
  }
  $('strikes').onchange = () => view.configure({sky: {lightningStrength: $('strikes').checked ? 1.55 : 0}});

  function quality(mode) {
    volume.budget.setMode(mode);
    choose('quality', (b) => b.textContent.toLowerCase() === mode);
    resize();
  }
  for (const b of $('quality').children) b.onclick = () => quality(b.textContent.toLowerCase());
  $('fps').onclick = () => {
    budget.limit(CAPS[(CAPS.indexOf(budget.limited) + 1) % CAPS.length]);
    $('fpsCap').textContent = budget.limited ? 'CAP ' + budget.limited : 'NO CAP';
  };
  quality('auto');
  // Only the pointer that started an orbit can move, finish or cancel it.
  canvas.onpointerdown = (e) => {
    if (drag) return;
    if (!$('sky').hidden || !$('opts').hidden) {
      close();
      return;
    }
    drive?.beginLook();
    canvas.setPointerCapture(e.pointerId);
    drag = {id: e.pointerId, x: e.clientX, y: e.clientY, a: orbit, b: lift, moved: false};
  };
  canvas.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) < 5 && !drag.moved) return;
    if (drive) {
      drive.orbit((-dx * 5) / innerWidth, (dy * 3) / innerHeight);
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.moved = true;
      return;
    }
    if (inspecting) inspect(false);
    drag.moved = true;
    if (cam === cockpit) {
      orbit = clamp(drag.a + (dx * 2.4) / innerWidth, -0.78, 0.78);
      lift = clamp(drag.b + (dy * 1.25) / innerHeight, -0.36, 0.26);
      return;
    }
    if (cam === nose) {
      cam = chase;
      volume.resetHistory();
    }
    orbit = drag.a - (dx * 5) / innerWidth;
    lift = clamp(drag.b + (dy * 3) / innerHeight, -1.15, 1.28);
  };
  canvas.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return;
    drive?.endLook();
    if (!drag.moved) document.body.classList.toggle('hidden');
    drag = null;
  };
  canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
    if (drag?.id === e.pointerId) {
      drive?.endLook();
      drag = null;
    }
  };
  addEventListener('keydown', (e) => {
    if (drive || loadingDrive) return;
    if (lab.active) {
      if (e.code === 'Escape') lab.stop();
      return;
    }
    if (e.repeat || (e.target.matches?.('input, select') && e.code !== 'Escape')) return;
    keys.add(e.code);
    if (e.code === 'Space') {
      e.preventDefault();
      run(!running);
    }
    if (e.code === 'KeyC') switchCam();
    if (e.code === 'KeyL') recovery(!recovering);
    if (e.code === 'KeyB') shower.toggle();
    if (e.code === 'KeyM') $('mapKey').click();
    if (e.code === 'KeyR') teleport('reset');
    if (e.code === 'Escape') {
      close();
      document.body.classList.remove('hidden');
    }
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener(
    'blur',
    () => {
      keys.clear();
      drag = null;
    },
    {signal},
  );
  let mist = 0,
    lastHUD = -Infinity;
  const k = (a, b) => Number(keys.has(a) || keys.has(b));
  const lab = createLab(banks, {renderer, budget, volume, resize, reset: () => rays.reset()});
  function frame(dt, now) {
    viewport.begin(innerWidth, innerHeight, devicePixelRatio);
    if (lab.active) dt = 0;
    const hud = now - lastHUD >= 96 || dt === 0;
    if (hud) lastHUD = now;
    const tick = running && !drive ? dt : 0,
      weatherStep = drive || watching ? dt : tick,
      animation = (started || inspecting) && !clock.previewing() ? weatherStep : dt;
    t += animation;

    nightSky.before(animation);
    system.update(animation);
    scenery.traffic.advance(animation);
    if (inspecting === 'canal') {
      camera.up.copy(up);
      camera.position.set(-45, 12, 499);
      camera.lookAt(-48, 9, 469);
    } else if (inspecting === 'stars') nightSky.look(camera);
    else if (inspecting === 'wake') {
      camera.up.set(0, 1, 0);
      scenery.traffic.follow(camera, inspectionHeight());
    } else if (landscapeViews[inspecting]) {
      const [x, z, , tx, tz, aim] = landscapeViews[inspecting];
      camera.up.set(0, 1, 0);
      camera.position.set(x, Math.max(0, scenery.referenceGround(x, z)) + inspectionHeight(), z);
      camera.lookAt(tx, Math.max(0, scenery.referenceGround(tx, tz)) + aim, tz);
    } else if (inspecting) harbourView(camera, harbour, inspecting);
    if (drive) drive.update(dt, hud, system.day, Math.min(1, weather.weightsByName.rainy + weather.weightsByName.stormy));
    const active = drive?.avatar ?? sim,
      focus = active.pos;
    shower.update(weatherStep, inspecting ? camera.position : focus, weather, hud);
    const w = weather.weightsByName,
      storm = w.stormy,
      rain = w.rainy,
      fog = w.foggy;
    skyControls(w);
    nightSky.sync();
    const bankActive = banks.prepare(w, system.day);
    if (hud && !$('sky').hidden && !$('fogPanel').hidden && !lab.active) updateClimatePanel();
    setFront(front.value, w, bankActive);
    refreshMean($('gusts').checked ? shower.local.gust : 0);
    Object.assign(env, {
      time: volume.uniforms.elapsed.value,
      detail: 0.29 * weather.cloudProfile[3] * 3.1,
      storm,
      rain: Math.max(rain, shower.local.showerRain),
      gust: shower.local.gust,
      enabled: $('gusts').checked,
    });
    if (drive) {
      air.update(active, animation, env);
      rig.visible = false;
      contactShadow.update(sim, 'cessna', 0, true);
      drawMap(now, active, drive.car.heading + Math.PI);
    } else {
      if (keys.has('Equal') || keys.has('Minus')) {
        approachHold = null;
        power(+$('throttle').value + (keys.has('Equal') ? 1 : -1));
      }
      const twin = $('twin').checked;
      let rudder = k('KeyQ') - k('KeyE');
      if (twin && !crash.active && !lab.active) {
        const value = +$('throttle').value;
        const command = powerStick.read(second.move, !!aircraft.vehicle, value, dt);
        rudder = clamp(rudder + command.yaw, -1, 1);
        if (command.power !== value) {
          approachHold = null;
          power(command.power);
        }
      }
      const throttle = +$('throttle').value * 0.01;
      const bank = clamp(-touch.move.x + k('ArrowRight', 'KeyD') - k('ArrowLeft', 'KeyA'), -1, 1);
      const climb =
        clamp(touch.move.y + k('ArrowUp', 'KeyW') - k('ArrowDown', 'KeyS'), -1, 1) * ($('invert').checked ? -1 : 1);
      if (recovering && (Math.abs(bank) > 0.18 || Math.abs(climb) > 0.18)) recovery(false);
      // Hover craft read the stick as a speed, so only the aeroplanes are softened.
      const feel = aircraft.vehicle ? 1 : +$('feel').value * 0.01;
      const stickRoll = soften(bank, feel),
        stickPitch = soften(climb, feel);
      Object.assign(controls, {
        roll: stickRoll,
        pitch: stickPitch,
        power: throttle,
        yaw: rudder,
        strafe: twin && !!aircraft.vehicle,
      });
      if (approachHold && Math.abs(bank) + Math.abs(climb) + Math.abs(controls.yaw) > 0.13) approachHold = null;
      if (tour !== null && (Math.abs(bank) + Math.abs(climb) > 0.13 || controls.yaw)) takeOver();
      if (tour !== null) {
        tour = Math.min(DURATION, tour + tick);
        place(sim, tour);
        air.update(sim, animation, env);
        if (tour === DURATION) takeOver();
      } else accumulator += tick * (crash.slow && $('slowImpact').checked ? 0.34 : 1);
      let debrisTime = 0;
      const before = air.entry;
      if (!tick && tour === null) air.update(sim, animation, env);
      while (accumulator + 1e-10 >= STEP) {
        if (crash.active) {
          crash.step(STEP);
          accumulator -= STEP;
          debrisTime += STEP;
          continue;
        }
        air.update(sim, STEP, env);
        env.time += STEP;
        controls.shear = air.shear;
        controls.pitch = stickPitch;
        controls.roll = stickRoll;
        controls.power = throttle;
        if (recovering) levelControls(STEP);

        controls.jet = aircraft.jet;
        if (canLand()) landing.prepare(controls);
        if (parkedHeli()) rotor.step(STEP, controls);
        const wasGrounded = landing.grounded;
        if (!landing.advance(STEP, controls)) {
          if (aircraft.vehicle) hoverPilot.advance(sim, STEP, controls, air, aircraft.vehicle, approachHold);
          else sim.advance(STEP, controls, air.vel);
        }
        accumulator -= STEP;
        gLoad = damp(gLoad, sim.g, 10, STEP);
        if (sim.stall) stallUntil = sim.time + 0.85;
        if (canLand()) {
          if (crash.check(landing)) {
            recovery(false);
            power(0);
            cam = chase;
            orbit = trial === 'wingStrike' ? -0.54 : 0.62;
            lift = 0.35;
            drag = null;
            document.body.classList.add('wreck');
            $('level').textContent = 'Retry';
            $('level').title = trial ? 'Repeat this approach' : 'Restart above Collioure';
            camera.fov = exteriorFov;
            camera.updateProjectionMatrix();
            rays.reset();
            volume.resetHistory();
            accumulator = 0;
            break;
          }
          if (!wasGrounded && landing.grounded) {
            approachHold = null;
            stallUntil = 0;
            recovery(false);
            if (aircraft.vehicle) {
              hoverPilot.reset(sim);
              power(50);
            }
            say('Touchdown');
          }
          continue;
        }
        const contact = 3.1 + scenery.height(pos, camera.position);
        if (pos.y < contact) {
          down = true;
          pos.y = contact;
          run(false);
          recovery(false);
          accumulator = 0;
          $('play').textContent = 'Retry';
          break;
        }
      }
      if (air.entry > before) entryUntil = sim.time + 1.6;
      speed = sim.speed;
      const agl = landing.gap();
      contactShadow.update(sim, aircraft.craft?.id ?? 'cessna', agl, crash.active || !canLand());
      if (aircraft.jet) {
        const gear = aircraft.craft.gear;
        gear.scale.y = 1 - T.MathUtils.smoothstep(agl, 30, 68);
        gear.visible = gear.scale.y > 0.02;
      }
      if (hud) {
        const action = canLand() && !crash.active ? landing.action : null;
        $('motor').hidden = !parkedHeli();
        const engineAction = rotor.powered ? 'Stop engine' : 'Start engine';
        if ($('motor').textContent !== engineAction) $('motor').textContent = engineAction;
        $('landAction').hidden = !action;
        if (action && $('landAction').textContent !== action) $('landAction').textContent = action;
        document.body.classList.toggle('parked', landing.grounded && !crash.active);
      }
      rig.position.copy(pos);
      rig.quaternion.copy(orientation);
      rig.visible = !crash.active && cam !== nose && (!inspecting || inspecting === 'pad');
      if (crash.active) {
        crash.draw(debrisTime, orbit, lift);
      } else {
        aircraft.update(
          animation * rotor.speed,
          sim,
          controls,
          !started,
          volume.uniforms.flightLight.value.w,
          cam === cockpit,
        );
        cameraFrame(animation, dt);
      }
      if (hud) {
        $('load').textContent = gLoad.toFixed(1) + ' G';
        $('aoa').textContent = Math.round(sim.alpha * 57.296) + '° AoA';
        $('climb').textContent = (sim.vel.y > 0 ? '+' : '') + Math.round(sim.vel.y) + ' m/s';
      }
      const stall = sim.time < stallUntil;
      const terrainAhead =
        running &&
        pos.y < 1400 &&
        scenery.ground(pos.x + sim.vel.x * 3, pos.z + sim.vel.z * 3) > Math.max(1, pos.y + sim.vel.y * 3 - 24);
      const guidance = parkedHeli() && rotor.status ? rotor.status : canLand() ? landing.status : '';
      const alert = crash.active
        ? crash.report
        : guidance
          ? guidance
          : down
            ? (scenery.ground(pos.x, pos.z) > 0 ? 'Terrain' : 'Water') + ' contact · Tap Retry'
            : stall
              ? 'STALL · Release pitch + add power'
              : terrainAhead
                ? 'Terrain ahead · Climb'
                : recovering
                  ? 'Recovering'
                  : sim.buffet > 0.64
                    ? 'High angle of attack'
                    : sim.time < entryUntil
                      ? 'Cloud entry' + (env.enabled ? ' · Gusts' : '')
                      : air.mass > 0.55
                        ? 'In cloud'
                        : '';
      if (warning.textContent !== alert) {
        warning.hidden = !alert;
        warning.textContent = alert;
        warning.classList.toggle('stall', !crash.active && !guidance && (stall || down || terrainAhead));
      }
      if (!$('opts').hidden && hud)
        $('met').textContent =
          'Map coverage ' +
          Math.round(air.region(pos.x, pos.z)[0] * 100) +
          '% · Cloud density ' +
          Math.round(air.mass * 100) +
          '% · Vertical air ' +
          air.force.toFixed(1) +
          ' m/s';
      drawMap(now, sim, yaw);
    }
    if (storm > 0.66 && (nextBolt -= animation) <= 0 && $('strikes').checked) {
      const x = (Math.random() > 0.5 ? 1 : -1) * (110 + Math.random() * 200);
      const hit = new V(x, 0, -410 - Math.random() * 340).applyAxisAngle(up, yaw).add(focus);
      hit.y = Math.max(0, focus.y - 800);
      view.strikeLightning(hit);
      nextBolt = 5 + Math.random() * 5;
    }
    const localFlash = shower.lightning(weatherStep, camera.position, audio);
    view.update(animation);
    nightSky.show();
    shower.precipitate(animation, camera.position, system.day);
    for (const mesh of nearWeather)
      if (mesh.visible) {
        const u = mesh.material.uniforms;
        if (inspecting) continue;
        u.uVelocity.value.sub(active.vel);
        u.uOffset.value.addScaledVector(active.vel, -animation);
      }
    glassRain.update(
      animation,
      camera,
      rig,
      !drive && cam === cockpit,
      shower.local.rain,
      $('lens').checked && !inspecting && (!drive || !!drive.screen),
      system.day.daylight,
      drive?.screen,
    );
    scenery.update(camera, animation, !running && !watching && !drive);
    shower.impacts(camera.position, system.day.daylight, budget.level);
    if (hud && !$('sky').hidden && !$('water').hidden) {
      choose('seaState', (b) => b.dataset.mode === scenery.mode);
      const mode = scenery.mode === 'manual' ? 'Manual' : scenery.mode === 'auto' ? 'Auto' : 'Fixed';
      $('seaLive').textContent =
        mode + ' · Wind ' + weather.wind.toFixed(1) + ' m/s · Hs ' + scenery.heights.combined.toFixed(2) + ' m';
      if ($('seaDetail').open) {
        syncWaves();
        $('waveMode').textContent =
          scenery.mode === 'manual'
            ? 'Manual heights · Tap a sea state to reset.'
            : 'Hs combines wind waves and swell.';
      }
    }
    const weights = volume.uniforms.flightLight.value,
      sunlight = weights.w,
      dusk = volume.uniforms.dusk.value;
    const lit = air.sunAt(focus, shadows, system.day.lightDir, weights);
    // Allow the eye to adjust into twilight without chasing storm flashes.
    const darkAdaptation = 1 - T.MathUtils.smoothstep(system.day.sunDir.y, -0.19, 0.03);
    renderer.toneMappingExposure = dayExposure * (1 + 0.43 * darkAdaptation);
    exposure = damp(exposure, lit, 5, animation || 0.09);
    flash.value = view.lightningFlash;
    if (flash.value > 0 && !lastFlash) audio.thunder();
    lastFlash = flash.value;
    fill.position.copy(pos).add(offset.set(8, 12, 10).applyAxisAngle(up, yaw));
    fill.intensity = (1.2 + 1.35 * exposure) * (0.35 + 0.65 * sunlight) + flash.value * 4;
    fill.color
      .set(storm > 0.4 ? 0xbad9ff : 0xfff0cf)
      .lerp(warmFill, dusk)
      .lerp(nightFill, 1 - sunlight);
    if (loadingDrive) audio.frame(false, true);
    else if (drive) audio.frame(false, false, 'suv', 1, active);
    else audio.frame(cam === nose || cam === cockpit, crash.active || watching, aircraft.craft?.id, rotor.speed);
    if (hud && !$('opts').hidden) audio.refresh();
    const inside = air.mass;
    mist = damp(mist, inside, 5, animation || 0.09);
    banks.update(scenery, air, camera.position, storm, rain, flash.value);
    const haze = foreground.fog;
    haze.density =
      0.0008 +
      mist * (0.031 + 0.004 * Math.sin(5.2 * t) + 0.002 * Math.sin(10.3 * t)) +
      (bankActive ? banks.near : fog * 0.009) +
      storm * 0.002;
    haze.color
      .set(0xc2d6e8)
      .lerp(warmFog, dusk)
      .lerp(volume.horizon.value, 1 - sunlight)
      .multiplyScalar(1 - 0.78 * storm - 0.41 * rain + flash.value * 0.2);
    sun.position.copy(pos).addScaledVector(system.day.lightDir, 100);
    sun.color.copy(view.sun.color);
    const solarBeam = T.MathUtils.smoothstep(system.day.sunDir.y, 0.05, 0.13);
    const moonBeam =
      T.MathUtils.smoothstep(system.day.moonDir.y, 0.05, 0.35) * (1 - Math.abs(2 * system.day.moonPhase - 1));
    const direct = system.day.moonLit ? moonBeam * (1 - sunlight) : solarBeam;
    sun.intensity = view.sun.intensity * (0.2 + 0.8 * exposure) * direct;
    hemi.intensity = (2.15 - 0.8 * storm - 0.36 * rain - 0.5 * mist) * (0.32 + 0.68 * sunlight);
    const shade = shower.local.shade;
    sun.intensity *= 1 - 0.93 * shade;
    hemi.intensity *= 1 - 0.43 * shade;
    fill.intensity *= 1 - 0.61 * shade;
    fill.intensity += localFlash * 2.35;
    hemi.intensity += localFlash * 0.8;
    const visibleSun = solarBeam * (1 - 0.94 * shade);
    lab.begin();
    const image = rays.draw(
      scene,
      camera,
      budget.tier,
      $('rays').value * 0.01 * visibleSun,
      air.mass,
      $('beams').checked,
    );
    if (image)
      post.draw(
        image,
        camera,
        system.day.sunDir,
        air.mass,
        volume.budget.tier.share,
        visibleSun,
        darkAdaptation,
        !lab.active &&
          (banks.active === 'C' || banks.active === 'D' || banks.active === 'E') &&
          $('softEdges').checked,
      );
    if (rig.visible || glassRain.visible || nearWeather.some((x) => x.visible)) {
      shower.occlude(image?.depth);
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(foreground, !drive && cam === cockpit ? cabinCamera : camera);
      renderer.autoClear = true;
    }
    if (volume.size.x) splash.hidden = true;
    const locked = lab.locked;
    const measuring = lab.active;
    lab.end(now);
    if ((!measuring || lab.active) && budget.sample(banks, locked)) resize();
    if (hud) {
      const reading = budget.fps > 0 ? Math.round(budget.fps) + ' FPS' : '… FPS';
      if ($('fpsNow').textContent !== reading) $('fpsNow').textContent = reading;
      if (!$('opts').hidden) {
        $('timing').textContent =
          'Frame time P90 · ' +
          (budget.p90 ? Math.round(budget.p90) + ' ms' : 'warming up') +
          '  ·  Level ' +
          (budget.level + 1) +
          '/7';
        $('res').textContent =
          'Clouds ' +
          volume.size.x +
          ' × ' +
          volume.size.y +
          '  ·  Wind ' +
          Math.round(weather.wind * 3.6) +
          ' km/h';
      }
      $('alt').textContent = Math.round(pos.y);
      $('speed').textContent = Math.round(speed * 3.6);
    }
  }
  await view.ready;
  const weatherImage = view.sky.cloudUniforms.tCloudWeather.value.image;
  const map = document.createElement('canvas');
  map.width = weatherImage.width;
  map.height = weatherImage.height;
  const ctx = map.getContext('2d', {willReadFrequently: true});
  ctx.drawImage(weatherImage, 0, 0);
  air = new Atmosphere(
    volume.uniforms.tower.value.image.data,
    volume.uniforms.eddy.value.image.data,
    ctx.getImageData(0, 0, map.width, map.height).data,
    map.width,
    wind,
    view.sky.cloudUniforms.uCloudMapScale.value,
  );
  air.shower = shower.field.cell;
  const audio = bindAudio(
    {camera, prop, sim, air, weather: shower.local, scenery, view},
    () => !!drive || loadingDrive || running || watching,
  );
  document.onvisibilitychange = () => {
    lab.stop();
    budget.reset();
    audio.sync();
  };
  const {skyControls, clock} = bindWeather({
    system,
    weather,
    volume,
    view,
    air,
    rays,
    close,
    choose,
    isRunning: () => running,
    followWind: () => scenery.setMode('auto'),
    onFront: () => {
      nextBolt = 2.7;
    },
  });
  const nightSky = await bindSky({
    scene,
    view,
    day: system.day,
    clock,
    volume,
    rays,
    inspect,
    close,
    moonBeam: scenery.moonBeam,
  });
  drawMap = createMap($('scope'), air, scenery.ground, shower.field.cell);
  banks.path = 'E';
  const updateClimatePanel = bindFog(banks, {volume, choose});
  $('watchDawn').onclick = () => {
    if (running) run(false);
    close();
    clock.watchDawn();
    say('Dawn · 05:00 to 09:00');
  };
  $('sunrise').click();
  document.querySelector('[data-w="cloudy 1"]').click();
  route('basin', true);
  onLeave(() => {
    renderer.setAnimationLoop(null);
    drive?.dispose();
    touch.dispose();
    second.dispose();
    document.onvisibilitychange = null;
    audio.dispose();
    glassRain.dispose();
    shower.dispose();
    contactShadow.dispose();
    crash.dispose();
    aircraft.dispose();
    lab.stop();
    banks.dispose();
    rays.dispose();
    nightSky.dispose();
    scenery.dispose();
    fx.dispose();
    post.dispose();
    view.dispose();
    volume.dispose();
    renderer.dispose();
  });
  startFrameLoop(
    renderer,
    (dt, now) => {
      try {
        const elapsed = budget.tick(now);
        if (elapsed >= 0) frame(elapsed, now);
      } catch (e) {
        fail(e);
      }
    },
    {maxDt: 0.09},
  );
}
start().catch(fail);
