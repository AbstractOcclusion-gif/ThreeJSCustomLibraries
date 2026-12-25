import {dawnFloor} from './dawn.js';
import {seasonDay} from '../almanac.js';
import * as T from 'three';
import {makeShore} from './shore.js';
import {makeView} from '../renderer.js';
import {cameraFrame, nav} from '../navigation.js';
import {skyAt} from '../sky.js';
import {atSite, track, weight, BASE} from './track.js';

// Render both only in the joining band. The planetary pass needs its own
// depth attachment, so the two cameras never compete for depth precision.
export async function makeFlight(renderer, budget, signal) {
  const shore = await makeShore(renderer, budget, signal);
  const planet = await makeView(renderer, shore);
  const target = new T.WebGLRenderTarget(1, 1, {colorSpace: T.SRGBColorSpace});
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const overlay = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.MeshBasicMaterial({
      map: target.texture,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    }),
  );
  // Trigger the background sky pass and then its cached cloud variant
  // before the pilot takes control. Both use a small temporary drawing buffer.
  const first = nav();
  track(first, 19);
  const aspect = innerWidth / innerHeight;
  renderer.setSize(Math.round(180 * aspect), 180, false);
  const sky = skyAt(Date.UTC(2020, 5, 21, 9), first.up, first.km);
  shore.atlas.update(Date.UTC(2020, 5, 21, 9), 0, first, true, false);
  for (let i = 0; i < 2; i++) {
    shore.draw(first, cameraFrame(first, aspect), sky, true, 1 / 60);
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  shore.reset();
  // Predict the first planetary view south of Portbou. Prime a bounded
  // traversal without drawing a second scene during the local flight.
  const exit = nav();
  atSite(exit, 6280, 13600, 2.52, 0.68, 3.3);
  let prefetched = 0,
    generation = -1;
  let previous = 0,
    priorAltitude = 0;
  let previousDate;
  return {
    living: shore.living,
    terrain: planet.terrain,
    resetContext() {
      target.dispose();
      planet.resetContext();
    },
    survey: shore.survey,
    atlas: shore.atlas,
    rain: planet.rain,
    get cloudSeconds() { return planet.cloudSeconds; },
    get nearWind() { return planet.nearWind; },
    get shoreSeconds() { return shore.field.clock; },
    resetWeather(phase) {
      planet.resetWeather(phase);
      if (phase) shore.field.restoreClock(phase.shore);
      shore.resetWeather();
    },
    banks: shore.banks,
    sky: planet.sky,
    fog: planet.fog,
    trueColours: planet.trueColours,
    cityGlow: planet.cityGlow,
    light: planet.light,
    order: planet.order,
    cloudLight: planet.cloudLight,
    air: planet.air,
    sea: planet.sea,
    harmony: planet.harmony,
    season: planet.season,
    detail: planet.detail,
    post: planet.post,
    clearance(s) {
      // This stationary camera uses terrain height in metres. The existing
      // local obstacle guard may raise it further inside a survey.
      if (s.year?.view==='ground') {
        s.year.ground=Math.max(0,planet.terrain.ground(s.up));
        return s.year.ground*.001+s.km;
      }
      return dawnFloor(s, planet.terrain) ?? shore.safeAltitude(s, planet.terrain.clearance(s.up));
    },
    draw(s, basis, sky, utc, level, clouds, dt, grid, testing) {
      const mix = testing || s.year || shore.living.world ? 0 : shore.living.active ? 1 : weight(s);
      shore.atlas.update(utc, dt, s, clouds, testing, sky.sun);
      const clock = shore.atlas.clock;
      const date = Math.floor(clock.validUtcMs / 86400000);
      if (date !== previousDate) {
        if (previousDate !== undefined || clock.following || clock.replaying)
          planet.season.tweaks.day = seasonDay(clock.validUtcMs);
        previousDate = date;
      }
      shore.field.step(
        !testing && clouds && s.storm && !!shore.atlas.atBay.layers.x,
        testing ? 0 : dt,
        s.cellTime,
        document.getElementById('strikes').checked,
        shore.atlas.atBay.wind,
      );
      s.eyeKm = s.km;
      const {width, height} = renderer.domElement;
      const combined = mix > 0 && mix < 1;
      let result;
      if (combined) {
        // The full-size waves and atmosphere are both visible in this band.
        // Limit the additional planetary pass to 58% of its usual pixel count.
        target.setSize(Math.ceil(0.76 * width), Math.ceil(0.76 * height));
        renderer.setRenderTarget(target);
      }
      // Warm the next visibility set just before the return flight reveals it.
      const climbing = s.surveyZone > 0 && s.km > priorAltitude && s.km > 0.65;
      priorAltitude = s.km;
      if (generation !== shore.survey.epoch) {
        generation = shore.survey.epoch;
        planet.releaseSite();
        prefetched = 0;
      }
      if (mix === 1 && s.portZone === 1 && s.km < 1.6 && prefetched < 42) {
        const ahead = planet.terrain.step(exit, cameraFrame(exit, width / height), width, height, false);
        prefetched++;
        if (ahead.level >= 11 && ahead.pending === 0 && ahead.visible > 0) prefetched = 42;
      } else if (mix < 1 || climbing || (s.km > BASE - 0.85 && s.km <= BASE)) {
        result = planet.draw(s, basis, sky, utc, level, clouds, dt, grid, mix < 1, testing);
      }
      if (combined) renderer.setRenderTarget(null);
      if (mix > 0) {
        if (previous === 0) shore.reset();
        const stats = shore.draw(s, basis, sky, clouds, dt, planet.post);
        if (combined) {
          overlay.material.opacity = 1 - mix;
          renderer.autoClear = false;
          renderer.render(overlay, camera);
          renderer.autoClear = true;
        }
        if (mix >= 0.5) result = {stats, resident: 4};
      }
      previous = mix;
      return result;
    },
    dispose() {
      target.dispose();
      overlay.geometry.dispose();
      overlay.material.dispose();
      planet.dispose();
      shore.dispose();
    },
  };
}
