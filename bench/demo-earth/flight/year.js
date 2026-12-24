import {ORBIT} from '../navigation.js';
import {positionView} from './atlantic.js';
import {DAYS,wrapDay,yearShot} from '../weather/year.js';

const $ = id => document.getElementById(id);
const label = new Intl.DateTimeFormat('en-GB',{month:'short',day:'2-digit',timeZone:'UTC'});
export function yearTour(state, start, exit) {
  const bar=$('yearBar'), scrub=$('yearScrub'), pause=$('yearPause'), speed=$('yearSpeed');
  function playing(on) {
    state.year.playing=on;
    pause.textContent=on?'Pause':'Play';
  }
  $('yearStart').onclick=() => {
    start();
    state.year={day:0};
    document.body.classList.add('annual');
    bar.hidden=false;
    playing(true);
  };
  pause.onclick=() => playing(!state.year.playing);
  scrub.oninput=() => {
    playing(false);
    state.year.day=scrub.valueAsNumber;
  };
  $('yearExit').onclick=exit;
  return {
    stop() {
      document.body.classList.remove('annual');
      bar.hidden=true;
      state.year=null;
    },
    advance(dt) {
      const y=state.year;
      if (y.playing) y.day=wrapDay(y.day+dt*DAYS/Number(speed.value));
      const shot=yearShot(y.day);
      positionView(state,[shot.lat,shot.lon,ORBIT+1500,0,0]);
      if (!scrub.matches(':active')) scrub.value=y.day;
      const date=label.format(shot.utc);
      if (y.date!==date) {
        y.date=date;
        $('yearDate').textContent=date;
      }
      return shot.utc;
    },
  };
}
