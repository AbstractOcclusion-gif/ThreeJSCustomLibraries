import {RELEASE} from '../release.js';
import {createChase, updateChase} from '../aviation/chase.js';
import {worldContact, recover} from './contact.js';
import {coastPanel} from '../coast/panel.js';
import {localPractice} from './practice.js';
import {choices} from './choices.js';
import {samplingWindow} from './timing.js';
import {download} from '../france/storage.js';
import {inside, outside, copy, localPose, takeControl, resumeJourney} from './transfer.js';
import * as T from 'three';
import {loadAircraft} from '../../demo-flyby/aircraft.js';
import {createCrash} from '../../demo-flyby/crash/index.js';
import {Biplane} from '../../demo-flyby/physics.mjs';
import {makeContactShadow} from '../../demo-flyby/landing.js';
import {bindAudio} from '../../demo-flyby/audio-panel.js';
import {createMap} from '../../demo-flyby/radar.js';
import {harbourView} from '../../demo-flyby/architecture-views.js';
import {createGlassRain} from '../../demo-flyby/glass-rain.js';
import {residentRoof, geographicCamera} from '../france/roofs.js';
import {FlightAir} from '../aviation/turbulence.js';
import {deckInput} from './input.js';
import {pilot} from './pilot.js';
import './hud.css';
const $ = (id) => document.getElementById(id);
const names = {cessna: 'Cessna', jet: 'F-14', helicopter: 'Helicopter', drone: 'S9 drone', ufo: 'UFO'};
const worldCraft = (f) => (f.helicopter ? 'helicopter' : f.jet ? 'jet' : 'cessna');
const vertical = (id) => ['helicopter', 'drone', 'ufo'].includes(id);
export async function livingFlight({
  renderer,
  scene,
  foreground,
  signal,
  camera,
  scenery: shore,
  shower,
  colours,
  budget,
  volume,
  rays,
  air,
  view,
  weather,
  system,
  survey,
  shelf,
}) {
  let active = false,
    paused = false,
    watch = false,
    look = '',
    code = '',
    id = '',
    left,
    utc = 0,
    host,
    settings;
  let live = null,
    world = null,
    crossing = null,
    skip = null;
  let incident;
  const chase = createChase();
  function cross(f) {
    if (!f || active) return;
    if (!f.contact && (!f.jet || aircraft.available.includes('jet')))
      f.contact = worldContact(
        () => survey.field?.core,
        () => $('homeTown').checked,
      );
    if (f.contact?.pending) {
      incident = f.contact.pending;
      f.contact.pending = null;
      enter(null, 'world', worldCraft(f));
      recover(f);
      return;
    }
    if (!$('shoreTransfer').checked) return;
    if (
      active ||
      $('sorties').open ||
      !f?.stream ||
      f.auto ||
      !f.started ||
      f.orbit ||
      f.monitor ||
      f.block ||
      (f.jet && !aircraft.available.includes('jet'))
    )
      return;
    const pos = localPose(f);
    if (outside(pos)) skip = null;
    if (f === skip || !inside(pos)) return;
    enter(f);
  }
  const stage = new T.Group();
  scene.add(stage);
  const scenery = {
    get buildings() {
      return (live || shore).buildings;
    },
    ground: (...args) => (live || shore).ground(...args),
    clearance: (...args) => (live || shore).clearance(...args),
    height: (...args) => (live || shore).height(...args),
  };
  const aircraft = await loadAircraft(signal, renderer, {
    jet: new URL('../aviation/tomcat.glb', import.meta.url).href,
  });
  const {rig, prop} = aircraft,
    sim = new Biplane(),
    shadow = makeContactShadow(stage, scenery);
  rig.visible = false;
  stage.add(rig);
  const fill = new T.HemisphereLight(0xfffaf3, 0x8292ae, 1.15);
  stage.add(fill);
  fill.visible = false;
  const glass = createGlassRain(foreground, shower.meshes);
  const radar = createMap($('bayRadar'), air, scenery.ground, shower.field.cell);
  shower.connect(scene, shore, camera, renderer);
  air.shower = shower.field.cell;
  function refresh() {
    volume.resetHistory();
    rays.reset();
    glass.clear();
    air.last = -1;
  }
  shower.bind(refresh);
  const input = deckInput(renderer.domElement, signal, () => active, shower);
  const audio = bindAudio(
    {
      camera,
      prop,
      sim,
      air,
      weather: shower.local,
      scenery: shore,
      view,
      toggle: 'baySound',
      soundtrack: false,
    },
    () => active && !paused,
  );
  const crash = await createCrash({
    scene: stage,
    camera,
    scenery,
    rig,
    sim,
    renderer,
    volumeEnabled: () => $('fireVolume').checked,
    sound: (hit, soft) => audio.impact(hit, soft),
  });
  const flight = pilot(sim, air, scenery, aircraft, crash);
  const {landing, rotor} = flight;
  const pad = scenery.buildings.pads.find((p) => p.site.code === '01');
  const angle = new T.Euler(0, 0, 0, 'YXZ'),
    offset = new T.Vector3(),
    target = new T.Vector3();
  const full = $('full'),
    home = full.parentElement,
    next = full.nextElementSibling;
  const control = input.view;
  const coast = coastPanel({
    signal,
    shelf,
    control,
    ground: shore.ground,
    refresh,
    fly: flyCoast,
  });
  function flyCoast(x, z, y) {
    if (!firstLift) {
      launch('bay', 'cessna');
      return;
    }
    launch('bay', firstLift);
    coastStart = [x, y, z];
    sim.pos.set(x, y, z);
    sim.q.identity();
    flight.hover();
    control.orbit = 0;
    control.lift = 0.4;
    refresh();
  }
  const lift = () => !!aircraft.vehicle;
  const firstLift = ['helicopter', 'ufo', 'drone'].find((k) => aircraft.available.includes(k));
  let record, result;
  function cancelTest() {
    record = null;
    $('bayTest').textContent = '64 s FPS test';
  }
  $('bayTest').onclick = () => {
    if (record) {
      cancelTest();
      return;
    }
    result = null;
    $('baySave').hidden = $('bayResult').hidden = true;
    $('hangar').hidden = true;
    pause(false);
    record = samplingWindow();
    $('bayTest').textContent = 'Cancel test';
  };
  $('baySave').onclick = () =>
    download(
      new Blob([JSON.stringify(result, null, 2)], {type: 'application/json'}),
      `${RELEASE}-flight-timing.json`,
    );
  function sample(now) {
    if (!record) return;
    const canvas = renderer.domElement;
    const tier = [budget.mode, budget.level, canvas.width, canvas.height].join('/');
    const phase = crash.active
      ? 'Impact'
      : live
        ? 'Mapped flight'
        : $('passStage').textContent.split(' ').shift();
    result = record(now, phase, tier, renderer.info.render);
    if (!result) return;
    cancelTest();
    result.craft = id;
    result.scene = code;
    result.mode =
      $('after').getAttribute('aria-pressed') === 'true'
        ? 'W05'
        : $('showerCheck').checked
          ? 'W01'
          : 'Ambient';
    $('bayResult').textContent =
      result.fps.toFixed(1) +
      ' FPS · P95 ' +
      result.p95.toFixed(1) +
      ' ms · ' +
      result.over50 +
      ' frames above 50 ms';
    $('baySave').hidden = $('bayResult').hidden = false;
    $('hangar').hidden = false;
    pause(true);
  }
  function pause(on) {
    if (on) cancelTest();
    paused = on;
    $('bayPause').textContent = on ? 'Resume' : 'Pause';
    audio.sync();
    input.reset();
  }
  function useSite(site) {
    live = site;
    world = null;
    (site ? (site.group ?? site.page.view.group) : scene).add(stage);
    $('comparison').hidden = $('inspections').hidden = $('weatherTrack').hidden = !!live;
    $('bayMap').hidden = !!live || !$('showRadar').checked;
    if (!live) return;
    const plane = {...host.plane, sim, air: new FlightAir(), frame: site.basis, orbit: 0, jet: false};
    world = {
      ...host,
      plane,
      roofTarget: site.buildings.pads[0],
      storm: false,
      up: host.up.clone(),
      east: host.east.clone(),
      north: host.north.clone(),
    };
    world.surveyStats = {...host.surveyStats};
  }
  let coastStart;
  function launch(key, craft = id) {
    chase.amount = chase.blur = 0;
    coastStart = null;
    cancelTest();
    coast.close();
    if (key !== 'transit' && crossing) {
      skip = crossing;
      crossing = null;
    }
    if (key === 'transit' && !crossing) key = 'bay';
    if (key === 'world') useSite(incident.site);
    else if (key === 'here') {
      const site = localPractice(host.plane, survey.field?.core, $('homeTown').checked);
      if (!site) {
        $('liveNote').textContent =
          'Wait for the local terrain to settle below 1,650 m over land, or choose Collioure practice.';
        return false;
      }
      useSite(site);
    } else if (key === 'live') {
      const site = residentRoof(host.plane?.stream);
      if (!site) {
        $('liveNote').textContent = 'No complete IGN roof nearby. Resume Fly World and try over a town.';
        return false;
      }
      useSite(site);
    } else if (live) useSite(null);
    if (key !== 'world') incident = null;
    const rooftop = ['live', 'ordinary', '01', '02', '03', 'clear'].includes(key);
    if (rooftop && !vertical(craft)) craft = firstLift;
    if (!craft) {
      key = 'bay';
      craft = 'cessna';
    }
    if (key === 'rain' || (['runway', 'final'].includes(key) && vertical(craft))) craft = 'cessna';
    code = key;
    id = craft;
    aircraft.select(id);
    if (world) world.plane.jet = aircraft.jet;
    watch = false;
    look = '';
    control.cockpit = key === 'rain';
    control.orbit = control.cockpit ? 0 : rooftop ? 0.92 : 0.26;
    // Look across the harbour junction instead of into the apartment façades.
    if (key === '01' || key === 'clear') control.orbit = 0.31 - pad.angle;
    control.lift = control.cockpit ? 0 : rooftop ? 0.54 : 0.215;
    shower.leave();
    if (['01', '02', '03', 'rain'].includes(key)) shower.start();
    if (key === 'rain') shower.field.place(30);
    if (key === 'transit') $('showerCheck').checked = false;
    input.power.value = flight.launch(key === 'clear' ? '01' : key, live);
    if (key === 'world') {
      sim.pos.copy(incident.body.pos);
      copy(sim, incident.body, new T.Quaternion());
      if (lift()) flight.alignHover();
      input.power.value = lift() ? 50 : 0;
      $('baySound').checked = $('sound').checked;
      crash.check(landing, incident.hit);
    }
    $('powerLabel').textContent = lift() ? 'Lift' : 'Power';
    $('hoverBay').hidden = !lift();
    $('bayCam').hidden = id !== 'cessna';
    $('bayTitle').textContent =
      names[id] +
      ' · ' +
      (key === 'world'
        ? 'World flight'
        : key === 'here'
          ? 'Local flight'
          : key === 'live'
            ? 'Mapped roof'
            : key === 'ordinary'
              ? 'Old town'
              : rooftop
                ? 'Rooftop ' + (key === 'clear' ? '01' : key)
                : ['runway', 'final', 'wheelTest'].includes(key)
                  ? 'Runway 36'
                  : 'Collioure');
    $('hangar').hidden = true;
    for (const node of $('fleet').children)
      node.setAttribute('aria-pressed', String(node.dataset.craft === id));
    refresh();
    pause(false);
  }
  function enter(incoming = null, key = '01', craft = firstLift) {
    if (active) return;
    settings = {paint: colours.enabled.value, trim: colours.architecture.enabled};
    active = true;
    utc = host.weatherUTC ?? Date.UTC(2020, 5, 21, 9);
    document.body.classList.add('piloting');
    $('living').hidden = false;
    $('bayFull').append(full);
    $('sound').onchange?.();
    $('bayLightning').checked = $('strikes').checked;
    $('flightGust').checked = $('gusts').checked;

    $('liveNote').textContent = '';
    if (incoming) {
      crossing = incoming;
      launch('transit', worldCraft(incoming));
      takeControl(sim, incoming);
      if (lift()) flight.alignHover();
      control.cockpit = incoming.cabin && !incoming.jet && !lift();
      control.orbit = -incoming.look;
      control.lift = control.cockpit
        ? 0
        : (incoming.jet ? 0.191 : 0.255) - (incoming.climb || 0) - incoming.lift;
      input.power.value = lift() ? 50 : Math.round(100 * incoming.sim.rpm);
      $('baySound').checked = $('sound').checked;
      audio.sync();
    } else if (launch(key, craft) === false) {
      leave();
      return false;
    }
  }
  function leave() {
    if (!active) return;
    cancelTest();
    if (crossing) {
      if (!crash.active && !landing.grounded) {
        resumeJourney(crossing, sim);
        crossing.cabin = control.cockpit;
        crossing.look = -control.orbit;
        crossing.lift = T.MathUtils.clamp(
          (crossing.jet ? 0.191 : 0.255) - control.lift - crossing.path,
          -0.22,
          0.19,
        );
      }
      skip = crossing;
      crossing = null;
    }
    if (colours.enabled.value !== settings.paint) $('paint').click();
    if (colours.architecture.enabled !== settings.trim) $('trim').click();
    coast.close();
    incident = null;
    active = false;
    $('living').hidden = true;
    home.insertBefore(full, next);
    document.body.classList.remove('piloting');
    rig.visible = fill.visible = false;
    shadow.update(sim, id, 0, true);
    flight.reset();
    useSite(null);
    shower.leave();
    shower.update(0, sim.pos, weather, false);
    shower.impacts(camera.position, 0, budget.level);
    shower.lightning(0, camera.position, audio);
    audio.sync();
    input.reset();
    refresh();
    $('sound').onchange?.();
    budget.reset();
  }
  $('leaveBay').onclick = leave;
  $('bayPause').onclick = () => pause(!paused);
  $('retryBay').onclick = () => {
    if (incident) return leave();
    if (coastStart) return flyCoast(...coastStart);
    launch(code);
    if (crossing) takeControl(sim, crossing);
  };
  $('bayMenu').onclick = () => ($('hangar').hidden = !$('hangar').hidden);
  $('closeBay').onclick = () => ($('hangar').hidden = true);
  $('bayCam').onclick = () => {
    control.cockpit = !control.cockpit;
    control.lift = control.cockpit ? 0 : 0.2;
    control.orbit = 0;
    look = '';
    refresh();
  };
  $('motor').onclick = () => {
    if (!flight.parked()) return;
    if (landing.assist) landing.command();
    input.power.value = 50;
    rotor.toggle();
    watch = false;
    pause(false);
  };
  $('landAction').onclick = () => {
    if (crash.active) return;
    if (flight.final) {
      flight.takeControl();
      pause(false);
      return;
    }
    if (!landing.action) {
      menu.open('landing');
      return;
    }
    watch = false;
    look = '';
    pause(false);
    if (lift()) input.power.value = 50;
    else if (landing.grounded) input.power.value = landing.assist ? 0 : 100;
    landing.command();
  };
  $('hoverBay').onclick = () => {
    if (crash.active) return;
    input.power.value = 50;
    flight.hover();
    look = '';
    watch = false;
    pause(false);
  };
  const menu = choices({
    names,
    available: aircraft.available,
    vertical,
    signal,
    input,
    current: () => (active ? id : host.plane ? worldCraft(host.plane) : null),
    mapped: () => !!host.plane?.stream,
    nearby: () => !!host.plane && !host.plane.orbit,
    start: (key, craft) => (active ? launch(key, craft) : enter(null, key, craft)),
  });
  for (const b of $('inspections').children)
    b.onclick = () => {
      const choice = b.dataset.look;
      if (choice === 'watch') {
        watch = true;
        pause(false);
      } else if (choice === 'fly') {
        watch = false;
        look = '';
        pause(false);
      } else if (choice === 'back') {
        look = '';
        watch = false;
      } else {
        look = choice;
        watch = true;
        pause(true);
      }
      $('hangar').hidden = true;
      refresh();
    };
  $('paint').onclick = () => {
    const v = colours.enabled;
    v.value = !v.value;
    $('paint').textContent = v.value ? 'True Colours' : 'Original';
  };
  $('trim').onclick = () => {
    const a = colours.architecture;
    a.enabled = !a.enabled;
    $('trim').textContent = a.enabled ? 'C05 · Details' : 'C04 · Base';
  };
  $('showRadar').onchange = () => ($('bayMap').hidden = !$('showRadar').checked);
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) cancelTest();
      audio.sync();
      input.reset();
    },
    {signal},
  );
  function position(debris, dt) {
    const {orbit, lift: elevation, cockpit} = control;
    camera.aspect = innerWidth / innerHeight;
    updateChase(chase, id, sim.vel, dt, !cockpit && !look && !crash.active, 54);
    if (world) world.plane.chase = chase;
    camera.fov = cockpit ? 78 : chase.fov;
    camera.near = cockpit ? 0.04 : id === 'drone' ? 0.07 : 0.32;
    camera.updateProjectionMatrix();
    camera.up.set(0, 1, 0);
    if (crash.active) {
      crash.draw(debris, orbit, elevation);
      return;
    }
    if (look) {
      if (look === 'coast') coast.position(camera);
      else harbourView(camera, pad, look);
      return;
    }
    if (cockpit) {
      camera.position.copy(sim.pos).add(offset.set(0, 0.595, -0.895).applyQuaternion(sim.q));
      camera.quaternion.copy(sim.q);
      camera.rotateY(orbit);
      camera.rotateX(elevation - 0.125);
      return;
    }
    const yaw = angle.setFromQuaternion(sim.q, 'YXZ').y + orbit;
    const dist = (aircraft.craft?.frame?.flight ?? 20) * Math.max(1, 0.85 / camera.aspect) * chase.scale;
    const arm = dist * Math.cos(elevation);
    camera.position
      .copy(sim.pos)
      .add(offset.set(Math.sin(yaw) * arm, dist * Math.sin(elevation), Math.cos(yaw) * arm));
    const p = camera.position;
    p.y = Math.max(
      p.y,
      Math.max(scenery.height(p, p), scenery.buildings.surface(p.x, p.z)?.y ?? 0) +
        (id === 'drone' ? 0.32 : 1.75),
    );
    target.copy(sim.pos);
    target.y += dist * 0.028;
    camera.lookAt(target);
  }
  function advance(dt) {
    if (look !== 'coast') coast.close();
    if (live && !crash.active && !live.valid(sim.pos)) {
      pause(true);
      $('bayMessage').textContent = 'Coverage hold · Return to Earth';
      return;
    }
    const tick = watch ? 0 : dt;
    shower.update(dt, sim.pos, weather, true);
    if (host.sky.replaying || (host.calendar?.following && !$('showerCheck').checked) || live || (crossing && !$('showerCheck').checked)) {
      shower.local.rain = host.sky.rain * (1 - (host.sky.weights.snowy || 0));
      shower.local.snow = host.sky.weights.snowy || 0;
    }
    const gust = $('flightGust').checked ? shower.local.gust : 0;
    const wind = (weather.windHeading * Math.PI) / 180;
    air.mean.set(Math.cos(wind), 0, Math.sin(wind)).multiplyScalar(weather.wind + gust);
    const command = input.read(left.move, lift(), tick);
    const env = {
      time: volume.uniforms.elapsed.value,
      detail: 0.899 * weather.cloudProfile[3],
      storm: 0,
      rain: shower.local.rain,
      gust,
      enabled: $('flightGust').checked,
      ground: scenery.ground,
    };
    const debris = flight.advance(tick, command, env, $('slowImpact').checked);
    const gap = landing.gap();
    if (aircraft.jet) {
      const gear = aircraft.craft.gear;
      gear.scale.y = 1 - T.MathUtils.smoothstep(gap, 30, 68);
      gear.visible = gear.scale.y > 0.02;
    }
    shadow.update(sim, id, gap, crash.active);
    rig.position.copy(sim.pos);
    rig.quaternion.copy(sim.q);
    rig.visible = !crash.active && (!look || look === 'pad');
    fill.visible = true;
    if (!crash.active)
      aircraft.update(tick * rotor.speed, sim, flight.input, false, system.day.daylight, control.cockpit);
    position(debris, tick);
    $('landAction').hidden = crash.active;
    $('hoverBay').hidden = crash.active || !lift() || landing.grounded;
    $('landAction').textContent = flight.final ? 'Take control' : (landing.action ?? 'Landings');
    $('motor').hidden = !flight.parked();
    $('motor').textContent = rotor.powered ? 'Stop engine' : 'Start engine';
    $('bayMessage').textContent = crash.active
      ? crash.report
      : watch
        ? 'Inspecting · Hangar → Fly'
        : flight.final
          ? 'Runway 36 · Final · ' + Math.max(0, gap).toFixed(1) + ' m'
          : rotor.status ||
            landing.status ||
            (sim.stall ? 'Stall · Ease pitch' : Math.round(gap) + ' m above surface');
    $('bayPercent').value = input.power.value + '%';
    $('bayInfo').textContent =
      Math.round(sim.speed * 3.6) +
      ' km/h · ' +
      Math.round(sim.pos.y) +
      ' m · ' +
      Math.round(budget.fps || 0) +
      ' FPS';
    if (live && !incident) $('bayInfo').textContent += ' · Local';
    if (record) $('bayInfo').textContent += ' · REC';
    $('passSeconds').value = shower.field.time.toFixed(1) + ' s';
    if (!live) radar(performance.now(), sim, angle.setFromQuaternion(sim.q, 'YXZ').y);
  }
  function effects(dt) {
    const flash = shower.lightning(dt, camera.position, audio);
    fill.intensity = system.day.daylight + flash * 3 + 0.16;
    shower.precipitate(dt, camera.position, system.day);
    for (const mesh of shower.meshes)
      if (mesh.visible && !watch) {
        const u = mesh.material.uniforms;
        u.uVelocity.value.sub(sim.vel);
        u.uOffset.value.addScaledVector(sim.vel, -dt);
      }
    glass.update(
      dt,
      camera,
      rig,
      control.cockpit,
      shower.local.rain,
      $('bayLens').checked && !look && !crash.active,
      system.day.daylight,
    );
    audio.frame(control.cockpit, crash.active || watch, id === 'cessna' ? undefined : id, rotor.speed);
    audio.refresh();
    return flash;
  }
  return {
    helicopter: aircraft.helicopter,
    advance,
    effects,
    leave,
    cross,
    get transit() {
      return !!crossing;
    },
    sample,
    get timing() {
      return !!record;
    },
    afterFrame() {
      if (incident && !crash.active && !landing.grounded && landing.gap() > 25) {
        const f = host.plane;
        const basis = live.basis;
        leave();
        resumeJourney(f, sim, basis);
      } else if (crossing && outside(sim.pos) && !crash.active) leave();
      else if (!live && !paused && Math.hypot(sim.pos.x, sim.pos.z) > 13100) {
        pause(true);
        $('bayMessage').textContent = 'Survey edge · Retry or return to Earth';
      }
    },
    get edgeMotion() { return paused ? 0 : chase.blur; },
    get world() {
      return world;
    },
    liveCamera(dt) {
      if (
        live.attached
          ? !live.attached()
          : !live.page.view || host.plane?.stream?.pages.get(live.page.page) !== live.page
      ) {
        leave();
        return null;
      }
      advance(dt);
      camera.updateMatrixWorld();
      fill.intensity = 1.5;
      audio.frame(false, crash.active, id, rotor.speed);
      return geographicCamera(world, live.basis, camera);
    },
    get active() {
      return active;
    },
    get utc() {
      return utc;
    },
    bind(ui, state) {
      left = ui.touch;
      host = state;
      $('coastStart').disabled = false;
      $('coastStart').onclick = () => {
        enter(null, 'bay', firstLift || 'cessna');
        look = 'coast';
        watch = true;
        coast.open();
      };
      $('harbourStart').disabled = false;
      if (firstLift !== 'helicopter') {
        $('harbourStart').querySelector('span').textContent = firstLift ? names[firstLift] + ' · Harbour 01' : 'Cessna · Collioure';
        $('harbourStart').querySelector('svg').remove();
      }
      $('harbourStart').onclick = () => firstLift ? enter() : enter(null, 'bay', 'cessna');
    },
    step(dt) {
      return paused || $('sorties').open ? 0 : Math.min(dt, 0.12);
    },
    overlay(depth) {
      shower.occlude(depth);
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(foreground, camera);
      renderer.autoClear = true;
    },
    snapshot() {
      return {
        id,
        code,
        look,
        watch,
        paused,
        xyz: sim.pos.toArray(),
        gap: landing.gap(),
        grounded: landing.grounded,
        final: flight.final,
        limited: budget.limited,
        rotor: rotor.speed,
        crashed: crash.active,
        rain: shower.local.rain,
        wet: shower.local.wet,
        clock: shower.field.time,
      };
    },
    dispose() {
      input.dispose();
      crash.dispose();
      glass.dispose();
      shower.dispose();
      audio.dispose();
      shadow.dispose();
      aircraft.dispose();
    },
  };
}
