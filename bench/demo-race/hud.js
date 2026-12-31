// What the driver reads: place, lap, times, speed, and the messages of the race (the countdown, wrong way, the result).
import {MS_TO_KMH} from './settings.js';

const $ = id => document.getElementById(id);
const ORDINALS = ['1st', '2nd', '3rd'];
const ordinal = place => ORDINALS[place - 1] ?? place + 'th';
// m:ss.t
export function lapClock(seconds) {
 if (!Number.isFinite(seconds)) return '–';
 const minutes = Math.floor(seconds / 60);
 return minutes + ':' + (seconds - minutes * 60).toFixed(1).padStart(4, '0');
}

export function createHud() {
 const hud = $('hud'), banner = $('banner'), result = $('result');
 return {
  // racer: the player's, from the race. gear: the gearbox's (negative: reverse). fps: frames a second, smoothed.
  show({race, racer, speed, gear, fps}) {
   $('gear').textContent = gear > 0 ? 'Gear ' + gear : gear < 0 ? 'Reverse' : 'Neutral';
   $('place').textContent = ordinal(racer.place) + ' / ' + race.racers.length;
   $('lap').textContent = race.laps > 1 ? 'Lap ' + racer.lap + ' / ' + race.laps : Math.round(Math.max(0, racer.progress)) + ' m';
   $('time').textContent = lapClock(racer.finished ? racer.time : race.time - racer.lapStart);
   $('best').textContent = racer.best === null ? '' : 'Best ' + lapClock(racer.best);
   $('speed').textContent = Math.round(Math.abs(speed) * MS_TO_KMH);
   $('fps').textContent = fps ? Math.round(fps) + ' fps' : '';
  },
  // A word across the screen (the countdown, wrong way); '' takes it away.
  banner(text) { if (banner.textContent !== text) { banner.textContent = text; banner.hidden = !text; } },
  // The table at the end: every racer's place and time. names(racer): what to call each one.
  result(race, names) {
   result.hidden = !race;
   if (!race) return;
   $('result-rows').replaceChildren(...[...race.racers].sort((a, b) => a.place - b.place).map(racer => {
    const row = document.createElement('li');
    row.textContent = ordinal(racer.place) + ' · ' + names(racer) + ' · ' + lapClock(racer.time) + (racer.best === null ? '' : ' · best ' + lapClock(racer.best));
    return row;
   }));
  },
  visible(on) { hud.hidden = !on; $('driving').hidden = !on; },
 };
}
