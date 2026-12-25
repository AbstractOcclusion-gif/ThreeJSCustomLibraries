import {periphery} from '../aviation/periphery.js';
import {basePreset, mixtures} from '../weather/mixtures.js';
import {createHarbourWeather} from '../../demo-flyby/shower-panel.js';
import {loadColours} from '../../demo-flyby/true-colours.js';
import {livingFlight} from '../living/flight.js';
import PageWorker from '../horizon/page.worker.js?worker&inline';
import DecodeWorker from '../survey/decode.worker.js?worker&inline';
import {surveys} from '../survey/stream.js';
import {bindClip} from '../survey/shader.js';
import {extendCell} from '../storm/cloud-shader.js';
import {bindSurfaceLight} from './surface-light.js';
import * as T from 'three';
import {makeJune} from '../weather/june.js';
import {organise} from '../weather/formations.js';
import {localFog} from '../weather/height-fog.js';
import {lightNear} from '../weather/cloud-light.js';
import {extendFlight} from '../weather/decks.js';
import {currentDrift} from '../weather/surface.js';
import {loadCumulus} from '../../../src/weather/three/cumulus.js';
import {makeWeather} from '../../demo-flyby/weather.js';
import {collioureNetworks} from '../networks/site.js';
import {createScenery} from '../../demo-flyby/scenery.js';
import {makeField, BOTTOM, LAYER, STORM_DEPTH} from '../storm/field.js';
import {squall} from '../storm/squall.js';
import {updateFlightLight} from '../../demo-flyby/clock.js';
import {createFog} from '../../demo-flyby/fog.js';
import {bindFog} from '../../demo-flyby/fog-panel.js';
import {mapCover, mapScene, weatherPoint} from './weather-field.js';
import {sunlight} from '../../demo-flyby/light.js';
import {SITE} from '../weather/atlantic.js';
import {createFlightPost} from '../../demo-flyby/post.js';
import {bindWavePanel} from '../../demo-flyby/wave-panel.js';
import {Atmosphere} from '../../demo-flyby/air.mjs';
import {localPoint, localVector, SKIM, zone} from './track.js';
const $ = (id) => document.getElementById(id);
const {smoothstep, clamp, radToDeg} = T.MathUtils;
const CLEARANCE = 1.6;

