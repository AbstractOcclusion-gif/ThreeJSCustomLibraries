import {daylightShare} from './weather/daylight.js';
import {flightProbe} from './weather/flight-probe.js';
import {liveView} from './france/display.js';
import {inlandView} from './inland/display.js';
import {districtMap} from './horizon/lights.js';
import {valley} from './inland/tour.js';
import {reliefTexture} from './terrain/normal.js';
import {puffPass} from './weather/puffs.js';
import {stormPulse} from './aviation/weather.js';
import {createHeightFog} from './weather/height-fog.js';
import {createCloudsAfter} from './weather/clouds-after.js';
import {createSea} from './weather/sea.js';
import {createCloudLight} from './weather/cloud-light.js';
import {createDetail} from './france/detail.js';
import {createSkyState, FRONT} from './weather/sky-state.js';
import {createEarthPost} from './post.js';
import {setShaftLayer} from './weather/shaft-layer.js';
import {AIR_TWEAKS} from './weather/sun-columns.js';
import {nearby} from './terrain/cities.js';
import {terrainView} from './terrain/render.js';
import {approach, layers} from './approach.js';
import * as T from 'three';
import {vertexShader, fragmentShader} from './planet-shader.js';
import {createAir} from './atmosphere.js';
import {REGION_CENTER, eastAt, northAt} from './navigation.js';

