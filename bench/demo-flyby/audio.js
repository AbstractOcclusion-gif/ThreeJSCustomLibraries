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
const MIX_INTERVAL = 1 / 20;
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
    sound = createSound();
    spatial = createThreeSound(sound, {listener: camera});
    for (const id of ['wind', 'weather', 'ocean']) sound.addBus(id, {parent: 'ambience'});
    for (const [id, gain] of Object.entries(levels)) sound.bus(id).setMix({gain}, 0);
    sound
      .bus('master')
      .addEffect('compressor', {thresholdDb: -9, kneeDb: 6, ratio: 5, attackSeconds: 0.004, releaseSeconds: 0.18});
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
      sound?.bus(id).setMix({gain}, 0.045);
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
      const mix = flightMix(sim, air, weather, scenery.heights, nose);
      engine?.setPlaybackRate(mix.rate, 0.12);
      engine?.setGain(mix.engine, 0.1);
      engineTone.set('cutoffHz', mix.engineHz, 0.15);
      windTone.set('cutoffHz', mix.windHz, 0.14);
      for (const id of layers) ambience.setLevel(id, mix[id], id === 'buffet' ? 0.075 : 0.21);
    },
    thunder() {
      if (!active || !thunderReady || sound.context.currentTime < nextThunder) return;
      const hit = view.getLightningHit(HIT);
      const distance = hit ? camera.position.distanceTo(hit) : 1350;
      const now = sound.context.currentTime;
      nextThunder = now + 2.55;
      sound.play('thunder', {
        when: now + distance / SOUND_SPEED,
        gain: hit ? 1.05 : 0.47,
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
      void sound?.dispose();
    },
  };
}