function bindSea(scenery, post) {
  const sync = bindWavePanel($('waveControls'), scenery);
  $('seaDetail').ontoggle = sync;
  for (const b of $('seaState').children) b.onclick = () => scenery.setMode(b.dataset.mode);
  for (const key of ['foam', 'glint', 'bloom']) {
    const input = $(key);
    input.oninput = () => {
      (key === 'bloom' ? post.settings : scenery.controls)[key] = Number(input.value) / 100;
      $(key + 'Val').textContent = input.value + '%';
    };
  }
  $('fxaa').onchange = () => { post.antialias = $('fxaa').checked; };
  for (const key of ['film', 'shafts']) $(key).onchange = () => (post.settings[key] = $(key).checked);
  return () => {
    for (const b of $('seaState').children) b.classList.toggle('active', b.dataset.mode === scenery.mode);
    if ($('seaDetail').open) sync();
  };
}
function sampler(volume, view, wind) {
  const u = view.sky.cloudUniforms,
    map = u.tCloudWeather.value.image;
  const c = new OffscreenCanvas(map.width, map.height);
  const ctx = c.getContext('2d');
  ctx.drawImage(map, 0, 0);
  return new Atmosphere(
    volume.uniforms.tower.value.image.data,
    volume.uniforms.eddy.value.image.data,
    ctx.getImageData(0, 0, map.width, map.height).data,
    map.width,
    wind,
    u.uCloudMapScale.value,
    weatherPoint,
  );
}
// Use the same UTC ephemeris for both renderers. Only the day cycle's colour
// and exposure curves need an equivalent local hour.
function lighting(system, volume, sky, dt) {
  const sun = localVector(sky.sun),
    moon = localVector(sky.moon);
  const day = system.day;
  const elevation = radToDeg(Math.asin(clamp(sun.y, -1, 1)));
  day.settings.maxElevation = 90;
  day.settings.hour = 12 + ((sun.x > 0 ? -1 : 1) * radToDeg(Math.acos(clamp(elevation / 90, -1, 1)))) / 15;
  day.settings.noonAzimuth = radToDeg(Math.atan2(sun.z, sun.x)) - (day.settings.hour - 12) * 15;
  day.settings.moonPhase = sky.phase;
  // Let DayCycle compute the photometry, then flag continuous clock motion
  // for the sky adapter so that a changing Sun does not force six captures per frame.
  day.settings.auto = false;
  system.update(dt);
  day.settings.auto = $('run').checked;
  Object.assign(day.sunDir, sun);
  Object.assign(day.moonDir, moon);
  if (moon.y <= 0 || sky.illuminated < .01) day.moonLit = false;
  Object.assign(day.lightDir, day.moonLit ? moon : sun);
  updateFlightLight(day, volume);
  return sun;
}
export async function makeShore(renderer, budget, signal) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(50, 1, 0.4, 24000);
  const volume = await loadCumulus({
    fieldUrl: new URL('../../demo-flyby/assets/ranks.gz', import.meta.url),
    flowUrl: new URL('../../../assets/weather/cumulus/flow.rgba', import.meta.url),
    signal,
  });
  volume.budget = budget;
  const {system, weather, view} = await makeWeather({scene, camera, renderer, volume, signal});
  view.configure({sky: {captureInterval: 1.75, cloudDrift: 0, cirrus: false}});
  const wind = view.sky.cloudUniforms.uCloudOffset.value;
  const [field, atlas] = await Promise.all([makeField(volume.uniforms.tower.value.image, wind), makeJune()]);
  field.step(true, 0);
  const banks = createFog(view, volume, wind, weather);
  // Snapshot Flyby after its own weather and fog hooks, before Earth's
  // coastal extensions. Textures are borrowed and stay owned by shore.
  const flyby = {
    shader: lightNear(localFog(organise(volume.fragmentShader))),
    uniforms: {...volume.uniforms},
    map: view.sky.cloudUniforms.tCloudWeather,
  };
  // The banks that the rest of the planet uses. The Mist menu still offers the others.
  banks.path = 'C';
  const readings = bindFog(banks, {
    volume,
    choose(group, pick) {
      for (const b of $(group).children) b.classList.toggle('selected', pick(b));
    },
  });
  const rays = sunlight(renderer, view, volume, mapCover),
    post = createFlightPost(renderer, periphery);
  const survey = surveys(renderer, DecodeWorker, PageWorker);
  const networks = await collioureNetworks(survey);
  const foreground = new T.Scene();
  const shower = createHarbourWeather(foreground, 'bayLightning');
  shower.attachSky(volume);
  shower.attachDrops({count:1380,radius:19,height:25});
  const colours = await loadColours(new URL('../../demo-flyby/assets/colours.bin',import.meta.url),
    new URL('../../demo-flyby/assets/harbour.webp',import.meta.url).href);
  colours.architecture = {enabled:true,budget};
  const [scenery] = await Promise.all([
    createScenery(scene, view, volume, wind, weather, banks, networks, true, colours),
    view.ready,
  ]);
  networks.shore(scene);
  bindClip(scene, survey.uniforms);
  mapScene(scene, volume);
  const surfaceLight = bindSurfaceLight(scene);
  extendFlight(volume, atlas);
  extendCell(volume, field);
  const drift = currentDrift(scene);

  const air = sampler(volume, view, wind);
  const storm = squall({field, weather, view, volume, scenery, air});
  // Rain and bolts stay sharp in camera space after the lower-resolution sky pass.
  const drops = new T.Scene();
  for (const mesh of [...view.group.children]) {
    if (mesh.material?.uniforms?.uSnow) drops.add(mesh);
  }
  const living = await livingFlight({renderer,scene,foreground,signal,camera,scenery,shower,colours,
    budget,volume,rays,air,view,weather,system,survey,shelf:networks.shelf});
  const sync = bindSea(scenery, post);
  const spot = new T.Vector3(),
    aim = new T.Vector3(),
    prior = new T.Vector3(),
    forward = new T.Vector3();
  let cold = true,
    refresh = 0,
    previousSize = '';
  const readout = {local: true, inside: 0, waves: 0};
  function safeAltitude(s, planetFloor) {
    const area = zone(s);
    // The Lab camera stays over the known open water corridor. Keep the
    // terrain clearance and the normal flight guard everywhere else.
    if (s.atlanticView === 'atlSea' && !s.plane && s.up.dot(SITE) > .999997)
      return Math.max(.35, planetFloor);
    if (s.marine57 && s.guided && !s.plane && s.up.dot(s.marine57.anchor) > 0.999997)
      return Math.max(.4, planetFloor);
    if (!area) return Math.max(2, planetFloor);
    localPoint(s, spot);
    const land = scenery.clearance(spot.x, spot.z);
    // The transition apron climbs out before the finite local pack ends.
    return Math.max(SKIM, (land + 5) / 1000, (1 - area) * Math.max(2, planetFloor));
  }
  function draw(s, basis, sky, clouds, dt, exposure) {
    const bay = atlas.atBay;
    const flying = living.active;
    const low = (!flying||living.transit) && clouds && bay.layers.x > 0 && (field.active || bay.local.x > 0.02);
    surfaceLight(low && $('shadows').checked ? (field.cell?.body ?? 1) : 0);
    const preset = weather.names.includes(basePreset(s.sky?.source));
    const mixture = mixtures[s.sky?.source];
    if (storm.set(low, (s.sky?.replaying || atlas.clock.following) && preset && !field.active)) cold = true;
    const [east, north] = bay.wind;
    weather.windHeading = (Math.atan2(-north, east) * 180) / Math.PI;
    drift(bay.current, dt);
    const position = camera.position;
    if(!flying){
    localPoint(s, position);
    localVector(basis.top, camera.up);
    localVector(basis.forward, aim);
    camera.aspect = innerWidth / innerHeight;
    camera.fov = 2 * radToDeg(Math.atan(basis.half));
    camera.near = clamp(position.y * 0.00065, 0.32, 3);
    camera.updateProjectionMatrix();
    } else {
      living.advance(dt);
      camera.getWorldDirection(aim);
    }
    const size = renderer.domElement.width + 'x' + renderer.domElement.height;
    const jump = cold || previousSize !== size || position.distanceTo(prior) > 240 || forward.dot(aim) < 0.94;
    const age = field.cell?.age;
    const seek = Math.abs((age ?? -1) - (readout.cellAge ?? -1)) > 0.25;
    readout.cellAge = age;
    previousSize = size;
    if (jump || seek) {
      rays.reset();
      volume.resetHistory();
    }
    forward.copy(aim);
    prior.copy(position);
    if (!flying) camera.lookAt(aim.add(position));
    camera.updateMatrixWorld();
    const strikes = $('strikes').checked;
    const event = storm.prepare(position, dt, strikes);
    if (!field.active) {
      const observed = !preset && atlas.uniforms.datedWeather.value && s.sky && clouds;
      const snow = s.sky?.weights.snowy ?? 0;
      if (observed) {
        const name = snow > .25 ? 'snowy' : s.sky.rain > .08 ? 'rainy' :
          bay.local.x > .8 ? 'overcast' : bay.local.x < .15 ? 'clear' : 'cloudy 2';
        if (weather.target !== name) weather.transitionTo(name, {seconds: 1.2});
      }
      const wet = observed || mixture ? s.sky.rain / (weather.target === 'rainy' ? .65 : 1) : Number(preset);
      weather.setScales({wind: preset ? 1 : Math.hypot(east, north) / 1.5, rain: wet});
    }
    const sun = lighting(system, volume, sky, dt);
    banks.prepare(weather.weightsByName, system.day);
    view.update(dt);
    const brightness = flying ? living.effects(dt) : storm.light(strikes);
    scenery.update(camera, dt, cold);
    if(flying) shower.impacts(camera.position,system.day.daylight,budget.level);
    // Follow the current displaced ocean, including the horizontal Gerstner shift.
    if (!flying && position.y < 24) {
      const floor = scenery.height(position, camera) + CLEARANCE;
      if (position.y < floor) {
        position.y = floor;
        camera.updateMatrixWorld();
      }
    }
    s.eyeKm = position.y * 0.001;
    banks.update(scenery, air, position, event.shade * 0.65, event.rain * 0.48, brightness);

    const inside = field.cell
      ? event.cover *
        smoothstep(position.y, BOTTOM, BOTTOM + 420) *
        (1 - smoothstep(position.y, field.cell.top * 830, field.cell.top * 1000))
      : air.density(
          position.x,
          field.active ? BOTTOM + ((position.y - BOTTOM) * LAYER) / STORM_DEPTH : position.y,
          position.z,
          volume.uniforms.elapsed.value,
          0.29 * weather.cloudProfile[3] * 3.1,
        );
    const daylight = smoothstep(sun.y, 0.05, 0.13),
      night = 1 - smoothstep(sun.y, -0.19, 0.03);
    const image = rays.draw(scene, camera, budget.tier, daylight, inside, clouds && $('beams').checked);
    const gloom = field.active ? 1 : (s.sky?.front?.x ?? weather.rain ?? 0);
    const gain = exposure?.meter(image.color, sun.y, s.eyeKm, gloom, dt, image.clouds) ?? 1;
    renderer.toneMappingExposure = (1 + 0.43 * night) * gain;
    periphery.uniforms.uEdgeMotion.value = flying ? living.edgeMotion : 0;
    post.draw(
      image,
      camera,
      sun,
      inside,
      budget.tier.share,
      daylight,
      night,
      ['C', 'D', 'E'].includes(banks.active) && $('softEdges').checked,
    );
    if(flying) living.overlay(image?.depth);
    else if (event.rain > 0.01 || (clouds && (weather.rain > .01 || weather.snow > .01))) {
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(drops, camera);
      renderer.autoClear = true;
    }
    renderer.toneMappingExposure = 1;
    Object.assign(readout, event);
    cold = false;
    readout.mist = banks.active;
    readout.mistSteps = banks.zones.zoneSteps.value;
    readout.inside = inside;
    readout.waves = scenery.heights.combined;
    if ((refresh -= dt) <= 0) {
      sync();
      readings();
      refresh = 0.3;
    }
    return readout;
  }
  return {
    living,
    draw,
    safeAltitude,
    trueColours:colours.enabled,
    flyby,
    post,
    weather,
    volume,
    banks,
    wind,
    field,
    networks,
    survey,
    atlas,
    resetWeather() {
      storm.invalidate();
      cold = true;
    },
    reset() {
      cold = true;
    },
    dispose() {
      living.dispose();
      survey.dispose();
      banks.dispose();
      scenery.dispose();
      rays.dispose();
      post.dispose();
      view.dispose();
      volume.dispose();
      field.dispose();
      atlas.dispose();
    },
  };
}
