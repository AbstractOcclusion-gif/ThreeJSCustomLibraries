import {createSound} from '../../src/sound/index.js';
import {slider, RANGE} from '../sound/mixer.js';
import {channels} from '../demo-flyby/flight-mix.js';

// One optional stream follows the pilot through Earth, practice and back.
// It is independent of the two effects mixers so a transfer never restarts it.
export function flightMusic(signal) {
  const track = new URL('../demo-flyby/assets/audio/minor-ostinato.mp3', import.meta.url).href;
  if (!track) return;
  const toggles = [...document.querySelectorAll('[data-music]')];
  let sound, voice, enabled = false, gain = channels.music[1];
  function show() {
    for (const toggle of toggles) toggle.checked = enabled;
  }
  async function sync() {
    if (!enabled || document.hidden) {
      voice?.element.pause();
      return;
    }
    try {
      sound ??= createSound();
      sound.bus('master').setMix({gain: channels.master[1]});
      sound.bus('music').setMix({gain});
      const ready = sound.unlock();
      let started;
      if (!voice) {
        voice = sound.stream(track, {fadeSeconds: 0.65, loop: true});
        started = voice.started;
      } else started = voice.element.play();
      await Promise.all([ready, started]);
    } catch (error) {
      if (signal.aborted || error.name === 'AbortError') return;
      enabled = false;
      voice?.element.pause();
      show();
      for (const t of toggles) t.previousElementSibling.textContent = 'Music unavailable · Retry';
    }
  }
  const levels = [...document.querySelectorAll('[data-music-gain]')];
  for (const t of toggles) {
    t.parentElement.hidden = false;
    t.onchange = () => {
      enabled = t.checked;
      show();
      sync();
    };
  }
  for (const input of levels) {
    input.parentElement.hidden = false;
    slider(input, RANGE, gain, (value) => {
      gain = value;
      for (const other of levels) other.value = value;
      sound?.bus('music').setMix({gain}, 0.085);
    });
  }
  document.addEventListener('visibilitychange', sync, {signal});
  signal.addEventListener('abort', () => sound?.dispose(), {once: true});
}
