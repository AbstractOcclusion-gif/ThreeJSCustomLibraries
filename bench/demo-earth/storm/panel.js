import {atSite} from '../flight/track.js';
import {cellAt, LIFE} from './cell.js';
import {cellViews, chase} from './flight.js';
const $ = (id) => document.getElementById(id);
export function stormPanel(s, tour, {manual, show, june, atHour}) {
  const slider = $('cellTime'),
    play = $('playCell'),
    panel = $('cellPanel');
  let following = false;
  function reset() {
    s.cellTime = null;
    following = false;
    panel.hidden = true;
    play.checked = false;
  }
  reset();
  function start(hour) {
    manual();
    show();
    june();
    atHour(hour);
    $('puffs').checked = true;
    $('storm').checked = true;
    panel.hidden = false;
  }
  $('chase').onclick = () => {
    start(8.5);
    following = true;
    play.checked = true;
    tour.start((state, t) => {
      state.cellTime = Math.min(t, LIFE);
      chase(state, state.cellTime);
    }, LIFE);
  };
  for (const [id, [seconds, age, hour, run]] of Object.entries(cellViews)) {
    $(id).onclick = () => {
      start(hour);
      chase(s, seconds);
      if (id === 'curtain') {
        atSite(s, 10300, 2700, 2.18, 1.54, -1.21);
      }
      s.cellTime = age;
      play.checked = run;
    };
  }
  function release() {
    if (following && tour.active) tour.stop();
    following = false;
  }
  slider.max = LIFE;
  slider.oninput = () => {
    release();
    play.checked = false;
    s.cellTime = slider.valueAsNumber;
  };
  play.onchange = () => {
    release();
    if (s.cellTime >= LIFE && play.checked) s.cellTime = 0;
  };
  return {
    reset,
    step(dt) {
      if (!s.storm) {
        if (s.cellTime != null) {
          release();
          reset();
        }
        return;
      }
      if (s.cellTime == null) return;
      if (!tour.active) following = false;
      if (!following && play.checked) s.cellTime = Math.min(LIFE, s.cellTime + dt);
      if (s.cellTime >= LIFE) play.checked = false;
    },
    hud() {
      if (s.cellTime == null) return;
      const {phase, age, top} = cellAt(s.cellTime);
      const text = phase + ' · ' + Math.floor(age) + ' s';
      $('coords').textContent = text;
      if (!slider.matches(':active')) slider.value = age;
      $('cellRead').textContent = text + ' / ' + top.toFixed(1) + ' km';
    },
  };
}
