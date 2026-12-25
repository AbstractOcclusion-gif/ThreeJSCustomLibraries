import {RELEASE} from '../release.js';
import {download} from '../france/storage.js';
import {checkpoint, validateReplay, replayReader} from './replay.js';
import {RULES} from './regime.js';

const $ = (id) => document.getElementById(id);
const sameRule = (a, b) => (Array.isArray(a) ? a.every((v, i) => v === b[i]) : a === b);

// A checkpoint is independent of route bookmarks, camera, inputs and scenery.
export function replayPanel(state, view, ui, signal, refresh) {
  const {atlas, sky, rain, fog, banks} = view;
  const file = $('weatherFile'),
    restore = $('restoreWeather');
  const status = (text) => {
    $('replayStatus').textContent = text;
  };
  let saved;
  function capture() {
    const {clock, uniforms} = atlas;
    return validateReplay(
      checkpoint({
        savedUtcMs: Date.now(),
        sunUtcMs: clock.sunUtcMs,
        validUtcMs: clock.validUtcMs,
        advance: $('run').checked,
        daySeconds: Number($('duration').value),
        sky: sky.snapshot(),
        fog: fog.tweaks,
        rules: RULES,
        layers: state.decks,
        clouds: $('clouds').checked,
        fastWind: $('fastWind').checked,
        formation: $('formation').value,
        surface: rain.snapshot(),
        phase: {
          clock: view.cloudSeconds,
          front: state.homeTime,
          shore: view.shoreSeconds,
          wind: view.nearWind.toArray(),
          fog: fog.uniforms.fogOffset.value.toArray(),
          drift: uniforms.cellPhase.value.toArray(),
          axis: uniforms.formationFrame.value.toArray().slice(0, 2),
        },
      }),
      sky,
    );
  }
  function apply(r) {
    // All values, including both Weather transitions, have passed detached validation.
    if (Object.keys(RULES).some((k) => !sameRule(RULES[k], r.rules[k]))) {
      for (const [k, v] of Object.entries(r.rules)) {
        if (Array.isArray(v)) Object.assign(RULES[k], v);
        else RULES[k] = v;
      }
      atlas.rebake();
    }
    ui.restoreWeatherTime(r);
    atlas.clock.replay(r.sunUtcMs, r.validUtcMs);
    atlas.restoreDrift(r.phase.drift);
    sky.restore(r.sky, $('instantWeather').checked);
    rain.restore(r.surface);
    Object.assign(fog.tweaks, r.fog);
    banks.mode = r.fog.mode;
    for (const key of Object.keys(banks.manual)) banks.manual[key] = r.fog[key];
    $('formation').value = r.formation;
    state.formations.choose(r.formation === 'weather' ? sky.formation : r.formation, state.up);
    const axis = atlas.uniforms.formationFrame.value;
    [axis.x, axis.y] = r.phase.axis;
    state.homeTime = r.phase.front;
    state.restartClouds = true;
    state.replayOffset = r.phase.clock;
    state.formationCover = null;
    view.resetWeather(r.phase);
    saved = r;
    restore.disabled = false;
    refresh();
    status('Replay restored · ' + (r.advance ? 'advancing' : 'paused UTC'));
  }
  const reader = replayReader(sky, apply, status);
  function listen(id, event, fn) {
    $(id).addEventListener(event, fn, {signal});
  }
  listen('saveWeather', 'click', () => {
    reader.cancel();
    try {
      if (sky.restoring) return status('Wait for the six-second blend or use Instant.');
      if ($('storm').checked) return status('Turn off the scripted storm before saving.');
      const r = capture();
      download(new Blob([JSON.stringify(r)], {type: 'application/json'}), `Earth-${RELEASE}-Weather.json`);
      saved = r;
      restore.disabled = false;
      status('Checkpoint ready · keep the file for offline replay.');
    } catch (e) {
      status(e.message);
    }
  });
  listen('openWeather', 'click', () => {
    reader.cancel();
    file.click();
  });
  listen('weatherFile', 'change', () => {
    const chosen = file.files[0];
    file.value = '';
    if (chosen) reader.open(chosen);
  });
  listen('restoreWeather', 'click', () => {
    reader.cancel();
    if (saved) apply(saved);
  });
  listen('loopWeather', 'click', () => {
    reader.cancel();
    atlas.clock.loop();
    sky.choose('june');
    view.resetWeather();
    refresh();
    status('June archive · repeats daily');
  });
  signal.addEventListener(
    'abort',
    () => {
      reader.cancel();
      saved = null;
    },
    {once: true},
  );
  return reader;
}
