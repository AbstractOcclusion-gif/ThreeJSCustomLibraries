import {createSound} from '../../src/sound/index.js';
import {slider, RANGE, MIX} from '../sound/mixer.js';
const windUrl = new URL('../demo-flyby/assets/audio/slipstream.ogg', import.meta.url);
export function windAudio(signal) {
  const toggle = document.querySelector('#sound');
  let engine,
    jet,
    surf,
    rain,
    thunder,
    rainGain = 0,
    sound,
    voice,
    level = MIX.ambience,
    last = 0;
  slider(document.querySelector('#wind'), RANGE, level, (v) => (level = v));
  async function sync() {
    try {
      if (!toggle.checked || document.hidden || document.body.classList.contains('piloting')) return await sound?.context.suspend();
      if (sound) return await sound.unlock();
      sound = createSound();
      await sound.unlock();
      const [buffer, waves, shower, rumble, motor] = await Promise.all([
        sound.load(windUrl.href),
        sound.load(new URL('../demo-flyby/assets/audio/waves.ogg', import.meta.url).href),
        sound.load(new URL('../demo-flyby/assets/audio/rain.ogg', import.meta.url).href),
        sound.load(new URL('../demo-flyby/assets/audio/thunder.ogg', import.meta.url).href),
        sound.load(new URL('../demo-flyby/assets/audio/engine.ogg', import.meta.url).href),
      ]);
      if (signal.aborted) return;
      sound.define('wind', {buffer, bus: 'ambience'});
      sound.define('waves', {buffer: waves, bus: 'ambience'});
      sound.define('rain', {buffer: shower, bus: 'ambience'});
      sound.define('thunder', {buffer: rumble, bus: 'ambience', maxVoices: 1});
      sound.define('motor', {buffer: motor, bus: 'ambience'});
      sound.define('turbine', {buffer, bus: 'ambience'});
      jet = sound.play('turbine', {gain: 0, loop: true});
      engine = sound.play('motor', {gain: 0, loop: true});
      rain = sound.play('rain', {gain: 0, loop: true});
      surf = sound.play('waves', {gain: 0, loop: true});
      voice = sound.play('wind', {gain: 0, loop: true});
    } catch {
      toggle.checked = false;
      toggle.parentNode.firstChild.textContent = 'Audio unavailable';
      sound?.dispose();
      sound = null;
    }
  }
  toggle.onchange = sync;
  document.addEventListener('visibilitychange', sync, {signal});
  signal.addEventListener('abort', () => sound?.dispose());
  let seaGain = 0;
  let lastMotor = -1,
    lastLevel = -1,
    lastJet = false;
  return (km, motion, stats, sim) => {
    if (!voice || !toggle.checked) return;
    const power = sim?.rpm ?? -1;
    if (Math.abs(power - lastMotor) > 0.01 || lastLevel !== level || lastJet !== !!sim?.jet) {
      lastJet = !!sim?.jet;
      jet.setGain(lastJet ? level * (0.34 + 0.5 * power) : 0, 0.2);
      if (lastJet) jet.setPlaybackRate(0.52 + power * 0.4, 0.15);
      engine.setGain(sim && !sim.jet ? level * (0.22 + 0.42 * power) : 0, 0.23);
      if (sim) engine.setPlaybackRate(0.72 + 0.6 * power, 0.18);
      lastMotor = power;
      lastLevel = level;
    }
    const wet = level * (stats.rain || 0);
    if (Math.abs(wet - rainGain) > 0.003 || (!wet && rainGain)) {
      rain.setGain(wet, 0.16);
      rainGain = wet;
    }
    if (stats.thunder && level > 0) {
      thunder = sound.play('thunder', {when: sound.context.currentTime + stats.thunder, gain: level * 0.84});
    } else if (thunder && (!stats.energy || !level)) {
      thunder.stop(0.18);
      thunder = null;
    }
    const coast = stats.local ? level * 0.8 * Math.exp(-km / 0.08) : 0;
    if (Math.abs(coast - seaGain) > 0.003 || (!coast && seaGain)) {
      surf.setGain(coast, 0.25);
      seaGain = coast;
    }
    const gain = level * Math.exp(-km / 11) * (0.17 + 0.83 * motion);
    if (Math.abs(gain - last) > 0.002 || (gain < 0.001 && last > 0)) {
      last = gain < 0.001 ? 0 : gain;
      voice.setGain(last, 0.18);
    }
  };
}
