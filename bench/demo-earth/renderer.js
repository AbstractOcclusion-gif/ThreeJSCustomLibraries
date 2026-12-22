import {flightProbe} from './weather/flight-probe.js';
import {liveView} from './france/display.js';
import {inlandView} from './inland/display.js';
import {districtMap} from './horizon/lights.js';
import {valley} from './inland/tour.js';
import {reliefTexture} from './terrain/normal.js';
import {puffPass} from './weather/puffs.js';
import {nearby} from './terrain/cities.js';
import {terrainView} from './terrain/render.js';
import {approach, layers} from './approach.js';
import * as T from 'three';
import {vertexShader, fragmentShader} from './planet-shader.js';
import {transmittance} from './atmosphere.js';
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
    optics: transmittance(),
    lens: new T.Vector2(),
    uMode: 0,
    uExposure: 1,
    uContrast: 1.03,
    uSaturation: 1.055,
    uVignette: 0.24,
    ready: new T.Vector4(),
    heightKm: 0,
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
    zoneLines: {value: 0},
    inspectSea: {value: 0},
    landDetail: {value: 1},
  });
  const stream = approach(renderer, {...uniforms});
  const puffs = puffPass(uniforms, shore);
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
  const live = liveView(scene, uniforms, renderer, terrain.ground);
  const inland = inlandView(scene, shore.survey, uniforms, renderer);
  return {
    terrain,
    resetContext() {
      gusts.dispose();
      puffs.resetContext();
      terrain.resetContext();
      shore.survey.resetContext();
      material.dispose();
      quad.geometry.dispose();
    },
    releaseSite() {
      inland.releaseStale();
      uniforms.bayPhoto.value = survey.value;
    },
    draw(state, frame, sky, utc, level, clouds, dt, grid, visible, testing) {
      const resident = stream.step(state, dt);
      const u = uniforms;

      const destination = nearby(state.up);
      if (destination) {
        u.cityUp.value.copy(destination.up);
        u.cityEast.value.copy(destination.east);
        u.cityNorth.value.copy(destination.north);
        u.cityOffset.value.set(destination.i % 2, Math.floor(destination.i / 2));
      } else u.cityUp.value.setScalar(0);
      u.worldFlight.value=!!state.plane?.stream;
      u.franceAir.value = state.plane?.stream ? 1 - T.MathUtils.smoothstep(state.km, 6, 14) : 0;
      const localSurvey = !state.plane?.stream && !!shore.survey.field?.core?.horizon;
      u.valleyWeight.value =
        localSurvey && !testing
          ? T.MathUtils.smoothstep(state.up.dot(valley), 0.99998, 0.99999) *
            (1 - T.MathUtils.smoothstep(state.km, 1.75, 9))
          : 0;
      u.bayPhoto.value = u.valleyWeight.value > 0 ? lamps : destination ? values.cityAtlas : survey.value;
      u.landDetail.value = document.getElementById('relief').checked ? 1 : 0;
      u.inspectSea.value = +(!testing && state.flow === 4 && state.km >= 10);
      u.zoneLines.value = +(!testing && !!state.zones);
      u.localCover.value = shore.field.columns;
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
      u.sun.value = sky.sun;
      u.moon.value = sky.moon;
      u.moonRadius.value = sky.moonSize;
      u.sidereal.value = sky.sidereal;
      u.wind.value = (((utc - Date.UTC(2026, 8, 22, 16)) / 86400000) * 0.023) % 1;
      const mode =
        clouds &&
        !testing &&
        (state.plane?.stream || shore.survey.field?.core?.horizon || state.up.dot(valley) > 0.99998) &&
        !shore.field.active
          ? state.homeWeather || 1
          : 0;
      const seconds = state.homeTime ?? 0;
      u.valleyMode.value = Math.abs(mode);
      u.valleyTime.value = seconds;
      u.homeCover.value = state.formationCover ? state.formationCover : mode > 0
        ? [0, 0.56, 0.26, 0.88, 0.62 + 0.34 * T.MathUtils.smoothstep(seconds, 2, 45)][mode]
        : -1;
      u.cloudAmount.value = clouds && !testing && shore.atlas.atBay.layers.lengthSq() ? 1 : 0;
      u.samples.value = [4, 5, 6, 8, 9, 10, 12][level];
      const {width, height} = renderer.getRenderTarget() ?? renderer.domElement;
      const stats = terrain.step(state, frame, width, height, grid);
      if (visible) {
        if (state.plane?.stream) {
          inland.dispose();
          u.coreOn.value = 0;
          u.corePhoto.value = 0;
        } else inland.update(state, frame, sky, width, height, level, testing, {mode: Math.abs(mode), seconds});
        live(state, width, height, grid, dt);
        state.cloudMeter?.begin();
        try {
          puffs.draw(renderer, state, width, height, level, scene, terrain.camera);
        } finally {
          state.cloudMeter?.end();
        }
        stats.depthWeather = u.clipWeather.value;
        const key = [mode, u.fly17.value, u.unified22.value, u.grouped.value].join('/');
        if (key !== probeKey) gusts.reset();
        probeKey = key;
        gusts.draw(renderer, state.plane, mode && u.puffSize.value.x && document.getElementById('gusts').checked);
        if (mode >= 3 && state.km < 1.6)
          stats.rain = mode === 3 ? 0.42 : T.MathUtils.smoothstep(seconds, 10, 38);
        renderer.render(scene, terrain.camera);
      }
      return {resident, stats};
    },
    dispose() {
      lamps.dispose();
      inland.dispose();
      gusts.dispose();
      puffs.dispose();
      stream.dispose();
      terrain.dispose();
      for (const key of [...Object.keys(maps), 'optics']) {
        values[key].dispose();
        values[key].image.close?.();
      }
      material.dispose();
      quad.geometry.dispose();
    },
  };
}
