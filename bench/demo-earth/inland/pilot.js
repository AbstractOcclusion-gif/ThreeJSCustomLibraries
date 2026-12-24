import {flightDeck} from '../aviation/pilot.js';
import {routes} from '../horizon/route.js';
import {inset} from '../horizon/inset.js';
import {ORBIT} from '../navigation.js';
import {here, homePose, valleyLoop, bridgeView, meadow, seaClimb, SEA, shaftView} from './tour.js';
const $ = (id) => document.getElementById(id);
export function pilotHome(s, survey, tour, {aircraft, manual, show, hold, epoch, HOUR, june, currentUTC}) {
  let bookmark = null,
    pending = null,
    climb = 0,
    waiting = false;
  s.homeTime = 0;
  let visit = {utc: epoch, clouds: true, run: false};
  function restoreWeather() {
    if (here(s) || s.calendar?.following || s.calendar?.replaying) return;
    june();
    hold(visit.utc);
    $('clouds').checked = visit.clouds;
    $('run').checked = visit.run;
  }
  // The weather of a prepared view, at its hour of 21 June.
  function preset(name, hours = 0) {
    s.sky.choose(name);
    s.homeTime = 0;
    june();
    hold(epoch + hours * HOUR);
    $('puffs').checked = $('shadows').checked = true;
  }
  $('homeClear').onclick = () => {
    preset('clear');
    show();
  };
  function fly(action, wait = true, stage = bridgeView) {
    restoreWeather();
    manual();
    show();
    const index = survey.destinations.findIndex((m) => m.horizon || m.inland);
    s.relocate = true;
    if (index >= 0) survey.focus(index);
    else $('restorePacks').click();
    if (wait) {
      stage(s);
      const core = survey.field?.core;
      const p = core?.point(s.up);
      const ok = core?.horizon ? Number.isFinite(core.maximum(p.x, p.z, 85)) : survey.site?.ready;
      if (ok) {
        action();
        return;
      }
      s.km = 2.1;
      pending = action;
    } else action();
  }
  function run(id) {
    const choices = survey.destinations;
    const index = choices.findIndex((m) => m.horizon);
    if (index < 0 && choices.some((m) => m.inland)) {
      $('homeLoop').click();
      return;
    }
    restoreWeather();
    manual();
    show();
    if (index < 0) $('restorePacks').click();
    else survey.focus(index);
    const [sample, first, end] = routes[id === 'full' && !choices[index]?.horizon.full ? 'boundary' : id];
    sample(s, first);
    s.km = 2.1;
    s.relocate = true;
    pending = () => {
      let t = first,
        previous = 0;
      s.relocate = true;
      tour.start((state, time) => {
        const advance = time - previous;
        previous = time;
        if (!state.clearance?.hold) t = Math.min(end, t + advance);
        else if (survey.site?.ready) t = Math.min(end, t + Math.min(advance, 0.016));
        sample(state, t);
        if (t >= end) {
          tour.stop();
          s.future = null;
        }
      }, Infinity);
    };
  }
  for (const id of ['fullValley', 'boundary', 'saint', 'arrival', 'returnValley'])
    $(id).onclick = () => run(id === 'fullValley' ? 'full' : id);
  const deck = flightDeck(s, survey, tour, aircraft, fly, show, manual);
  $('flyHold').onclick = () => tour.toggle();
  $('homeTour').onclick = () =>
    fly(() => {
      let waited = 0,
        last = 0;
      tour.start((state, time) => {
        waiting = time - waited >= 36 && time - waited < 145 && !survey.site?.ready;
        if (waiting) waited += time - last;
        last = time;
        homePose(state, time - waited);
        if (time - waited >= 170) tour.stop();
      }, Infinity);
    }, false);
  $('homeLoop').onclick = () =>
    fly(
      () => tour.start(valleyLoop, 86),
      true,
      (o) => valleyLoop(o, 0),
    );
  function sea(seconds) {
    $('formation').value = 'sea';
    // The clouds do not wait for the terrain that fly() may still load.
    const clouds = () => {
      s.formations.choose('sea', s.up);
      s.formationCover = SEA.cover;
    };
    fly(
      () => {
        clouds();
        tour.start((o, t) => seaClimb(o, seconds + t), SEA.seconds - seconds);
        $('freeze22').checked = seconds > 0;
      },
      true,
      (o) => seaClimb(o, seconds),
    );
    preset('cloudy 1', -3.5);
    clouds();
  }
  // fly() restores the visitor's clock first, so the view sets its own after it.
  $('shafts27').onclick = () => {
    fly(() => shaftView(s), true, shaftView);
    preset('cloudy 2', -3.2);
    $('beams').checked = true;
  };
  $('sea27').onclick = () => sea(0);
  $('under27').onclick = () => sea(4);
  $('over27').onclick = () => sea(32);
  $('behind27').onclick = () => sea(60);
  $('homeChurch').onclick = () => fly(() => bridgeView(s));
  $('homeMeadow').onclick = () => fly(() => meadow(s), true, meadow);
  $('lookBack').onclick = () => {
    manual();
    show();
    s.east.negate();
    s.north.negate();
  };
  $('homeMark').onclick = () => {
    if (!here(s)) return;
    bookmark = {km: s.km, tilt: s.tilt, up: s.up.clone(), east: s.east.clone(), north: s.north.clone()};
    $('homeRecall').disabled = $('homeForget').disabled = false;
  };
  $('homeRecall').onclick = () =>
    fly(
      () => {
        for (const k of ['up', 'east', 'north']) s[k].copy(bookmark[k]);
        s.km = bookmark.km;
        s.tilt = bookmark.tilt;
      },
      true,
      (o) => o.up.copy(bookmark.up),
    );
  $('homeForget').onclick = () => {
    if (pending) manual();
    bookmark = null;
    $('homeRecall').disabled = $('homeForget').disabled = true;
  };
  // A shortcut changes the pose before the next survey tick. The last HUD
  // counters can still describe a different town, even in the same pack.
  function readyHere() {
    if (!survey.site?.ready) return false;
    const core = survey.field?.core;
    if (!core?.horizon) return true;
    const {x, z} = core.point(s.up);
    if (!Number.isFinite(core.maximum(x, z, 85))) return false;
    let nearby = 0;
    for (const page of core.pages.values()) {
      if (Math.hypot(page.x * 500 + 250 - x, page.z * 500 + 250 - z) < 1900) nearby++;
    }
    // A small render buffer can request only nine pages at staging altitude.
    if (nearby >= 10) return true;
    const h = s.surveyStats.horizon;
    return h?.ready && !h.failed && h.wanted?.length > 0 && h.wanted.length < 10 &&
      h.wanted.every((id) => core.pages.has(id));
  }
  homePose(s, 0);
  hold(epoch);
  return {
    deck,
    restoreWeather,
    cancel() {
      deck.close();
      s.future = null;
      s.routeTime = null;
      climb = 0;
      pending = null;
      waiting = false;
      $('launchHome').hidden = true;
    },
    vertical(sign) {
      manual();
      climb = sign;
    },
    update(dt) {
      if (here(s) && !s.storm) {
        visit.utc = currentUTC();
        visit.clouds = $('clouds').checked;
        visit.run = $('run').checked;
      }
      s.homeTime += dt * ($('fastWind').checked ? 4 : 1);
      if (
        (waiting || pending) &&
        !survey.destinations.some((m) => m.inland || m.horizon) &&
        !survey.reading &&
        !survey.stats.pending
      ) {
        pending = null;
        waiting = false;
        tour.stop();
      }
      if (pending && readyHere()) {
        const action = pending;
        pending = null;
        s.relocate = true;
        action();
      }
      if (!climb) return;
      s.km = Math.min(ORBIT, s.km * Math.exp(dt * climb * (s.km < 1 ? 0.16 : 0.58)));
      if (climb > 0) s.tilt = Math.max(0, s.tilt - dt * 0.3);
      if (s.km === ORBIT || (climb < 0 && s.clearance?.correction > 0)) climb = 0;
    },
    hud(budget) {
      const c = s.clearance,
        info = $('homeInfo'),
        a = s.surveyStats;
      $('homeMark').disabled = !here(s);
      info.hidden = !(pending || waiting || s.evacuate || c);
      inset(s, survey.field?.core, a.horizon);
      if (info.hidden) return;
      info.textContent =
        pending || waiting
          ? a.horizon?.failed
            ? 'Damaged IGN page · holding · reload ZIP'
            : 'Reading IGN survey…' + (a.horizon ? '  ' + Math.min(10, a.horizon.pages) + '/10' : '')
          : s.evacuate
            ? 'Climbing to release survey…'
            : Math.round(c.agl) + ' m AGL   ·   ' + Math.round(c.margin) + ' m clear';
      if (c?.hold)
        info.textContent = a.horizon?.failed
          ? 'Damaged page · holding position'
          : c.reason + ' · climb or turn back';
      if (c && $('homeDebug').checked) {
        if (a.horizon) {
          const h = a.horizon;
          info.textContent +=
            '\n' +
            a.traversal?.engine +
            ' · ' +
            Math.round(c.alt) +
            ' MSL · ' +
            c.reason +
            ' · ' +
            budget.p90.toFixed(0) +
            ' ms p90' +
            '\n' +
            h.ahead +
            ' m ahead / ' +
            h.behind +
            ' back · ' +
            h.pending +
            ' pending' +
            '\n' +
            h.evicted +
            ' out · ' +
            h.reloaded +
            ' back · ' +
            h.cancelled +
            ' cancelled' +
            '\nCPU / GPU ' +
            [h.cpu, h.gpu].map((v) => (v / 1048576).toFixed(1)).join(' / ') +
            ' MiB · ' +
            h.uploadMs.toFixed(1) +
            ' ms upload';
          return;
        }
        info.textContent +=
          '\n' +
          document.querySelector('.switch .active').id +
          ' + IGN 1.95 m   ·   ' +
          Math.round(100 * a.weight) +
          '%   ·   ' +
          a.pending +
          ' jobs\n' +
          c.reason +
          '  +' +
          Math.round(c.lead) +
          ' m ahead   ·   ' +
          Math.round(c.alt) +
          ' m MSL\n' +
          a.town +
          ' parts   ·   ' +
          a.crowns +
          ' crowns   ·   ' +
          a.calls +
          ' calls\n' +
          $('homeSky').selectedOptions[0].text +
          '   ·   ' +
          budget.p90.toFixed(1) +
          ' ms p90\nSite CPU / GPU  ' +
          [a.siteCPU, a.siteGPU].map((n) => Math.ceil(n / 1048576)).join(' / ') +
          ' MiB';
      }
    },
  };
}
