import {Vector3} from 'three';
import {createSound, createAmbience} from '../../src/sound/index.js';
import {createThreeSound} from '../../src/sound/three.js';
import {flightMix} from './flight-mix.js';

const musicUrl = new URL('./assets/audio/minor-ostinato.mp3', import.meta.url).href;
const clips = {
  engine: ['sfx', new URL('./assets/audio/engine.ogg', import.meta.url).href],
  slipstream: ['wind', new URL('./assets/audio/slipstream.ogg', import.meta.url).href],
  buffet: ['wind', new URL('./assets/audio/buffet.ogg', import.meta.url).href],
  rain: ['weather', new URL('./assets/audio/rain.ogg', import.meta.url).href],
  waves: ['ocean', new URL('./assets/audio/waves.ogg', import.meta.url).href],
  breakers: ['ocean', new URL('./assets/audio/breakers.ogg', import.meta.url).href],
  thunder: ['weather', new URL('./assets/audio/thunder.ogg', import.meta.url).href],
};
const MIX_INTERVAL = 1 / 15;
const FADE = {engine: 0.2, slipstream: 0.34, buffet: 0.14, rain: 0.5, waves: 0.48, breakers: 0.48};
const GAIN_STEP = 0.002;
const SOUND_SPEED = 343;
const HIT = new Vector3();

export function makeAudio({camera, prop, sim, air, weather, scenery, view, levels, status}) {
  let sound, spatial, music, ambience, engine, engineTone, windTone;
  let active = false,
    disposed = false,
    thunderReady = false,
    nextMix = 0,
    nextThunder = 0;
  let layers = [];
  const missing = new Set();
  // Let scheduled ramps finish in steady flight. Never leave a muted layer
  // just above zero, even when the last step is smaller than the threshold.
  const last = {};
  function changed(id, value, step = GAIN_STEP) {
    if (value === last[id] || (value !== 0 && Math.abs(last[id] - value) < step)) return false;
    last[id] = value;
    return true;
  }
  function unavailable(id) {
    if (disposed) return;
    missing.add(id);
    status('Unavailable · ' + [...missing].join(', '));
  }
  async function loadEffects() {
    const loaded = await Promise.all(
      Object.entries(clips).map(async ([id, [bus, url]]) => {
        try {
          const buffer = await sound.load(url);
          if (disposed) return;
          sound.define(id, {bus, buffer});
          return id;
        } catch {
          unavailable(id);
        }
      }),
    );
    if (disposed) return;
    thunderReady = loaded.includes('thunder');
    if (loaded.includes('engine')) {
      engine = sound.play('engine', {
        loop: true,
        gain: 0,
        playbackRate: 0.51 + 0.71 * sim.rpm,
        spatial: {panner: {panningModel: 'equalpower', refDistance: 27, rolloffFactor: 0.5}},
      });
      spatial.attach(engine, prop);
    }
    layers = loaded.filter((id) => id && id !== 'engine' && id !== 'thunder');
    ambience = createAmbience(sound, {layers: layers.map((id) => ({id, sound: id, gain: 0}))});
    ambience.start();
    if (!missing.size) status('Minor Ostinato · sboubyfoulaire');
  }
  function init() {
    // Give mobile audio a little scheduling headroom under GPU load.
    sound = createSound({context: new AudioContext({latencyHint: 'balanced'})});
    spatial = createThreeSound(sound, {listener: camera});
    for (const id of ['wind', 'weather', 'ocean']) sound.addBus(id, {parent: 'ambience'});
    for (const [id, gain] of Object.entries(levels)) sound.bus(id).setMix({gain}, 0);
    // Keep sudden weather peaks on the ambience bus so they don't
    // pull the engine and the score down with them.
    sound.bus('ambience').addEffect('compressor', {
      thresholdDb: -15,
      kneeDb: 10,
      ratio: 2.4,
      attackSeconds: 0.012,
      releaseSeconds: 0.38,
    });
    sound.bus('ambience').setMix({gain: 0.72}, 0);
    sound
      .bus('master')
      .addEffect('compressor', {thresholdDb: -6, kneeDb: 4, ratio: 6, attackSeconds: 0.004, releaseSeconds: 0.32});
    // Keep piston harmonics audible on small speakers at idle.
    sound.bus('sfx').addEffect('filter', {type: 'peaking', cutoffHz: 295, q: 0.8, gainDb: 3});
    engineTone = sound.bus('sfx').addEffect('filter', {cutoffHz: 3500});
    windTone = sound.bus('wind').addEffect('filter', {cutoffHz: 4000});
    status('Loading flight sounds…');
    void loadEffects();
  }
  function sync(on) {
    if (disposed) return;
    active = on && !document.hidden;
    if (!active) {
      music?.element.pause();
      if (sound) void sound.context.suspend().catch(() => {});
      return;
    }
    // Both resume and play must start in the original tap on mobile.
    try {
      if (!sound) init();
      void sound.unlock().catch(() => unavailable('audio'));
      let play;
      if (!music) {
        music = sound.stream(musicUrl, {fadeSeconds: 0.65, loop: true});
        play = music.started;
      } else play = music.element.play();
      play?.catch((error) => {
        if (active && error.name !== 'AbortError') unavailable('music');
      });
    } catch {
      active = false;
      unavailable('audio');
    }
  }
  return {
    sync,
    level(id, gain) {
      sound?.bus(id).setMix({gain}, 0.085);
    },
    meter() {
      return active && sound ? sound.bus('master').meter() : 0;
    },
    frame(nose) {
      if (!active || !ambience) return;
      const now = sound.context.currentTime;
      if (now < nextMix) return;
      nextMix = now + MIX_INTERVAL;
      spatial.update();
      const mix = flightMix(sim, air, weather, scenery.heights, nose, scenery.ground(sim.pos.x, sim.pos.z));
      if (changed('rate', mix.rate, 0.0005)) engine?.setPlaybackRate(mix.rate, 0.14);
      if (changed('engine', mix.engine)) engine?.setGain(mix.engine, FADE.engine);
      if (changed('engineHz', mix.engineHz, 10)) engineTone.set('cutoffHz', mix.engineHz, 0.22);
      if (changed('windHz', mix.windHz, 25)) windTone.set('cutoffHz', mix.windHz, 0.24);
      for (const id of layers) if (changed(id, mix[id])) ambience.setLevel(id, mix[id], FADE[id]);
    },
    thunder() {
      if (!active || !thunderReady || sound.context.currentTime < nextThunder) return;
      const hit = view.getLightningHit(HIT);
      const distance = hit ? camera.position.distanceTo(hit) : 1350;
      const now = sound.context.currentTime;
      nextThunder = now + 2.55;
      sound.play('thunder', {
        when: now + distance / SOUND_SPEED,
        gain: hit ? 0.83 : 0.4,
        pitchCents: 130,
        maxVoices: 2,
        spatial: hit
          ? {
              position: hit,
              panner: {panningModel: 'equalpower', refDistance: 750, rolloffFactor: 0.65, maxDistance: 4000},
            }
          : undefined,
      });
    },
    dispose() {
      disposed = true;
      active = false;
      ambience?.stop(0);
      spatial?.dispose();
      if (sound) {
        void sound.dispose();
        void sound.context.close();
      }
    },
  };
}