const maps = {
  cityAtlas: [new URL('./maps/cities.webp', import.meta.url), 2048],
  globe: [new URL('./maps/earth_day_4096.jpg', import.meta.url), 4096],
  nightMap: [new URL('./maps/earth_night_4096.jpg', import.meta.url), 2048],
  weather: [new URL('./maps/earth_bump_roughness_clouds_4096.jpg', import.meta.url), 4096],
  skyStars: [new URL('../../assets/weather/stars.png', import.meta.url), 2048],
  galaxy: [new URL('../../assets/weather/galaxy.png', import.meta.url), 1024],
  luna: [new URL('../../assets/weather/moon.png', import.meta.url), 512],
};
async function loadMap(key, maxSize) {
  const [url, width] = maps[key];
  const response = await fetch(url);
  if (!response.ok) throw Error('Cannot read ' + key);
  const bitmap = await createImageBitmap(await response.blob(), {
    resizeWidth: Math.min(maxSize, width),
    resizeQuality: 'high',
  });
  if (key === 'weather') return reliefTexture(bitmap);
  const t = new T.Texture(bitmap);
  t.flipY = false;
  if (key !== 'luna') t.wrapS = T.RepeatWrapping;
  if (key === 'skyStars') {
    t.generateMipmaps = false;
    t.minFilter = T.LinearFilter;
  }
  t.needsUpdate = true;
  return t;
}
// Presets describe the sky around the aircraft. From higher up the archive returns.
const PRESET_CEILING = 31;
// Cloud amount to the cover scale that the near march reads back in flyby-bridge.js.
const coverOf = (amount) => amount && Math.min(1, amount / 0.8 + 0.05);
export async function makeView(renderer, shore) {
  const scene = new T.Scene();
  const values = {
    franceBits: 0,
    midBits: 0,
    farBits: 0,
    midXY: new T.Vector2(),
    farXY: new T.Vector2(),
    franceXY: new T.Vector2(),
    franceEast: new T.Vector3(),
    franceSouth: new T.Vector3(),
    corePhoto: 0,
    franceAir: 0,
    worldFlight: false,
    valleyWeight: 0,
    valleyMode: 0,
    valleyTime: 0,
    coreOn: 0,
    valleyTiles: new Int32Array(40),
    coreEast: new T.Vector3(),
    coreSouth: new T.Vector3(),
    coreOrigin: new T.Vector3(),
    homeCover: -1,
    skyRain: 0,
    skyGloom: 0,
    flightFill: new T.Vector4(0, 0, 0, 0),
    airMedium: new T.Vector4(),
    airSun: new T.Vector4(),
    site: REGION_CENTER,
    cityUp: new T.Vector3(),
    cityEast: new T.Vector3(),
    cityNorth: new T.Vector3(),
    cityOffset: new T.Vector2(),
    localCover: shore.field.columns,
    gulf: shore.field.region,
    stormOn: 1,
    grouped: true,
    clockSeconds: 0,
    drift: shore.wind,
    localWeight: 1,
    siteEast: eastAt(REGION_CENTER),
    siteNorth: northAt(REGION_CENTER),
    lens: new T.Vector2(),
    // Set by post.js.
    uMode: 0,
    uExposure: 1,
    uContrast: 1,
    uSaturation: 1,
    uVignette: 0,
    ready: new T.Vector4(),
    heightKm: 0,
    cityGlow: 1,
    pulse: 0,
    cloudAmount: 1,
    samples: 8,
    wind: 0,
    sidereal: 0,
    moonRadius: 0,
  };
  for (const k of ['vertical', 'right', 'topDir', 'forward', 'sun', 'moon']) values[k] = new T.Vector3();
  // Decode in pairs to bound peak allocations on the tablet.
  const queue = Object.keys(maps);
  async function load() {
    while (queue.length) {
      const key = queue.shift();
      values[key] = await loadMap(key, renderer.capabilities.maxTextureSize);
      renderer.initTexture(values[key]);
    }
  }
  await Promise.all([load(), load()]);
  const uniforms = Object.fromEntries(Object.entries(values).map(([k, value]) => [k, {value}]));
  for (const [key] of layers) uniforms[key] = {value: values.globe};
  Object.assign(uniforms, shore.field.uniforms, shore.networks.uniforms, shore.atlas.uniforms, {
    trueColours: shore.trueColours,
    zoneLines: {value: 0},
    inspectSea: {value: 0},
    landDetail: {value: 1},
  });
  const stream = approach(renderer, {...uniforms});
  const air = createAir(uniforms);
  const cloudLight = createCloudLight(uniforms, shore.atlas);
  const puffs = puffPass(uniforms, shore);
  const {volume: nearClouds, frame: nearFrame, sun: nearSun} = puffs.bridge;
  const fog = createHeightFog(uniforms, nearFrame, (up) => liveGround(up) ?? terrain.ground(up));
  const sea = createSea(uniforms, nearFrame, shore.atlas);
  const detail = createDetail(uniforms, nearFrame);
  // Streamed tiles are finer than the globe under them.
  let tiles = null;
  const liveGround = (up) =>
    tiles?.sample((Math.asin(up.z) * 180) / Math.PI, (Math.atan2(up.y, up.x) * 180) / Math.PI)?.h;
  Object.assign(nearClouds.uniforms, fog.uniforms, {fogField: {value: fog.near}});
  const sky = createSkyState(shore.atlas, shore.weather.states, shore.weather);
  const light = {...AIR_TWEAKS};
  const flashes=document.getElementById('bayLightning');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  sky.localWind=new T.Vector2();
  const after = createCloudsAfter(uniforms),
    order = {after: true};
  const post = createEarthPost(renderer, uniforms, shore.post, light);
  const gusts = flightProbe(
    {...uniforms, tower: shore.volume.uniforms.tower, eddy: shore.volume.uniforms.eddy},
    shore.flyby?.shader,
  );
  let probeKey = '';
  const continent = uniforms.continent;

  const {packMap, ...packUniforms} = shore.survey.uniforms;
  // Never retain an unloaded texture when the local clipmap owns the screen.
  uniforms.continent = {
    get value() {
      return packUniforms.packMix.value > 0 ? packMap.value : continent.value;
    },
  };
  Object.assign(uniforms, packUniforms);
  const lamps = await districtMap();
  const survey = uniforms.bayPhoto;
  uniforms.bayPhoto = {value: survey.value};
  const material = new T.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  quad.renderOrder = 10;
  scene.add(quad);
  const terrain = await terrainView(scene, uniforms, shore.survey);
  const {draw: live, harmony, season, rain, dispose: disposeLive} = liveView(scene, uniforms, renderer, terrain.ground, terrain.camera);
  const inland = inlandView(scene, shore.survey, uniforms, renderer, terrain.camera);
  return {
    terrain,
    trueColours: shore.trueColours,
    cityGlow: uniforms.cityGlow,
    sky,
    fog,
    sea,
    harmony,
    season,
    rain,
    get cloudSeconds() { return uniforms.clockSeconds.value; },
    get nearWind() { return nearFrame.wind; },
    resetWeather(phase) {
      gusts.reset();
      if (phase) {
        nearFrame.restoreWind(phase.wind);
        fog.restoreOffset(phase.fog);
      }
    },
    detail,
    light,
    order,
    cloudLight,
    air,
    post,
    resetContext() {
      gusts.dispose();
      puffs.resetContext();
      after.dispose();
      post.release();
      terrain.resetContext();
      shore.survey.resetContext();
      material.dispose();
      quad.geometry.dispose();
    },
    releaseSite() {
      inland.releaseStale();
      uniforms.bayPhoto.value = survey.value;
    },
    draw(state, frame, orbit, utc, level, clouds, dt, grid, visible, testing) {
      const resident = stream.step(state, dt);
      const u = uniforms;

      const destination = nearby(state.up);
      if (destination) {
        u.cityUp.value.copy(destination.up);
        u.cityEast.value.copy(destination.east);
        u.cityNorth.value.copy(destination.north);
        u.cityOffset.value.set(destination.i % 2, Math.floor(destination.i / 2));
      } else u.cityUp.value.setScalar(0);
      const localSurvey = !state.plane?.stream && !!shore.survey.field?.core?.horizon;
      // Low air exists everywhere. Only the home survey keeps its own frame.
      u.worldFlight.value = !localSurvey;
      u.franceAir.value = localSurvey || testing ? 0 : 1 - T.MathUtils.smoothstep(state.km, 6, 14);
      u.franceEast.value.copy(eastAt(state.up));
      u.franceSouth.value.copy(northAt(state.up)).negate();
      u.valleyWeight.value =
        localSurvey && !testing
          ? T.MathUtils.smoothstep(state.up.dot(valley), 0.99998, 0.99999) *
            (1 - T.MathUtils.smoothstep(state.km, 1.75, 9))
          : 0;
      u.bayPhoto.value = u.valleyWeight.value > 0 ? lamps : destination ? values.cityAtlas : survey.value;
      u.landDetail.value = document.getElementById('relief').checked ? 1 : 0;
      u.inspectSea.value = +(!testing && state.flow === 4 && state.km >= 10);
      u.zoneLines.value = +(!testing && !!state.zones);
      // The year uses fixed camera heights. Only orbit can borrow the
      // local density sampler, which the two near cameras still need.
      u.localCover.value = state.year && state.km>205 && shore.atlas.yearMap
        ? shore.atlas.yearMap : shore.field.columns;
      u.grouped.value = document.getElementById('banks').checked;
      if (state.restartClouds) {
        u.clockSeconds.value = state.replayOffset || 0;
        state.restartClouds = false;
        state.cloudReplay = (state.cloudReplay || 0) + 1;
      }
      u.clockSeconds.value +=
        dt *
        (document.getElementById('fastWind').checked
          ? 30
          : shore.survey.field?.core?.horizon || state.up.dot(valley) > 0.99998
            ? 5
            : 1);
      // Above the orbital handoff the two wind traces already animate the
      // grain. Advecting its origin for six hours as well would shear it twice.
      if (state.atlanticView) u.clockSeconds.value = state.km > 205 ? 0 : u.siteFlow.value.z;
      if (state.year) u.clockSeconds.value = state.km>205 ? 0 : state.year.seconds;
      if (state.marine57) u.clockSeconds.value = state.marine57.seconds;
      if (Number.isFinite(state.testPhase)) {
        u.clockSeconds.value = state.testPhase;
        state.testPhase = null;
      }
      u.stormOn.value = +shore.field.active;
      u.vertical.value = state.up;
      u.heightKm.value = state.km;
      u.localWeight.value = testing ? 0 : 1;
      u.right.value = frame.right;
      u.topDir.value = frame.top;
      u.forward.value = frame.forward;
      u.lens.value.set((innerWidth / innerHeight) * frame.half, frame.half);
      u.sun.value = orbit.sun;
      u.moon.value = orbit.moon;
      u.moonRadius.value = orbit.moonSize;
      u.sidereal.value = orbit.sidereal;
      u.wind.value = (((utc - Date.UTC(2026, 8, 22, 16)) / 86400000) * 0.023) % 1;
      const approaching = !state.year && sky.source === FRONT;
      state.homeWeather = approaching ? 4 : sky.rain > 0.3 ? 3 : 1;
      const mode =
        clouds && !state.year &&
        !testing &&
        (state.plane?.stream || shore.survey.field?.core?.horizon || state.up.dot(valley) > 0.99998) &&
        !shore.field.active
          ? state.homeWeather
          : 0;
      const seconds = state.homeTime ?? 0;
      u.valleyMode.value = mode;
      u.skyRain.value = clouds && !testing ? (state.year?.rain ?? sky.rain) : 0;
      u.skyGloom.value = testing ? 0 : (state.year?.gloom ?? Math.min(1, sky.front.x));
      // The menu can still force an arrangement of its own.
      const {formations} = shore.atlas;
      if (!state.year && document.getElementById('formation').value === 'weather' && formations.name !== sky.formation)
        formations.choose(sky.formation, state.up);
      u.valleyTime.value = seconds;
      u.homeCover.value = state.year
        ? (state.km>205 ? -1 : state.year.cover[0])
        : state.formationCover
        ? state.formationCover
        : testing || state.km > PRESET_CEILING
          ? -1
          : approaching && mode
            ? 0.62 + 0.34 * T.MathUtils.smoothstep(seconds, 2, 45)
            : sky.amount === null
              ? -1
              : coverOf(sky.amount);
      u.cloudAmount.value = clouds && !testing && shore.atlas.atBay.layers.lengthSq() ? 1 : 0;
      u.samples.value = [4, 5, 6, 8, 9, 10, 12][level];
      const {width, height} = renderer.getRenderTarget() ?? renderer.domElement;
      const stats = terrain.step(state, frame, width, height, grid);
      if (visible) {
        if (state.plane?.stream) {
          inland.dispose();
          u.coreOn.value = 0;
          u.corePhoto.value = 0;
        } else inland.update(state, frame, orbit, width, height, level, testing, {mode, seconds});
        live(state, width, height, grid, dt,frame.forward,level);
        // Flyby gathers its sun rays in the post pass. The cloud pass only stands in for them.
        state.postRays = post.enabled && !testing && renderer.getRenderTarget() === null;
        air.update();
        cloudLight.update(state, dt);
        // Share the cloud base's sky and ground irradiance with the terrain.
        // Ground light already contains the sun angle and cloud transmission.
        const fill = u.flightFill.value;
        const daylight = !testing && post.enabled && post.daylight.enabled
          ? daylightShare(state.up.dot(orbit.sun), state.km, u.skyGloom.value) : 0;
        fill.set(0, 0, 0, daylight);
        if (daylight) {
          const bounce = u.cloudGround.value, skylight = u.cloudHaze.value;
          fill.set(skylight.x + bounce.x, skylight.y + bounce.y, skylight.z + bounce.z, daylight);
        }
        tiles = state.plane?.stream ?? null;
        sky.pulse=u.pulse.value=stormPulse(state.plane,sky,flashes.checked&&!reduced.matches);
        const [windE,windN]=shore.atlas.vector(state.up,0);
        sky.localWind.set(windE,-windN);
        if(sky.presetWind!=null)sky.localWind.setLength(sky.presetWind);
        const jumped = fog.sampleFloor(state, dt);
        setShaftLayer(u, light, state, fog.floor, sky);
        const wait = order.after && state.postRays;
        let march = null;
        // The meter takes one reading a frame. Leave it to the march.
        if (!wait) state.cloudMeter?.begin();
        try {
          march = puffs.draw(renderer, state, width, height, level, scene, terrain.camera, dt, wait);
        } finally {
          state.cloudMeter?.end();
        }
        const {dusk, flightLight} = nearClouds.uniforms;
        sky.dusk = dusk.value;
        sea.update(state, dt);
        detail.update();
        fog.update(state, jumped, {
          dt, sky, level, wind:sky.localWind.length(),
          weights: sky.weights,
          dusk: dusk.value,
          day: flightLight.value.w,
          sun: nearSun,
          storm: sky.storm,
          rain: sky.weights.rainy,
        });
        cloudLight.tintFog(fog.uniforms);
        u.airSun.value.set(T.MathUtils.lerp(light.day, light.dusk, dusk.value), light.shade, dusk.value, light.forward);
        stats.depthWeather = u.clipWeather.value;
        const key = [mode, u.fly17.value, u.unified22.value, u.grouped.value].join('/');
        if (key !== probeKey) gusts.reset();
        probeKey = key;
        gusts.draw(
          renderer,
          state.plane,
          mode && u.puffSize.value.x && document.getElementById('gusts').checked,
        );
        if (state.km < 1.6 && (approaching || u.skyRain.value > 0.01))
          stats.rain = approaching ? T.MathUtils.smoothstep(seconds, 10, 38) : u.skyRain.value;
        post.begin(width, height, !testing, renderer.getRenderTarget() !== null);
        renderer.render(scene, terrain.camera);
        let clouded;
        if (march) {
          state.cloudMeter?.begin();
          try {
            after.read(post.target, terrain.camera);
            march(after.range);
            clouded = after.compose(renderer, width, height);
          } finally {
            state.cloudMeter?.end();
          }
        }
        post.end(terrain.camera, state, shore.volume.budget.tier.share, clouded, dt);
      }
      return {resident, stats};
    },
    dispose() {
      disposeLive();
      lamps.dispose();
      inland.dispose();
      gusts.dispose();
      puffs.dispose();
      after.dispose();
      fog.dispose();
      post.dispose();
      stream.dispose();
      terrain.dispose();
      air.dispose();
      for (const key of Object.keys(maps)) {
        values[key].dispose();
        values[key].image.close?.();
      }
      material.dispose();
      quad.geometry.dispose();
    },
  };
}
