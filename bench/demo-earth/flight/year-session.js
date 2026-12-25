import {yearTour} from './year.js';

const $ = id => document.getElementById(id);

// Both exit paths restore the previous clock and weather controls. Only
// an explicit Exit returns to the saved pose. Another route owns its pose.
export function yearSession(state, {
  manual, show, selectFlow, currentUTC, setUTC, resetCycle, refreshHUD,
}) {
  let beforeYear;
  function endYear() {
    if (!state.year) return;
    annual.stop();
    setUTC(beforeYear.utc);
    $('clouds').checked = beforeYear.clouds;
    $('run').checked = beforeYear.running;
    selectFlow(beforeYear.flow,beforeYear.zones);
    $('freeze22').checked = beforeYear.frozen;
    state.restartClouds = true;
    refreshHUD();
  }
  const annual = yearTour(state, () => {
    manual();
    beforeYear = {utc:currentUTC(), clouds:$('clouds').checked, flow:state.flow, zones:state.zones,
      running:$('run').checked, frozen:$('freeze22').checked,
      up:state.up.clone(), east:state.east.clone(), north:state.north.clone(),
      km:state.km, tilt:state.tilt, roll:state.roll};
    show();
    resetCycle();
    selectFlow(-1);
    state.cancelWeatherRead?.();
    $('clouds').checked = true;
    $('storm').checked = $('freeze22').checked = $('run').checked = false;
    state.restartClouds = true;
  }, () => {
    endYear();
    const saved=beforeYear;
    for (const key of ['up','east','north']) state[key].copy(saved[key]);
    for (const key of ['km','tilt','roll']) state[key]=saved[key];
  });
  return {annual, endYear};
}
